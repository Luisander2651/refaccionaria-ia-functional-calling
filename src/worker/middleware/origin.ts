import type { MiddlewareHandler } from 'hono';
import type { ApiError } from '../../../shared/errors';
import type { AppEnv } from '../env';

const MUTATING = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/**
 * CSRF defense in addition to SameSite=Strict (S-04): a mutating request must carry an
 * `Origin` equal to the request's own origin. Missing or foreign → 403.
 */
export const requireSameOrigin: MiddlewareHandler<AppEnv> = async (c, next) => {
  if (MUTATING.has(c.req.method)) {
    const origin = c.req.header('Origin');
    if (!origin || origin !== new URL(c.req.url).origin) {
      return c.json<ApiError>({ error: 'forbidden' }, 403);
    }
  }
  await next();
};
