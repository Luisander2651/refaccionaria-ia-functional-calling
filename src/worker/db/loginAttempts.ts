/** Data access for login attempts, used by the lockout (spec 002, decision 022; decision 024). */
import { and, desc, eq, gt, lt, max, sql } from 'drizzle-orm';
import { db } from './client';
import { login_attempts as attempts } from './schema';

/**
 * Timestamps of the newest failures of one email + IP pair, newest first: only after `since`
 * and after the pair's last success (a success resets the count).
 */
export async function lastFailures(
  binding: D1Database,
  email: string,
  ip: string,
  since: string,
  limit: number,
): Promise<string[]> {
  const d = db(binding);
  const pair = and(eq(attempts.email, email), eq(attempts.ip, ip));
  const lastSuccess = d
    .select({ at: max(attempts.attempted_at) })
    .from(attempts)
    .where(and(pair, eq(attempts.succeeded, 1)));
  const rows = await d
    .select({ attempted_at: attempts.attempted_at })
    .from(attempts)
    .where(
      and(
        pair,
        eq(attempts.succeeded, 0),
        gt(attempts.attempted_at, since),
        gt(attempts.attempted_at, sql`COALESCE((${lastSuccess}), '')`),
      ),
    )
    .orderBy(desc(attempts.attempted_at))
    .limit(limit);
  return rows.map((r) => r.attempted_at);
}

export async function recordAttempt(
  binding: D1Database,
  a: { email: string; ip: string; at: string; succeeded: boolean },
): Promise<void> {
  await db(binding)
    .insert(attempts)
    .values({ email: a.email, ip: a.ip, attempted_at: a.at, succeeded: a.succeeded ? 1 : 0 });
}

/** Housekeeping: attempts older than `before` are no longer needed. */
export async function deleteAttemptsBefore(binding: D1Database, before: string): Promise<void> {
  await db(binding).delete(attempts).where(lt(attempts.attempted_at, before));
}
