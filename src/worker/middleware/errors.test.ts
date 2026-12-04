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

test('spec 020: a Drizzle query error is logged without its bound parameters', async () => {
  const err = Object.assign(
    new Error('Failed query: select ... where email = ?\nparams: secret@example.com,10.0.0.1'),
    {
      query: 'select ... where email = ?',
      params: ['secret@example.com', '10.0.0.1'],
      cause: new Error('D1_ERROR'),
    },
  );
  const app = new Hono<AppEnv>().get('/boom', () => {
    throw err;
  });
  app.onError(onError);
  const lines: string[] = [];
  const spy = spyOn(console, 'error').mockImplementation((...args: unknown[]) => {
    lines.push(
      args
        .map((a) =>
          typeof a === 'object' && a !== null
            ? JSON.stringify(a, Object.getOwnPropertyNames(a))
            : String(a),
        )
        .join(' '),
    );
  });
  try {
    const res = await app.request('/boom');
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: 'internal_error' });
  } finally {
    spy.mockRestore();
  }
  const all = lines.join(' | ');
  expect(all).toContain('select ... where email = ?');
  expect(all).not.toContain('secret@example.com');
  expect(all).not.toContain('10.0.0.1');
});
