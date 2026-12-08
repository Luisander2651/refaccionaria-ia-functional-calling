import { z } from 'zod';

/** Generic error body returned by the API. It never carries internal details (S-11). */
export const ApiError = z.object({
  error: z.enum([
    'not_found',
    'internal_error',
    'invalid_request',
    'unauthorized',
    'forbidden',
    // Spec 003 (decision 026): over the request rate limit; sent with Retry-After.
    'rate_limited',
  ]),
});

export type ApiError = z.infer<typeof ApiError>;
