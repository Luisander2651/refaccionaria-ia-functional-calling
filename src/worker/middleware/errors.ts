import type { ErrorHandler, NotFoundHandler } from 'hono';
import type { ApiError } from '../../../shared/errors';
import type { AppEnv } from '../env';

/** Unknown /api/* route: JSON 404, never the web app. */
export const notFound: NotFoundHandler<AppEnv> = (c) =>
  c.json<ApiError>({ error: 'not_found' }, 404);

/**
 * What goes to the log for an error. Drizzle's query errors carry the bound parameters in
 * their message (emails, IPs, token hashes), so only the SQL text and the cause are kept
 * (S-11, spec 020). Detected by its shape (`query` and `params`), so this middleware doesn't
 * import drizzle-orm (A-1) and doesn't depend on class names.
 */
export function isQueryError(
  err: unknown,
): err is Error & { query: string; params: unknown[]; cause?: unknown } {
  return (
    err instanceof Error &&
    typeof (err as { query?: unknown }).query === 'string' &&
    Array.isArray((err as { params?: unknown }).params)
  );
}

export function loggable(err: unknown): unknown {
  if (isQueryError(err)) return { error: 'DrizzleQueryError', query: err.query, cause: err.cause };
  return err;
}

/**
 * Unhandled error: generic JSON 500. The message, stack and the SQL text stay in the server
 * log only, never the query parameters (S-11).
 */
export const onError: ErrorHandler<AppEnv> = (err, c) => {
  console.error('internal_error', loggable(err));
  return c.json<ApiError>({ error: 'internal_error' }, 500);
};
