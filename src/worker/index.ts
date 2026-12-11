import type { ApiError } from '../../shared/errors';
import { securityHeaders } from '../../shared/securityHeaders';
import { createApp } from './app';
import type { Env } from './env';
import { mcpHandler } from './mcp/handler';
import { allowed, clientKey, RETRY_AFTER_SECONDS } from './middleware/rateLimit';
import { OAUTH_PATHS, providerFor } from './oauth/provider';

const app = createApp();
const handlers = { mcp: mcpHandler, app };

/** Adds the shared security headers to answers the OAuth library builds itself (S-05). */
export function withSecurityHeaders(res: Response): Response {
  const out = new Response(res.body, res);
  for (const [name, value] of Object.entries(securityHeaders)) out.headers.set(name, value);
  return out;
}

const LIMITED_OAUTH_PATHS = new Set<string>([OAUTH_PATHS.register, OAUTH_PATHS.token]);

/**
 * Decision 043: `/register` and `/token` are public and write to KV (1,000 writes a day on the
 * free plan), so they count on the login binding, 10 per minute per IP, under their own key.
 * Checked before the library reads the body or KV. False when the request must be refused.
 */
export async function oauthEndpointAllowed(request: Request, env: Env): Promise<boolean> {
  if (!LIMITED_OAUTH_PATHS.has(new URL(request.url).pathname)) return true;
  const key = `oauth:${clientKey((name) => request.headers.get(name) ?? undefined)}`;
  return allowed(env, 'RATE_LIMIT_LOGIN', key);
}

/**
 * Worker entry (spec 017). The OAuth provider answers discovery, `/register` and `/token`, checks
 * the token on `/mcp` and passes everything else to the Hono app (`/api/*`).
 */
export default {
  async fetch(request, env, ctx) {
    if (!(await oauthEndpointAllowed(request, env))) {
      return withSecurityHeaders(
        Response.json({ error: 'rate_limited' } satisfies ApiError, {
          status: 429,
          headers: { 'Retry-After': String(RETRY_AFTER_SECONDS) },
        }),
      );
    }
    const provider = providerFor(new URL(request.url).origin, handlers);
    return withSecurityHeaders(await provider.fetch(request, env, ctx));
  },
} satisfies ExportedHandler<Env>;
