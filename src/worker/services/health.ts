import type { HealthResponse } from '../../../shared/health';
import { pingDatabase } from '../db/health';
import type { Env } from '../env';

/** Health use case: the Worker answers and D1 responds. Throws if the database doesn't. */
export async function getHealth(env: Env): Promise<HealthResponse> {
  if (!(await pingDatabase(env.DB))) {
    throw new Error('database did not answer the health check');
  }
  return { status: 'ok', db: 'ok' };
}
