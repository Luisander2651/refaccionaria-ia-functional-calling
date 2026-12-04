import { InvalidCredentials, Locked, SessionInfo } from '../../../shared/auth';

export type LoginResult =
  | { kind: 'ok'; session: SessionInfo }
  | { kind: 'invalid'; remainingAttempts: number }
  | { kind: 'locked'; retryAt: Date }
  | { kind: 'error' };

async function readJson(res: Response): Promise<unknown> {
  try {
    return await res.json();
  } catch {
    return null;
  }
}

/** POST /api/auth/login. Every answer is validated with the shared contracts (A-6). */
export async function login(email: string, password: string): Promise<LoginResult> {
  try {
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });
    const body = await readJson(res);
    if (res.status === 200) {
      const parsed = SessionInfo.safeParse(body);
      return parsed.success ? { kind: 'ok', session: parsed.data } : { kind: 'error' };
    }
    if (res.status === 401) {
      const parsed = InvalidCredentials.safeParse(body);
      return parsed.success
        ? { kind: 'invalid', remainingAttempts: parsed.data.remainingAttempts }
        : { kind: 'error' };
    }
    if (res.status === 429) {
      const parsed = Locked.safeParse(body);
      return parsed.success
        ? { kind: 'locked', retryAt: new Date(parsed.data.retryAt) }
        : { kind: 'error' };
    }
    return { kind: 'error' };
  } catch {
    return { kind: 'error' };
  }
}

/** POST /api/auth/logout. Resolves true when the server closed the session. */
export async function logout(): Promise<boolean> {
  try {
    const res = await fetch('/api/auth/logout', {
      method: 'POST',
      credentials: 'same-origin',
    });
    return res.ok;
  } catch {
    return false;
  }
}

/** GET /api/auth/me. Returns the session, or null when there is none (401) or it fails. */
export async function me(): Promise<SessionInfo | null> {
  try {
    const res = await fetch('/api/auth/me', { credentials: 'same-origin' });
    if (res.status !== 200) return null;
    const parsed = SessionInfo.safeParse(await readJson(res));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}
