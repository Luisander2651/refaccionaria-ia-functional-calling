import type { ErrorHandler, NotFoundHandler } from 'hono';
import type { ApiError } from '../../../shared/errors';
import type { AppEnv } from '../env';

/** Unknown /api/* route: JSON 404, never the web app. */
export const notFound: NotFoundHandler<AppEnv> = (c) =>
  c.json<ApiError>({ error: 'not_found' }, 404);

/**
 * Unhandled error: generic JSON 500. The message, stack and any SQL stay in the server log
 * only (S-11).
 */
export const onError: ErrorHandler<AppEnv> = (err, c) => {
  console.error('internal_error', err);
  return c.json<ApiError>({ error: 'internal_error' }, 500);
};
