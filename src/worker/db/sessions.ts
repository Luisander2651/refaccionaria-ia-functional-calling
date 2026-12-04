/** Data access for sessions (spec 002). Only the SHA-256 of the token is stored (S-03). */
import { and, eq, isNull } from 'drizzle-orm';
import { db } from './client';
import { admins, sessions } from './schema';

type Session = typeof sessions.$inferSelect;
export type SessionRow = Pick<Session, 'admin_id' | 'last_seen_at' | 'expires_at' | 'revoked_at'> &
  Pick<typeof admins.$inferSelect, 'email'>;

export async function insertSession(
  binding: D1Database,
  s: { tokenHash: string; adminId: string; now: string; expiresAt: string },
): Promise<void> {
  await db(binding).insert(sessions).values({
    token_hash: s.tokenHash,
    admin_id: s.adminId,
    created_at: s.now,
    last_seen_at: s.now,
    expires_at: s.expiresAt,
  });
}

export async function findSession(
  binding: D1Database,
  tokenHash: string,
): Promise<SessionRow | null> {
  const row = await db(binding)
    .select({
      admin_id: sessions.admin_id,
      email: admins.email,
      last_seen_at: sessions.last_seen_at,
      expires_at: sessions.expires_at,
      revoked_at: sessions.revoked_at,
    })
    .from(sessions)
    .innerJoin(admins, eq(admins.id, sessions.admin_id))
    .where(eq(sessions.token_hash, tokenHash))
    .get();
  return row ?? null;
}

export async function touchSession(
  binding: D1Database,
  tokenHash: string,
  now: string,
): Promise<void> {
  await db(binding)
    .update(sessions)
    .set({ last_seen_at: now })
    .where(eq(sessions.token_hash, tokenHash));
}

export async function revokeSession(
  binding: D1Database,
  tokenHash: string,
  now: string,
): Promise<void> {
  await db(binding)
    .update(sessions)
    .set({ revoked_at: now })
    .where(and(eq(sessions.token_hash, tokenHash), isNull(sessions.revoked_at)));
}
