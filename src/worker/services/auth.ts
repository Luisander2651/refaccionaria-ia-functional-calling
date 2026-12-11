/**
 * Login, session check and logout (spec 002; funcionamiento.md §3; decision 022).
 * Routes call these use cases; only db/ runs SQL (A-1). `now` is injected so expiry and
 * lockout can be tested with a controlled clock.
 */
import {
  LOCK_MINUTES,
  LOGIN_MAX_FAILURES,
  LOGIN_WINDOW_MINUTES,
  type LoginRequest,
  SESSION_IDLE_MINUTES,
  SESSION_MAX_HOURS,
} from '../../../shared/auth';
import { findAdminByEmail, findAdminPasswordChange, updateAdminPassword } from '../db/admins';
import { deleteAttemptsBefore, lastFailures, recordAttempt } from '../db/loginAttempts';
import { findSession, insertSession, revokeSession, touchSession } from '../db/sessions';
import type { Env } from '../env';
import {
  burnPasswordCheck,
  generateToken,
  hashPassword,
  hashToken,
  PBKDF2_ITERATIONS,
  verifyPassword,
} from './password';

const MINUTE = 60_000;
/** `last_seen_at` is written at most this often, to keep D1 writes low. */
const TOUCH_EVERY_MS = 5 * MINUTE;
/** Login attempts older than this are deleted on later logins. */
const ATTEMPTS_KEPT_MS = 24 * 60 * MINUTE;

export type LoginResult =
  | { kind: 'ok'; email: string; token: string }
  | { kind: 'invalid'; remainingAttempts: number }
  | { kind: 'locked'; retryAt: Date };

export type Session = { adminId: string; email: string; tokenHash: string };

const iso = (d: Date) => d.toISOString();
const ago = (now: Date, ms: number) => new Date(now.getTime() - ms);

/**
 * Lockout rule: the pair is locked while its newest LOGIN_MAX_FAILURES failures (since its last
 * success) fit within LOGIN_WINDOW_MINUTES and LOCK_MINUTES haven't passed since the newest one.
 * `failures` are ISO timestamps, newest first.
 */
export function lockedUntil(failures: string[], now: Date): Date | null {
  if (failures.length < LOGIN_MAX_FAILURES) return null;
  const newest = new Date(failures[0] as string);
  const oldest = new Date(failures[LOGIN_MAX_FAILURES - 1] as string);
  if (newest.getTime() - oldest.getTime() > LOGIN_WINDOW_MINUTES * MINUTE) return null;
  const until = new Date(newest.getTime() + LOCK_MINUTES * MINUTE);
  return now < until ? until : null;
}

export async function login(
  env: Env,
  input: LoginRequest,
  ip: string,
  now: Date = new Date(),
): Promise<LoginResult> {
  const { email, password } = input;
  const window = LOGIN_WINDOW_MINUTES * MINUTE;
  const failures = await lastFailures(
    env.DB,
    email,
    ip,
    iso(ago(now, window + LOCK_MINUTES * MINUTE)),
    LOGIN_MAX_FAILURES,
  );

  const until = lockedUntil(failures, now);
  // Locked: the password is not even checked, so a right one doesn't get through (CA-3).
  if (until) return { kind: 'locked', retryAt: until };

  const admin = await findAdminByEmail(env.DB, email);
  let ok = false;
  if (admin) {
    ok = await verifyPassword(password, {
      hash: admin.password_hash,
      salt: admin.password_salt,
      iterations: admin.password_iterations,
    });
  } else {
    await burnPasswordCheck(password);
  }

  // Housekeeping on every checked attempt, so failed logins can't grow the table forever.
  await deleteAttemptsBefore(env.DB, iso(ago(now, ATTEMPTS_KEPT_MS)));

  if (!admin || !ok) {
    await recordAttempt(env.DB, { email, ip, at: iso(now), succeeded: false });
    const inWindow = failures.filter((f) => new Date(f) > ago(now, window)).length + 1;
    return { kind: 'invalid', remainingAttempts: Math.max(0, LOGIN_MAX_FAILURES - inWindow) };
  }

  // Decision 027: a hash stored with an older count is replaced now that the password is known.
  if (admin.password_iterations !== PBKDF2_ITERATIONS) {
    await updateAdminPassword(env.DB, admin.id, await hashPassword(password), iso(now));
  }

  const token = generateToken();
  await recordAttempt(env.DB, { email, ip, at: iso(now), succeeded: true });
  await insertSession(env.DB, {
    tokenHash: await hashToken(token),
    adminId: admin.id,
    now: iso(now),
    expiresAt: iso(new Date(now.getTime() + SESSION_MAX_HOURS * 60 * MINUTE)),
  });
  return { kind: 'ok', email: admin.email, token };
}

/** The session behind a cookie token, or null if unknown, revoked, expired or idle (CA-4). */
export async function getSession(
  env: Env,
  token: string,
  now: Date = new Date(),
): Promise<Session | null> {
  const tokenHash = await hashToken(token);
  const row = await findSession(env.DB, tokenHash);
  if (!row || row.revoked_at) return null;
  if (now >= new Date(row.expires_at)) return null;
  const lastSeen = new Date(row.last_seen_at);
  if (now.getTime() - lastSeen.getTime() >= SESSION_IDLE_MINUTES * MINUTE) return null;
  if (now.getTime() - lastSeen.getTime() >= TOUCH_EVERY_MS) {
    await touchSession(env.DB, tokenHash, iso(now));
  }
  return { adminId: row.admin_id, email: row.email, tokenHash };
}

/** Revokes the session on the server (CA-5). Unknown tokens are ignored. */
export async function logout(env: Env, tokenHash: string, now: Date = new Date()): Promise<void> {
  await revokeSession(env.DB, tokenHash, iso(now));
}

/** Spec 025: when the admin's password was last reset, or `null` if never (or no such admin). */
export async function adminPasswordChangedAt(env: Env, adminId: string): Promise<string | null> {
  return (await findAdminPasswordChange(env.DB, adminId))?.passwordChangedAt ?? null;
}

/**
 * `/mcp` (spec 017 R-1, spec 025 R-4): the token's admin must still exist, and the connection
 * must be newer than the admin's last password reset (decision 045). A connection without
 * `connectedAt` (made before spec 025) is valid only while the admin has never been reset.
 */
export async function mcpConnectionValid(
  env: Env,
  adminId: string,
  connectedAt: string | undefined,
): Promise<boolean> {
  const admin = await findAdminPasswordChange(env.DB, adminId);
  if (!admin) return false;
  if (admin.passwordChangedAt === null) return true;
  if (!connectedAt) return false;
  return Date.parse(connectedAt) > Date.parse(admin.passwordChangedAt);
}
