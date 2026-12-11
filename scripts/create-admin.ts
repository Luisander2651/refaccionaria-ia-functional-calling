/**
 * Creates an admin, or resets an existing admin's password (spec 002, CA-10; decision 022).
 * Prints a generated 24-character password once. Resetting revokes that admin's sessions.
 *
 *   bun scripts/create-admin.ts <email> --local    local D1 used by `bun run dev`
 *   bun scripts/create-admin.ts <email> --remote   production D1, through the D1 HTTP API;
 *                                                  needs CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID
 *
 * Every statement goes through Drizzle with bound parameters, locally and remotely (S-06;
 * decision 024). A reset also ends the admin's MCP connections (`password_changed_at`, spec 025,
 * decision 045). Nothing but the new
 * password is printed; the hash never leaves the database write.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { and, eq, isNull } from 'drizzle-orm';
import { drizzle as drizzleD1 } from 'drizzle-orm/d1';
import type { BaseSQLiteDatabase } from 'drizzle-orm/sqlite-core';
import { drizzle as drizzleProxy } from 'drizzle-orm/sqlite-proxy';
import { LoginRequest } from '../shared/auth';
import { admins, schema, sessions } from '../src/worker/db/schema';
import { isQueryError } from '../src/worker/middleware/errors';
import { generatePassword, hashPassword } from '../src/worker/services/password';

/** Any async SQLite Drizzle database with our schema: the local D1 binding or the HTTP proxy. */
export type AdminDb = BaseSQLiteDatabase<'async', unknown, typeof schema>;

export type UpsertResult = { created: boolean; password: string };

export async function upsertAdmin(
  d: AdminDb,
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

  const existing = await d
    .select({ id: admins.id })
    .from(admins)
    .where(eq(admins.email, email))
    .get();
  if (existing) {
    await d
      .update(admins)
      .set({
        password_hash: h.hash,
        password_salt: h.salt,
        password_iterations: h.iterations,
        updated_at: at,
        // Spec 025 (decision 045): ends every Claude Desktop connection made before now.
        password_changed_at: at,
      })
      .where(eq(admins.id, existing.id));
    await d
      .update(sessions)
      .set({ revoked_at: at })
      .where(and(eq(sessions.admin_id, existing.id), isNull(sessions.revoked_at)));
    return { created: false, password };
  }
  await d.insert(admins).values({
    id: crypto.randomUUID(),
    email,
    password_hash: h.hash,
    password_salt: h.salt,
    password_iterations: h.iterations,
    created_at: at,
    updated_at: at,
  });
  return { created: true, password };
}

/** Drizzle over a D1 binding (local). */
export function d1Db(binding: D1Database): AdminDb {
  return drizzleD1(binding, { schema }) as unknown as AdminDb;
}

/**
 * Drizzle over the D1 HTTP API (remote): its SQLite proxy posts each statement to `/raw` with
 * `params` sent apart from the SQL text (S-06).
 */
export function httpDb(opts: {
  accountId: string;
  databaseId: string;
  token: string;
  fetchFn?: typeof fetch;
}): AdminDb {
  const url = `https://api.cloudflare.com/client/v4/accounts/${opts.accountId}/d1/database/${opts.databaseId}/raw`;
  const fetchFn = opts.fetchFn ?? fetch;
  return drizzleProxy(
    async (sql, params, method) => {
      const res = await fetchFn(url, {
        method: 'POST',
        headers: { Authorization: `Bearer ${opts.token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ sql, params }),
      });
      const body = (await res.json().catch(() => null)) as {
        success?: boolean;
        result?: { results?: { rows?: unknown[][] } }[];
      } | null;
      if (!res.ok || !body?.success)
        throw new Error(`D1 HTTP API failed with status ${res.status}`);
      const rows = body.result?.[0]?.results?.rows ?? [];
      // For `get`, the proxy expects the single row's values, or undefined when there is none
      // (an empty array would read as a row with undefined columns). Its type says any[].
      return { rows: (method === 'get' ? rows[0] : rows) as unknown[] };
    },
    { schema },
  ) as unknown as AdminDb;
}

/** A message for the operator that never includes query parameters. */
export function describeError(e: unknown): string {
  if (isQueryError(e)) return e.cause instanceof Error ? e.cause.message : 'database query failed';
  return e instanceof Error ? e.message : 'unknown error';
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
  try {
    if (mode === '--remote') {
      const token = process.env.CLOUDFLARE_API_TOKEN;
      const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;
      if (!token || !accountId) {
        console.error('Set CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID in this shell first.');
        process.exit(2);
      }
      result = await upsertAdmin(
        httpDb({ accountId, databaseId: productionDatabaseId(), token }),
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
        result = await upsertAdmin(d1Db(proxy.env.DB), email);
      } finally {
        await proxy.dispose();
      }
    }
  } catch (e) {
    // Drizzle's error message carries the bound parameters (here: the password hash and salt);
    // print only the cause (S-11, spec 020).
    console.error(`Nothing was written: ${describeError(e)}`);
    process.exit(1);
  }

  console.log(
    result.created
      ? `Admin created (${mode.slice(2)}): ${email}`
      : `Password reset and sessions revoked (${mode.slice(2)}): ${email}`,
  );
  console.log(`Password (shown only now): ${result.password}`);
}
