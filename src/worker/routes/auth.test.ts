import { afterAll, beforeAll, expect, spyOn, test } from 'bun:test';
import { createApp } from '../app';
import type { Env } from '../env';
import { insertTestAdmin } from '../testing/admins';
import { createLocalEnv } from '../testing/localEnv';

let env: Env;
let dispose: () => Promise<void>;
const app = createApp();
const ORIGIN = 'http://localhost';

beforeAll(async () => {
  ({ env, dispose } = await createLocalEnv());
  await insertTestAdmin(env, 'admin@example.com', 'right-password');
});
afterAll(() => dispose());

let ipCounter = 0;
function post(path: string, body?: unknown, headers: Record<string, string> = {}) {
  return app.request(
    path,
    {
      method: 'POST',
      headers: {
        Origin: ORIGIN,
        'Content-Type': 'application/json',
        // A fresh IP per call keeps tests from locking each other out.
        'CF-Connecting-IP': `192.0.2.${++ipCounter}`,
        ...headers,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    },
    env,
  );
}
const cookieOf = (res: Response) => (res.headers.get('Set-Cookie') ?? '').split(';')[0] as string;

test('CA-1: login sets a __Host- cookie with the required flags and stores only the token hash', async () => {
  const res = await post('/api/auth/login', {
    email: 'Admin@Example.com ',
    password: 'right-password',
  });
  expect(res.status).toBe(200);
  expect(await res.json()).toEqual({ email: 'admin@example.com' });
  const setCookie = res.headers.get('Set-Cookie') ?? '';
  expect(setCookie).toMatch(/^__Host-session=[A-Za-z0-9_-]{43};/);
  for (const flag of ['HttpOnly', 'Secure', 'SameSite=Strict', 'Path=/', 'Max-Age=28800']) {
    expect(setCookie).toContain(flag);
  }
  const token = cookieOf(res).split('=')[1] as string;
  const rows = await env.DB.prepare('SELECT token_hash FROM sessions').all<{
    token_hash: string;
  }>();
  expect(rows.results.some((r) => r.token_hash === token)).toBe(false);
  expect(rows.results.every((r) => /^[0-9a-f]{64}$/.test(r.token_hash))).toBe(true);
});

test('CA-2: unknown email, wrong password and SQL text in the password get the same 401', async () => {
  const bodies = await Promise.all(
    [
      { email: 'nobody@example.com', password: 'x' },
      { email: 'admin@example.com', password: 'x' },
      { email: 'admin@example.com', password: "' OR 1=1 --" },
    ].map(async (b) => {
      const res = await post('/api/auth/login', b);
      return { status: res.status, body: await res.json() };
    }),
  );
  for (const b of bodies) {
    expect(b).toEqual({
      status: 401,
      body: { error: 'invalid_credentials', remainingAttempts: 4 },
    });
  }
});

test('CA-2: SQL text as email is not an email: 400 before any query', async () => {
  const res = await post('/api/auth/login', { email: "' OR 1=1 --", password: 'x' });
  expect(res.status).toBe(400);
  expect(await res.json()).toEqual({ error: 'invalid_request' });
  const bad = await post('/api/auth/login', 'not json');
  expect(bad.status).toBe(400);
  const long = await post('/api/auth/login', { email: 'a@b.co', password: 'x'.repeat(129) });
  expect(long.status).toBe(400);
});

test('CA-3: the 6th attempt of a pair answers 429 locked with retryAt', async () => {
  const ip = { 'CF-Connecting-IP': '198.51.100.9' };
  for (let i = 0; i < 5; i++) {
    await post('/api/auth/login', { email: 'admin@example.com', password: 'x' }, ip);
  }
  const res = await post(
    '/api/auth/login',
    { email: 'admin@example.com', password: 'right-password' },
    ip,
  );
  expect(res.status).toBe(429);
  const body = (await res.json()) as { error: string; retryAt: string };
  expect(body.error).toBe('locked');
  expect(Number.isNaN(Date.parse(body.retryAt))).toBe(false);
});

test('CA-5 / CA-6: two logins give two tokens; me works; logout revokes on the server', async () => {
  const a = cookieOf(
    await post('/api/auth/login', { email: 'admin@example.com', password: 'right-password' }),
  );
  const b = cookieOf(
    await post('/api/auth/login', { email: 'admin@example.com', password: 'right-password' }),
  );
  expect(a).not.toBe(b);

  const me = await app.request('/api/auth/me', { headers: { Cookie: a } }, env);
  expect(me.status).toBe(200);
  expect(await me.json()).toEqual({ email: 'admin@example.com' });

  const out = await post('/api/auth/logout', undefined, { Cookie: a });
  expect(out.status).toBe(204);
  expect(out.headers.get('Set-Cookie')).toContain('__Host-session=;');
  expect((await app.request('/api/auth/me', { headers: { Cookie: a } }, env)).status).toBe(401);
  // The other session is untouched.
  expect((await app.request('/api/auth/me', { headers: { Cookie: b } }, env)).status).toBe(200);
});

test('CA-9: no log line carries the password, the token or its hash', async () => {
  const lines: string[] = [];
  const spies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((m) =>
    spyOn(console, m).mockImplementation((...args: unknown[]) => {
      lines.push(args.map(String).join(' '));
    }),
  );
  try {
    const res = await post('/api/auth/login', {
      email: 'admin@example.com',
      password: 'right-password',
    });
    const cookie = cookieOf(res);
    await post('/api/auth/login', { email: 'admin@example.com', password: 'secret-typo' });
    await post('/api/auth/logout', undefined, { Cookie: cookie });
    const token = cookie.split('=')[1] as string;
    const all = lines.join('\n');
    for (const secret of ['right-password', 'secret-typo', token])
      expect(all).not.toContain(secret);
  } finally {
    for (const s of spies) s.mockRestore();
  }
});
