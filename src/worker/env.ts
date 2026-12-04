import type { Session } from './services/auth';

/** Bindings available to the Worker (see wrangler.jsonc). */
export type Env = {
  DB: D1Database;
};

/** Values the middleware puts on the request context. */
export type Variables = {
  /** Set by requireAdmin on protected routes (spec 002). */
  session: Session;
};

export type AppEnv = { Bindings: Env; Variables: Variables };
