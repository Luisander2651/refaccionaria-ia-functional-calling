import type { OAuthHelpers } from '@cloudflare/workers-oauth-provider';
import type { Session } from './services/auth';

/** Bindings available to the Worker (see wrangler.jsonc). */
export type Env = {
  DB: D1Database;
  /** Request rate limits (spec 003, decision 026). Optional: when missing, requests go on (fail open). */
  RATE_LIMIT_LOGIN?: RateLimit;
  RATE_LIMIT_API?: RateLimit;
  /** Public catalog, /api/catalog/* (spec 023, decision 038). */
  RATE_LIMIT_CATALOG?: RateLimit;
  /** `/mcp`, 60 per minute per token (spec 017, decision 026). */
  RATE_LIMIT_MCP?: RateLimit;
  /** OAuth grants, clients and hashed tokens; written only by the OAuth library (spec 017). */
  OAUTH_KV?: KVNamespace;
  /** OAuth helpers the library adds for the non-`/mcp` handler (spec 017 T2: `/api/oauth/*`). */
  OAUTH_PROVIDER?: OAuthHelpers;
};

/** Values the middleware puts on the request context. */
export type Variables = {
  /** Set by requireAdmin on protected routes (spec 002). */
  session: Session;
};

export type AppEnv = { Bindings: Env; Variables: Variables };
