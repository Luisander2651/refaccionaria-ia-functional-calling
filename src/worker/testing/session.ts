import { searchKey } from '../../../shared/catalog';
import type { Env } from '../env';
import { hashToken } from '../services/password';
import { insertTestAdmin } from './admins';

/**
 * Test helper: an admin with a live session. Returns the Cookie header value for requests and
 * the admin id. One hour of life; the token is only for tests.
 */
export async function adminSession(
  env: Env,
  email = 'admin@example.com',
  token = `test-token-${crypto.randomUUID()}`,
): Promise<{ cookie: string; adminId: string }> {
  const adminId = await insertTestAdmin(env, email, 'pw');
  const now = new Date();
  await env.DB.prepare(
    'INSERT INTO sessions (token_hash, admin_id, created_at, last_seen_at, expires_at) VALUES (?, ?, ?, ?, ?)',
  )
    .bind(
      await hashToken(token),
      adminId,
      now.toISOString(),
      now.toISOString(),
      new Date(now.getTime() + 3600_000).toISOString(),
    )
    .run();
  return { cookie: `__Host-session=${token}`, adminId };
}

/** Test helper: inserts a part of a brand straight into D1 (the part service is spec 008). */
export async function insertTestPart(
  env: Env,
  brandId: string,
  name = 'Rodillo',
  opts: { sellCents?: number; active?: boolean } = {},
): Promise<string> {
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  await env.DB.prepare(
    `INSERT INTO parts (id, name, brand_id, buy_cents, margin_bp, sell_cents, active, search_key, created_at, updated_at)
     VALUES (?, ?, ?, 100000, 3500, ?, ?, ?, ?, ?)`,
  )
    .bind(
      id,
      name,
      brandId,
      opts.sellCents ?? 135000,
      opts.active === false ? 0 : 1,
      searchKey(name),
      now,
      now,
    )
    .run();
  return id;
}
