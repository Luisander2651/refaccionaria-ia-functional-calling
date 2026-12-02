/** Bindings available to the Worker (see wrangler.jsonc). */
export type Env = {
  DB: D1Database;
};

export type AppEnv = { Bindings: Env };
