import { expect, test } from 'bun:test';
import { Hono } from 'hono';
import type { AppEnv } from '../env';
import { requireSameOrigin } from './origin';

const app = new Hono<AppEnv>()
  .use('*', requireSameOrigin)
  .post('/api/thing', (c) => c.text('done'))
  .get('/api/thing', (c) => c.text('read'));

const req = (method: string, origin?: string) =>
  app.request('http://localhost/api/thing', {
    method,
    headers: origin ? { Origin: origin } : {},
  });

test('CA-8: a mutating request without Origin or with a foreign one is refused with 403', async () => {
  for (const origin of [undefined, 'https://evil.example', 'http://localhost:8787', 'null']) {
    const res = await req('POST', origin);
    expect({ origin, status: res.status }).toEqual({ origin, status: 403 });
    expect(await res.json()).toEqual({ error: 'forbidden' });
  }
});

test('CA-8: the own origin passes; GET does not need Origin', async () => {
  expect((await req('POST', 'http://localhost')).status).toBe(200);
  expect((await req('GET')).status).toBe(200);
});
