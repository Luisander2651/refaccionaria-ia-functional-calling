import { expect, test } from 'bun:test';
import { securityHeaders as expectedHeaders } from '../../shared/securityHeaders';
import { createApp } from './app';
import type { Env } from './env';

test('CA-3: an unknown /api route returns JSON 404, never the web app', async () => {
  const res = await createApp().request('/api/nope');
  expect(res.status).toBe(404);
  expect(res.headers.get('content-type')).toContain('application/json');
  expect(await res.json()).toEqual({ error: 'not_found' });
});

// Spec 003: the rate limit runs first on /api/*.

/** A D1 that fails the test if anything touches it. */
const untouchableDb = new Proxy({} as D1Database, {
  get() {
    throw new Error('D1 was touched');
  },
});
const refuse = { limit: async () => ({ success: false }) } as unknown as RateLimit;
const allow = { limit: async () => ({ success: true }) } as unknown as RateLimit;

test('spec 003 CA-1: a refused login never reaches the service (no PBKDF2, no D1)', async () => {
  const env: Env = { DB: untouchableDb, RATE_LIMIT_LOGIN: refuse, RATE_LIMIT_API: allow };
  const res = await createApp().request(
    '/api/auth/login',
    {
      method: 'POST',
      headers: { Origin: 'http://localhost', 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'admin@example.com', password: 'right-password' }),
    },
    env,
  );
  expect(res.status).toBe(429);
  expect(await res.json()).toEqual({ error: 'rate_limited' });
});

test('spec 003 CA-2: the API limit refuses other routes but not login', async () => {
  const env: Env = { DB: untouchableDb, RATE_LIMIT_LOGIN: allow, RATE_LIMIT_API: refuse };
  const res = await createApp().request('/api/health', {}, env);
  expect(res.status).toBe(429);
  // Login passes the limit and reaches validation (400: no body), so it was not refused.
  const login = await createApp().request(
    '/api/auth/login',
    { method: 'POST', headers: { Origin: 'http://localhost' } },
    env,
  );
  expect(login.status).toBe(400);
});

test('spec 003 CA-4: the limit comes before the Origin check and the body; 429 has the security headers', async () => {
  const env: Env = { DB: untouchableDb, RATE_LIMIT_LOGIN: refuse, RATE_LIMIT_API: refuse };
  const app = createApp();
  const badOrigin = await app.request(
    '/api/auth/login',
    { method: 'POST', headers: { Origin: 'https://evil.example' }, body: '{}' },
    env,
  );
  expect(badOrigin.status).toBe(429);
  const badBody = await app.request(
    '/api/auth/login',
    { method: 'POST', headers: { Origin: 'http://localhost' }, body: 'not json' },
    env,
  );
  expect(badBody.status).toBe(429);
  for (const [name, value] of Object.entries(expectedHeaders)) {
    expect(badBody.headers.get(name)).toBe(value);
  }
  expect(await badBody.text()).toBe('{"error":"rate_limited"}');
});
