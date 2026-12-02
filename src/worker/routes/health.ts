import { Hono } from 'hono';
import { HealthResponse } from '../../../shared/health';
import type { AppEnv } from '../env';
import { getHealth } from '../services/health';

export const healthRoutes = new Hono<AppEnv>().get('/', async (c) => {
  return c.json(HealthResponse.parse(await getHealth(c.env)));
});
