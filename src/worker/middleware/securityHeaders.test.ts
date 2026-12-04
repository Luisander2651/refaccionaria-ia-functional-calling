import { expect, spyOn, test } from 'bun:test';
import { Hono } from 'hono';
import { securityHeaders as expected } from '../../../shared/securityHeaders';
import { createApp } from '../app';
import type { AppEnv } from '../env';
import { notFound, onError } from './errors';
import { securityHeaders } from './securityHeaders';

function expectSecurityHeaders(res: Response) {
  for (const [name, value] of Object.entries(expected)) {
    expect(res.headers.get(name)).toBe(value);
  }
}

test('CA-5: a 200 API response carries the security headers', async () => {
  const app = new Hono<AppEnv>().use('*', securityHeaders).get('/api/ok', (c) => c.json({}));
  expectSecurityHeaders(await app.request('/api/ok'));
});

test('CA-5: a 404 API response carries the security headers', async () => {
  expectSecurityHeaders(await createApp().request('/api/nope'));
});

test('CA-5: a 500 API response carries the security headers', async () => {
  const log = spyOn(console, 'error').mockImplementation(() => {});
  const app = new Hono<AppEnv>().use('*', securityHeaders).get('/api/boom', () => {
    throw new Error('boom');
  });
  app.notFound(notFound);
  app.onError(onError);
  const res = await app.request('/api/boom');
  expect(res.status).toBe(500);
  expectSecurityHeaders(res);
  log.mockRestore();
});

test('CA-5 (spec 001) and CA-9 (spec 016): the expected headers are the five required ones', () => {
  expect(Object.keys(expected).sort()).toEqual([
    'Content-Security-Policy',
    'Referrer-Policy',
    'Strict-Transport-Security',
    'X-Content-Type-Options',
    'X-Frame-Options',
  ]);
  expect(expected['X-Content-Type-Options']).toBe('nosniff');
  expect(expected['X-Frame-Options']).toBe('DENY');
  expect(expected['Referrer-Policy']).toBe('strict-origin-when-cross-origin');
  expect(expected['Strict-Transport-Security']).toBe('max-age=31536000');
});
