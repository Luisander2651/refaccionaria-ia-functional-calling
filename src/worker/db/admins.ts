/** Data access for admins (spec 002), through Drizzle (decision 024; A-1, S-06). */
import { eq } from 'drizzle-orm';
import { db } from './client';
import { admins } from './schema';

export type AdminRow = Pick<
  typeof admins.$inferSelect,
  'id' | 'email' | 'password_hash' | 'password_salt' | 'password_iterations'
>;

export async function findAdminByEmail(
  binding: D1Database,
  email: string,
): Promise<AdminRow | null> {
  const row = await db(binding)
    .select({
      id: admins.id,
      email: admins.email,
      password_hash: admins.password_hash,
      password_salt: admins.password_salt,
      password_iterations: admins.password_iterations,
    })
    .from(admins)
    .where(eq(admins.email, email))
    .get();
  return row ?? null;
}

/** Spec 025: an admin's last password reset, or `null` if the admin doesn't exist. */
export async function findAdminPasswordChange(
  binding: D1Database,
  id: string,
): Promise<{ passwordChangedAt: string | null } | null> {
  const row = await db(binding)
    .select({ passwordChangedAt: admins.password_changed_at })
    .from(admins)
    .where(eq(admins.id, id))
    .get();
  return row ?? null;
}

/** Replaces an admin's password hash (rehash at login, decision 027). Sessions are not touched. */
export async function updateAdminPassword(
  binding: D1Database,
  id: string,
  hash: { hash: string; salt: string; iterations: number },
  now: string,
): Promise<void> {
  await db(binding)
    .update(admins)
    .set({
      password_hash: hash.hash,
      password_salt: hash.salt,
      password_iterations: hash.iterations,
      updated_at: now,
    })
    .where(eq(admins.id, id))
    .run();
}
