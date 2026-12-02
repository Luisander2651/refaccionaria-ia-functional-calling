import { expect, test } from 'bun:test';
import { createApp } from './app';

test('CA-3: an unknown /api route returns JSON 404, never the web app', async () => {
  const res = await createApp().request('/api/nope');
  expect(res.status).toBe(404);
  expect(res.headers.get('content-type')).toContain('application/json');
  expect(await res.json()).toEqual({ error: 'not_found' });
});
