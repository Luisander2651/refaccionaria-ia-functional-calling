import { Hono } from 'hono';
import type { AppEnv } from './env';
import { notFound, onError } from './middleware/errors';
import { securityHeaders } from './middleware/securityHeaders';
import { healthRoutes } from './routes/health';

/** Builds the Hono app. Only /api/* reaches the Worker; static files are served by Cloudflare. */
export function createApp() {
  const app = new Hono<AppEnv>();
  app.use('*', securityHeaders);
  app.route('/api/health', healthRoutes);
  app.notFound(notFound);
  app.onError(onError);
  return app;
}
