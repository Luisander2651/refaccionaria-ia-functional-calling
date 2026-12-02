import { createMiddleware } from 'hono/factory';
import { securityHeaders as headers } from '../../../shared/securityHeaders';
import type { AppEnv } from '../env';

/** Adds the shared security headers to every Worker response, including 404 and 500 (S-05). */
export const securityHeaders = createMiddleware<AppEnv>(async (c, next) => {
  await next();
  for (const [name, value] of Object.entries(headers)) {
    c.res.headers.set(name, value);
  }
});
