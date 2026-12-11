import { securityHeaders } from '../../shared/securityHeaders';
import { createApp } from './app';
import type { Env } from './env';
import { mcpHandler } from './mcp/handler';
import { providerFor } from './oauth/provider';

const app = createApp();
const handlers = { mcp: mcpHandler, app };

/** Adds the shared security headers to answers the OAuth library builds itself (S-05). */
export function withSecurityHeaders(res: Response): Response {
  const out = new Response(res.body, res);
  for (const [name, value] of Object.entries(securityHeaders)) out.headers.set(name, value);
  return out;
}

/**
 * Worker entry (spec 017). The OAuth provider answers discovery, `/register` and `/token`, checks
 * the token on `/mcp` and passes everything else to the Hono app (`/api/*`).
 */
export default {
  async fetch(request, env, ctx) {
    const provider = providerFor(new URL(request.url).origin, handlers);
    return withSecurityHeaders(await provider.fetch(request, env, ctx));
  },
} satisfies ExportedHandler<Env>;
