import { afterAll, beforeAll, expect, spyOn, test } from 'bun:test';
import { HealthResponse } from '../../../shared/health';
import { createApp } from '../app';
import type { Env } from '../env';
import { createLocalEnv } from '../testing/localEnv';

let env: Env;
let dispose: () => Promise<void>;

beforeAll(async () => {
  ({ env, dispose } = await createLocalEnv());
}, 120_000);

afterAll(async () => {
  await dispose();
});

test('CA-2: GET /api/health answers 200 with the shared contract, using local D1', async () => {
  const res = await createApp().request('/api/health', {}, env);
  expect(res.status).toBe(200);
  expect(HealthResponse.parse(await res.json())).toEqual({ status: 'ok', db: 'ok' });
});

test('CA-2: if D1 does not answer, health returns the generic 500', async () => {
  const broken = {
    DB: {
      prepare: () => ({
        first: async () => {
          throw new Error('D1_ERROR: connection lost');
        },
      }),
    } as unknown as D1Database,
  };
  const log = spyOn(console, 'error').mockImplementation(() => {});
  const res = await createApp().request('/api/health', {}, broken);
  expect(res.status).toBe(500);
  expect(await res.json()).toEqual({ error: 'internal_error' });
  log.mockRestore();
});
