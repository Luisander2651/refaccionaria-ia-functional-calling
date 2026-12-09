import type { Session } from './services/auth';

/** Bindings available to the Worker (see wrangler.jsonc). */
export type Env = {
  DB: D1Database;
  /** Request rate limits (spec 003, decision 026). Optional: when missing, requests go on (fail open). */
  RATE_LIMIT_LOGIN?: RateLimit;
  RATE_LIMIT_API?: RateLimit;
  /** Public catalog, /api/catalog/* (spec 023, decision 038). */
  RATE_LIMIT_CATALOG?: RateLimit;
};

/** Values the middleware puts on the request context. */
export type Variables = {
  /** Set by requireAdmin on protected routes (spec 002). */
  session: Session;
};

export type AppEnv = { Bindings: Env; Variables: Variables };
