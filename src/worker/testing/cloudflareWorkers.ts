import { mock } from 'bun:test';

/**
 * `cloudflare:workers` exists only inside workerd. The OAuth library (spec 017) imports
 * `WorkerEntrypoint` from it to tell class handlers from object handlers; our handlers are
 * objects, so under `bun test` a plain base class is enough. Preloaded from bunfig.toml.
 */
mock.module('cloudflare:workers', () => ({
  WorkerEntrypoint: class WorkerEntrypoint {
    ctx: unknown;
    env: unknown;
    constructor(ctx: unknown, env: unknown) {
      this.ctx = ctx;
      this.env = env;
    }
  },
}));
