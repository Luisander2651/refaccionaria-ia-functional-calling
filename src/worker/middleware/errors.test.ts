import { expect, spyOn, test } from 'bun:test';
import { Hono } from 'hono';
import type { AppEnv } from '../env';
import { notFound, onError } from './errors';

function appThatThrows() {
  const app = new Hono<AppEnv>();
  app.get('/api/boom', () => {
    throw new Error('SQLITE_ERROR: no such table: parts');
  });
  app.notFound(notFound);
  app.onError(onError);
  return app;
}

test('CA-4: an unhandled error returns a generic 500 without the message or stack', async () => {
  const log = spyOn(console, 'error').mockImplementation(() => {});
  const res = await appThatThrows().request('/api/boom');
  const body = await res.text();
  expect(res.status).toBe(500);
  expect(JSON.parse(body)).toEqual({ error: 'internal_error' });
  expect(body).not.toContain('SQLITE');
  expect(body).not.toContain('no such table');
  expect(body).not.toContain('at ');
  expect(log).toHaveBeenCalled();
  log.mockRestore();
});
