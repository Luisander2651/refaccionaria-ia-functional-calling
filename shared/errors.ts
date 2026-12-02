import { z } from 'zod';

/** Generic error body returned by the API. It never carries internal details (S-11). */
export const ApiError = z.object({
  error: z.enum(['not_found', 'internal_error']),
});

export type ApiError = z.infer<typeof ApiError>;
