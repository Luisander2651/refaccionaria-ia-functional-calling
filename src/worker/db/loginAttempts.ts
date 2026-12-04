/** Data access for login attempts, used by the lockout (spec 002, decision 022). */

/**
 * Timestamps of the newest failures of one email + IP pair, newest first: only after `since`
 * and after the pair's last success (a success resets the count).
 */
export async function lastFailures(
  db: D1Database,
  email: string,
  ip: string,
  since: string,
  limit: number,
): Promise<string[]> {
  const { results } = await db
    .prepare(
      `SELECT attempted_at FROM login_attempts
       WHERE email = ? AND ip = ? AND succeeded = 0 AND attempted_at > ?
         AND attempted_at > COALESCE(
           (SELECT MAX(attempted_at) FROM login_attempts WHERE email = ? AND ip = ? AND succeeded = 1),
           '')
       ORDER BY attempted_at DESC LIMIT ?`,
    )
    .bind(email, ip, since, email, ip, limit)
    .all<{ attempted_at: string }>();
  return results.map((r) => r.attempted_at);
}

export async function recordAttempt(
  db: D1Database,
  a: { email: string; ip: string; at: string; succeeded: boolean },
): Promise<void> {
  await db
    .prepare('INSERT INTO login_attempts (email, ip, attempted_at, succeeded) VALUES (?, ?, ?, ?)')
    .bind(a.email, a.ip, a.at, a.succeeded ? 1 : 0)
    .run();
}

/** Housekeeping: attempts older than `before` are no longer needed. */
export async function deleteAttemptsBefore(db: D1Database, before: string): Promise<void> {
  await db.prepare('DELETE FROM login_attempts WHERE attempted_at < ?').bind(before).run();
}
