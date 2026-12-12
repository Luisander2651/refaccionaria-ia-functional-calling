import { Hono } from 'hono';
import { deleteCookie, setCookie } from 'hono/cookie';
import {
  type InvalidCredentials,
  type Locked,
  LoginRequest,
  SESSION_COOKIE,
  SESSION_MAX_HOURS,
  type SessionInfo,
} from '../../../shared/auth';
import type { ApiError } from '../../../shared/errors';
import type { AppEnv } from '../env';
import { requireAdmin } from '../middleware/requireAdmin';
import { login, logout } from '../services/auth';
import { auditRoutes } from './audit';
import { brandRoutes } from './brands';
import { partRoutes } from './parts';
import { proposalBatchRoutes, proposalRoutes } from './proposals';

/** /api/auth: login (public), logout and me (session). Spec 002. */
export const authRoutes = new Hono<AppEnv>()
  .post('/login', async (c) => {
    const body = await c.req.json().catch(() => null);
    const parsed = LoginRequest.safeParse(body);
    if (!parsed.success) return c.json<ApiError>({ error: 'invalid_request' }, 400);

    // Cloudflare sets CF-Connecting-IP; locally there is none and all attempts share one pair.
    const ip = c.req.header('CF-Connecting-IP') ?? 'local';
    const result = await login(c.env, parsed.data, ip);

    if (result.kind === 'locked') {
      return c.json<Locked>({ error: 'locked', retryAt: result.retryAt.toISOString() }, 429);
    }
    if (result.kind === 'invalid') {
      return c.json<InvalidCredentials>(
        { error: 'invalid_credentials', remainingAttempts: result.remainingAttempts },
        401,
      );
    }
    setCookie(c, SESSION_COOKIE, result.token, {
      httpOnly: true,
      secure: true,
      sameSite: 'Strict',
      path: '/',
      maxAge: SESSION_MAX_HOURS * 3600,
    });
    return c.json<SessionInfo>({ email: result.email });
  })
  .post('/logout', requireAdmin, async (c) => {
    await logout(c.env, c.get('session').tokenHash);
    deleteCookie(c, SESSION_COOKIE, { path: '/', secure: true });
    return c.body(null, 204);
  })
  .get('/me', requireAdmin, (c) => c.json<SessionInfo>({ email: c.get('session').email }));

/**
 * /api/admin: every panel route of later specs is added here, behind requireAdmin (S-01).
 * Unknown paths under it still need a session first.
 */
export const adminRoutes = new Hono<AppEnv>()
  .use('*', requireAdmin)
  .route('/audit', auditRoutes)
  .route('/brands', brandRoutes)
  .route('/parts', partRoutes)
  .route('/proposals', proposalRoutes)
  .route('/proposal-batches', proposalBatchRoutes);
