import { Hono } from 'hono';
import type { AppEnv } from './env';
import { notFound, onError } from './middleware/errors';
import { requireSameOrigin } from './middleware/origin';
import { rateLimit } from './middleware/rateLimit';
import { securityHeaders } from './middleware/securityHeaders';
import { adminRoutes, authRoutes } from './routes/auth';
import { catalogRoutes } from './routes/catalog';
import { healthRoutes } from './routes/health';
import { oauthRoutes } from './routes/oauth';

/** Builds the Hono app. Only /api/* reaches the Worker; static files are served by Cloudflare. */
export function createApp() {
  const app = new Hono<AppEnv>();
  app.use('*', securityHeaders);
  // Rate limit first (spec 003): a refused request costs no Origin check, body or service.
  app.use('/api/*', rateLimit);
  app.use('/api/*', requireSameOrigin);
  app.route('/api/health', healthRoutes);
  app.route('/api/catalog', catalogRoutes);
  app.route('/api/auth', authRoutes);
  app.route('/api/admin', adminRoutes);
  app.route('/api/oauth', oauthRoutes);
  app.notFound(notFound);
  app.onError(onError);
  return app;
}
