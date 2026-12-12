import { afterAll, beforeAll, expect, test } from 'bun:test';
import { Hono } from 'hono';
import { createApp } from '../app';
import type { AppEnv, Env } from '../env';
import { adminRoutes } from '../routes/auth';
import { insertTestAdmin } from '../testing/admins';
import { createLocalEnv } from '../testing/localEnv';
import { requireAdmin } from './requireAdmin';

let env: Env;
let dispose: () => Promise<void>;

beforeAll(async () => {
  ({ env, dispose } = await createLocalEnv());
  const id = await insertTestAdmin(env, 'admin@example.com', 'pw');
  const iso = (d: Date) => d.toISOString();
  const past = new Date(Date.now() - 9 * 3600_000);
  // An expired session and a revoked one, with known token hashes.
  await env.DB.prepare(
    `INSERT INTO sessions (token_hash, admin_id, created_at, last_seen_at, expires_at, revoked_at) VALUES
     (?, ?, ?, ?, ?, NULL), (?, ?, ?, ?, ?, ?)`,
  )
    .bind(
      await sha('expired-token'),
      id,
      iso(past),
      iso(past),
      iso(new Date(past.getTime() + 8 * 3600_000)),
      await sha('revoked-token'),
      id,
      iso(new Date()),
      iso(new Date()),
      iso(new Date(Date.now() + 3600_000)),
      iso(new Date()),
    )
    .run();
});
afterAll(() => dispose());

async function sha(s: string) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, '0')).join('');
}

const cookies = [
  undefined,
  '__Host-session=unknown-token',
  '__Host-session=expired-token',
  '__Host-session=revoked-token',
  'session=unknown-token',
];

test('CA-7: every protected route of the app answers 401 without a valid session', async () => {
  const app = createApp();
  const protectedPaths = [
    ...new Set(
      app.routes
        .filter(
          (r) =>
            r.path.startsWith('/api/admin') ||
            r.path.startsWith('/api/oauth/') ||
            /^\/api\/auth\/(me|logout)$/.test(r.path),
        )
        .map((r) => `${r.method} ${r.path.replace('*', 'anything')}`),
    ),
  ];
  expect(protectedPaths).toContain('POST /api/auth/logout');
  expect(protectedPaths).toContain('GET /api/auth/me');
  expect(protectedPaths.some((p) => p.includes('/api/admin'))).toBe(true);
  // Spec 025 review: the OAuth consent and "Conexiones MCP" routes are panel routes too.
  expect(protectedPaths).toContain('GET /api/oauth/connections');
  expect(protectedPaths).toContain('DELETE /api/oauth/connections/:id');
  // Spec 014 CA-9: the proposal review routes.
  expect(protectedPaths).toContain('GET /api/admin/proposals');
  expect(protectedPaths).toContain('POST /api/admin/proposals/:id/approve');
  expect(protectedPaths).toContain('POST /api/admin/proposal-batches/:id/approve');
  expect(protectedPaths).toContain('POST /api/admin/proposal-batches/:id/reject');

  let ip = 0;
  for (const entry of protectedPaths) {
    const [method, path] = entry.split(' ') as [string, string];
    for (const cookie of cookies) {
      // One address per request: the routes outgrew the 120/min limit of one IP (spec 014).
      const headers: Record<string, string> = {
        Origin: 'http://localhost',
        'CF-Connecting-IP': `203.0.113.${++ip % 250}`,
      };
      if (cookie) headers.Cookie = cookie;
      const m = method === 'ALL' ? 'GET' : method;
      const res = await app.request(path, { method: m, headers }, env);
      expect({ entry, cookie, status: res.status }).toEqual({ entry, cookie, status: 401 });
    }
  }
});

test('CA-7: encoded and doubled-slash paths never reach a protected handler without a session', async () => {
  // A probe route behind the same adminRoutes, to prove that a matched path needs a session.
  const probe = new Hono<AppEnv>().use('*', requireAdmin).get('/x', (c) => c.text('reached'));
  const app = createApp();
  app.route('/api/admin-probe', probe);
  void adminRoutes;
  for (const path of [
    '/api/admin/x',
    '/api/%61dmin/x',
    '/api//admin/x',
    '/api/admin/%2e%2e/x',
    '/api/admin-probe/x',
    '/api/admin-probe/%78',
    '/api/auth/%6de',
  ]) {
    const res = await app.request(path, { headers: { Origin: 'http://localhost' } }, env);
    expect({ path, status: res.status }).not.toEqual({ path, status: 200 });
    expect([401, 404]).toContain(res.status);
    expect(await res.text()).not.toBe('reached');
  }
});

test('CA-7: a public route other than GET is not served', async () => {
  const app = createApp();
  const res = await app.request(
    '/api/health',
    { method: 'POST', headers: { Origin: 'http://localhost' } },
    env,
  );
  expect([404, 405]).toContain(res.status);
});
