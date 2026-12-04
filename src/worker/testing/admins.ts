import type { Env } from '../env';
import { hashPassword } from '../services/password';

/** Test helper: inserts an admin. Few iterations keep tests fast; the count is stored per row. */
export async function insertTestAdmin(
  env: Env,
  email: string,
  password: string,
  iterations = 1_000,
): Promise<string> {
  const id = crypto.randomUUID();
  const h = await hashPassword(password, iterations);
  const now = new Date().toISOString();
  await env.DB.prepare(
    `INSERT INTO admins (id, email, password_hash, password_salt, password_iterations, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  )
    .bind(id, email, h.hash, h.salt, h.iterations, now, now)
    .run();
  return id;
}
