import type { MiddlewareHandler } from 'hono';
import { deleteCookie, getCookie } from 'hono/cookie';
import { SESSION_COOKIE } from '../../../shared/auth';
import type { ApiError } from '../../../shared/errors';
import type { AppEnv } from '../env';
import { getSession } from '../services/auth';

/**
 * The single auth check for the panel (S-01): without a valid session it answers 401 and
 * clears the cookie; otherwise it puts the session on the context for the route.
 */
export const requireAdmin: MiddlewareHandler<AppEnv> = async (c, next) => {
  const token = getCookie(c, SESSION_COOKIE);
  const session = token ? await getSession(c.env, token) : null;
  if (!session) {
    if (token) deleteCookie(c, SESSION_COOKIE, { path: '/', secure: true });
    return c.json<ApiError>({ error: 'unauthorized' }, 401);
  }
  c.set('session', session);
  await next();
};
