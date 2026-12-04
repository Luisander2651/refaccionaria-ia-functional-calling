/** Data access for sessions (spec 002). Only the SHA-256 of the token is stored (S-03). */
export type SessionRow = {
  admin_id: string;
  email: string;
  last_seen_at: string;
  expires_at: string;
  revoked_at: string | null;
};

export async function insertSession(
  db: D1Database,
  s: { tokenHash: string; adminId: string; now: string; expiresAt: string },
): Promise<void> {
  await db
    .prepare(
      'INSERT INTO sessions (token_hash, admin_id, created_at, last_seen_at, expires_at) VALUES (?, ?, ?, ?, ?)',
    )
    .bind(s.tokenHash, s.adminId, s.now, s.now, s.expiresAt)
    .run();
}

export function findSession(db: D1Database, tokenHash: string): Promise<SessionRow | null> {
  return db
    .prepare(
      `SELECT s.admin_id, a.email, s.last_seen_at, s.expires_at, s.revoked_at
       FROM sessions s JOIN admins a ON a.id = s.admin_id
       WHERE s.token_hash = ?`,
    )
    .bind(tokenHash)
    .first<SessionRow>();
}

export async function touchSession(db: D1Database, tokenHash: string, now: string): Promise<void> {
  await db
    .prepare('UPDATE sessions SET last_seen_at = ? WHERE token_hash = ?')
    .bind(now, tokenHash)
    .run();
}

export async function revokeSession(db: D1Database, tokenHash: string, now: string): Promise<void> {
  await db
    .prepare('UPDATE sessions SET revoked_at = ? WHERE token_hash = ? AND revoked_at IS NULL')
    .bind(now, tokenHash)
    .run();
}
