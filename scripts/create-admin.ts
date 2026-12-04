/**
 * Creates an admin, or resets an existing admin's password (spec 002, CA-10; decision 022).
 * Prints a generated 24-character password once. Resetting revokes that admin's sessions.
 *
 *   bun scripts/create-admin.ts <email> --local    local D1 used by `bun run dev`
 *   bun scripts/create-admin.ts <email> --remote   production D1, through the D1 HTTP API;
 *                                                  needs CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID
 *
 * Every statement uses bound parameters, locally and remotely (S-06). Nothing but the new
 * password is printed; the hash never leaves the database write.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { LoginRequest } from '../shared/auth';
import { generatePassword, hashPassword } from '../src/worker/services/password';

/** Runs one parameterized statement and returns its rows. */
export type Exec = (sql: string, params: (string | number)[]) => Promise<Record<string, unknown>[]>;

export type UpsertResult = { created: boolean; password: string };

export async function upsertAdmin(
  exec: Exec,
  rawEmail: string,
  now: Date = new Date(),
  iterations?: number,
): Promise<UpsertResult> {
  const parsed = LoginRequest.shape.email.safeParse(rawEmail);
  if (!parsed.success) throw new Error('invalid email');
  const email = parsed.data;
  const password = generatePassword();
  const h = await hashPassword(password, iterations);
  const at = now.toISOString();

  const existing = await exec('SELECT id FROM admins WHERE email = ?', [email]);
  const id = existing[0]?.id;
  if (typeof id === 'string') {
    await exec(
      'UPDATE admins SET password_hash = ?, password_salt = ?, password_iterations = ?, updated_at = ? WHERE id = ?',
      [h.hash, h.salt, h.iterations, at, id],
    );
    await exec('UPDATE sessions SET revoked_at = ? WHERE admin_id = ? AND revoked_at IS NULL', [
      at,
      id,
    ]);
    return { created: false, password };
  }
  await exec(
    `INSERT INTO admins (id, email, password_hash, password_salt, password_iterations, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [crypto.randomUUID(), email, h.hash, h.salt, h.iterations, at, at],
  );
  return { created: true, password };
}

/** Executor over a D1 binding (local). */
export function d1Exec(db: D1Database): Exec {
  return async (sql, params) => {
    const { results } = await db
      .prepare(sql)
      .bind(...params)
      .all<Record<string, unknown>>();
    return results;
  };
}

/** Executor over the D1 HTTP API (remote), with `params` sent apart from the SQL text. */
export function httpExec(opts: {
  accountId: string;
  databaseId: string;
  token: string;
  fetchFn?: typeof fetch;
}): Exec {
  const url = `https://api.cloudflare.com/client/v4/accounts/${opts.accountId}/d1/database/${opts.databaseId}/query`;
  const fetchFn = opts.fetchFn ?? fetch;
  return async (sql, params) => {
    const res = await fetchFn(url, {
      method: 'POST',
      headers: { Authorization: `Bearer ${opts.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ sql, params }),
    });
    const body = (await res.json().catch(() => null)) as {
      success?: boolean;
      result?: { results?: Record<string, unknown>[] }[];
    } | null;
    if (!res.ok || !body?.success) throw new Error(`D1 HTTP API failed with status ${res.status}`);
    return body.result?.[0]?.results ?? [];
  };
}

function productionDatabaseId(): string {
  const raw = readFileSync(resolve(import.meta.dirname, '..', 'wrangler.jsonc'), 'utf8');
  const config = JSON.parse(raw.replace(/^\s*\/\/.*$/gm, '')) as {
    d1_databases: { database_id: string }[];
  };
  return config.d1_databases[0]?.database_id as string;
}

if (import.meta.main) {
  const [email, mode] = process.argv.slice(2);
  if (!email || (mode !== '--local' && mode !== '--remote')) {
    console.error('Usage: bun scripts/create-admin.ts <email> --local|--remote');
    process.exit(2);
  }
  if (!LoginRequest.shape.email.safeParse(email).success) {
    console.error('Invalid email; nothing was written.');
    process.exit(2);
  }

  let result: UpsertResult;
  if (mode === '--remote') {
    const token = process.env.CLOUDFLARE_API_TOKEN;
    const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;
    if (!token || !accountId) {
      console.error('Set CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID in this shell first.');
      process.exit(2);
    }
    result = await upsertAdmin(
      httpExec({ accountId, databaseId: productionDatabaseId(), token }),
      email,
    );
  } else {
    // The same persisted local D1 that `wrangler dev` uses (.wrangler/state).
    const { getPlatformProxy } = await import('wrangler');
    const proxy = await getPlatformProxy<{ DB: D1Database }>({
      configPath: resolve(import.meta.dirname, '..', 'wrangler.jsonc'),
      persist: true,
    });
    try {
      result = await upsertAdmin(d1Exec(proxy.env.DB), email);
    } finally {
      await proxy.dispose();
    }
  }

  console.log(
    result.created
      ? `Admin created (${mode.slice(2)}): ${email}`
      : `Password reset and sessions revoked (${mode.slice(2)}): ${email}`,
  );
  console.log(`Password (shown only now): ${result.password}`);
}
