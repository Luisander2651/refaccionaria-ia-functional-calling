import { Hono } from 'hono';
import type { AppEnv } from './env';
import { notFound, onError } from './middleware/errors';
import { requireSameOrigin } from './middleware/origin';
import { securityHeaders } from './middleware/securityHeaders';
import { adminRoutes, authRoutes } from './routes/auth';
import { healthRoutes } from './routes/health';

/** Builds the Hono app. Only /api/* reaches the Worker; static files are served by Cloudflare. */
export function createApp() {
  const app = new Hono<AppEnv>();
  app.use('*', securityHeaders);
  app.use('/api/*', requireSameOrigin);
  app.route('/api/health', healthRoutes);
  app.route('/api/auth', authRoutes);
  app.route('/api/admin', adminRoutes);
  app.notFound(notFound);
  app.onError(onError);
  return app;
}
