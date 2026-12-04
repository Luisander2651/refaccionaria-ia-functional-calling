import { z } from 'zod';

/** Login lockout and session rules (decision 022). Shared so the web app shows the same numbers. */
export const LOGIN_MAX_FAILURES = 5;
export const LOGIN_WINDOW_MINUTES = 15;
export const LOCK_MINUTES = 15;
export const SESSION_MAX_HOURS = 8;
export const SESSION_IDLE_MINUTES = 60;

/** Name of the session cookie. `__Host-` forces Secure, Path=/ and no Domain. */
export const SESSION_COOKIE = '__Host-session';

/** Body of `POST /api/auth/login`. Lengths are bounded (S-09 note on zod; S-02). */
export const LoginRequest = z.object({
  email: z.string().trim().toLowerCase().max(254).pipe(z.email()),
  password: z.string().min(1).max(128),
});
export type LoginRequest = z.infer<typeof LoginRequest>;

/** 200 of login and of `GET /api/auth/me`. */
export const SessionInfo = z.object({
  email: z.email(),
});
export type SessionInfo = z.infer<typeof SessionInfo>;

/** 401 of login: same body whether the email exists or not (S-02, decision 022). */
export const InvalidCredentials = z.object({
  error: z.literal('invalid_credentials'),
  remainingAttempts: z.number().int().min(0).max(LOGIN_MAX_FAILURES),
});
export type InvalidCredentials = z.infer<typeof InvalidCredentials>;

/** 429 of login while the email + IP pair is locked. `retryAt` is ISO 8601 UTC. */
export const Locked = z.object({
  error: z.literal('locked'),
  retryAt: z.iso.datetime(),
});
export type Locked = z.infer<typeof Locked>;
