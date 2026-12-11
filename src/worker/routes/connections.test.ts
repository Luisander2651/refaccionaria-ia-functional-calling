import { afterAll, afterEach, beforeAll, expect, setSystemTime, test } from 'bun:test';
import { McpConnections } from '../../../shared/oauth';
import { createApp } from '../app';
import type { Env } from '../env';
import { mcpHandler } from '../mcp/handler';
import { createOAuthProvider, OAUTH_PATHS } from '../oauth/provider';
import { createLocalEnv } from '../testing/localEnv';
import { authorizeAs, connectClient, TEST_ORIGIN, testCtx } from '../testing/oauth';
import { adminSession } from '../testing/session';

// Spec 025 T2: GET and DELETE /api/oauth/connections (CA-1, CA-2, CA-3, CA-5; decision 045),
// through the real provider, the real Hono app and the real MCP handler.

let env: Env;
let dispose: () => Promise<void>;
let a: { cookie: string; adminId: string };
let b: { cookie: string; adminId: string };

beforeAll(async () => {
  ({ env, dispose } = await createLocalEnv());
  a = await adminSession(env, 'conn-a@example.com');
  b = await adminSession(env, 'conn-b@example.com');
}, 30_000);
afterAll(() => dispose());
afterEach(() => setSystemTime());

/** The real app and MCP handler; `/oauth/authorize` grants to whoever `grantTo` names. */
let grantTo = '';
const provider = createOAuthProvider(TEST_ORIGIN, {
  mcp: mcpHandler,
  app: {
    fetch(request, e, ctx) {
      if (new URL(request.url).pathname === OAUTH_PATHS.authorize) {
        return authorizeAs(() => grantTo).fetch(request, e, ctx);
      }
      return createApp().fetch(request, e, ctx);
    },
  },
});

async function connectAs(adminId: string) {
  grantTo = adminId;
  return connectClient(provider, env);
}

let ip = 0;
function api(
  path: string,
  init: { method?: string; cookie?: string | null; origin?: string } = {},
): Promise<Response> {
  const headers: Record<string, string> = { 'CF-Connecting-IP': `203.0.113.${++ip % 250}` };
  if (init.method && init.method !== 'GET') headers.Origin = init.origin ?? TEST_ORIGIN;
  if (init.cookie) headers.Cookie = init.cookie;
  return provider.fetch(
    new Request(`${TEST_ORIGIN}${path}`, { method: init.method ?? 'GET', headers }),
    env,
    testCtx,
  );
}

async function list(cookie: string) {
  const res = await api('/api/oauth/connections', { cookie });
  expect(res.status).toBe(200);
  expect(res.headers.get('Cache-Control')).toBe('no-store');
  const text = await res.text();
  return { text, body: McpConnections.parse(JSON.parse(text)) };
}

let rpcId = 0;
async function mcpStatus(token: string): Promise<number> {
  const res = await provider.fetch(
    new Request(`${TEST_ORIGIN}/mcp`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
        'MCP-Protocol-Version': '2025-06-18',
        Host: 'localhost',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: ++rpcId,
        method: 'initialize',
        params: {
          protocolVersion: '2025-06-18',
          capabilities: {},
          clientInfo: { name: 'test-client', version: '1.0.0' },
        },
      }),
    }),
    env,
    testCtx,
  );
  return res.status;
}

function refresh(clientId: string, refreshToken: string): Promise<Response> {
  return provider.fetch(
    new Request(`${TEST_ORIGIN}${OAUTH_PATHS.token}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'CF-Connecting-IP': `203.0.113.${++ip % 250}`,
      },
      body: new URLSearchParams({
        grant_type: 'refresh_token',
        refresh_token: refreshToken,
        client_id: clientId,
      }),
    }),
    env,
    testCtx,
  );
}

async function kvKeys(prefix: string): Promise<string[]> {
  const kv = env.OAUTH_KV;
  if (!kv) throw new Error('OAUTH_KV missing');
  return (await kv.list({ prefix })).keys.map((k) => k.name);
}

test("CA-1: the list has only the session admin's connections, newest first, as text", async () => {
  const before = (await list(a.cookie)).body.connections.map((c) => c.id);
  setSystemTime(new Date('2026-12-10T10:00:00.000Z'));
  const older = await connectAs(a.adminId);
  setSystemTime(new Date('2026-12-11T10:00:00.000Z'));
  const newer = await connectAs(a.adminId);
  setSystemTime();
  const other = await connectAs(b.adminId);

  const { text, body } = await list(a.cookie);
  const mine = body.connections.filter((c) => !before.includes(c.id));
  expect(mine).toHaveLength(2);
  expect(mine.map((c) => c.connectedAt)).toEqual([
    '2026-12-11T10:00:00.000Z',
    '2026-12-10T10:00:00.000Z',
  ]);
  for (const c of mine) {
    expect(Object.keys(c).sort()).toEqual(['clientName', 'connectedAt', 'id', 'redirectHost']);
    expect(c.clientName).toBe('Claude');
    expect(c.redirectHost).toBe('claude.ai');
  }
  // Nothing of the tokens, the props or the other admin.
  for (const secret of [older.access_token, newer.refresh_token, other.access_token]) {
    expect(text).not.toContain(secret);
  }
  expect(text).not.toContain(a.adminId);
  expect(text).not.toContain(b.adminId);
  const bIds = (await list(b.cookie)).body.connections.map((c) => c.id);
  expect(mine.some((c) => bIds.includes(c.id))).toBe(false);
});

test('CA-2: both routes need a session; DELETE needs the same Origin and a well-formed id', async () => {
  expect((await api('/api/oauth/connections', { cookie: null })).status).toBe(401);
  expect(
    (await api('/api/oauth/connections/AAAAAAAAAAAAAAAA', { method: 'DELETE', cookie: null }))
      .status,
  ).toBe(401);

  const conn = await connectAs(a.adminId);
  const [id] = (await list(a.cookie)).body.connections.map((c) => c.id);
  const foreign = await api(`/api/oauth/connections/${id}`, {
    method: 'DELETE',
    cookie: a.cookie,
    origin: 'https://attacker.example',
  });
  expect(foreign.status).toBe(403);
  expect(await mcpStatus(conn.access_token)).toBe(200);

  for (const bad of ['short', 'AAAAAAAAAAAAAAA%3A', 'AAAAAAAAAAAAAAAAA']) {
    const res = await api(`/api/oauth/connections/${bad}`, { method: 'DELETE', cookie: a.cookie });
    expect(res.status).toBe(400);
  }
});

test('CA-3: disconnecting cuts /mcp and the refresh token at once and empties KV; idempotent; scoped to the admin', async () => {
  const d = await adminSession(env, 'conn-d@example.com');
  const conn = await connectAs(d.adminId);
  const theirs = await connectAs(b.adminId);
  expect(await mcpStatus(conn.access_token)).toBe(200);

  const [grantId] = (await list(d.cookie)).body.connections.map((c) => c.id);
  if (!grantId) throw new Error('no connection listed');
  const res = await api(`/api/oauth/connections/${grantId}`, {
    method: 'DELETE',
    cookie: d.cookie,
  });
  expect(res.status).toBe(204);

  expect(await mcpStatus(conn.access_token)).toBe(401);
  const r = await refresh(conn.clientId, conn.refresh_token);
  expect(r.status).toBe(400);
  expect(((await r.json()) as { error: string }).error).toBe('invalid_grant');
  expect(await kvKeys(`grant:${d.adminId}:`)).toEqual([]);
  expect(await kvKeys(`token:${d.adminId}:`)).toEqual([]);
  expect((await list(d.cookie)).body.connections).toEqual([]);

  // Again, and with the other admin's grant ids: 204, and the other admin keeps working.
  const again = await api(`/api/oauth/connections/${grantId}`, {
    method: 'DELETE',
    cookie: d.cookie,
  });
  expect(again.status).toBe(204);
  const theirIds = (await list(b.cookie)).body.connections.map((c) => c.id);
  for (const id of theirIds) {
    const del = await api(`/api/oauth/connections/${id}`, { method: 'DELETE', cookie: d.cookie });
    expect(del.status).toBe(204);
  }
  expect(await mcpStatus(theirs.access_token)).toBe(200);
  expect((await list(b.cookie)).body.connections.map((c) => c.id)).toEqual(theirIds);
});

test('CA-5: listing revokes the connections made before the last password reset', async () => {
  const c = await adminSession(env, 'conn-c@example.com');
  const old = await connectAs(c.adminId);
  const resetAt = new Date(Date.now() + 2_000);
  await env.DB.prepare('UPDATE admins SET password_changed_at = ? WHERE id = ?')
    .bind(resetAt.toISOString(), c.adminId)
    .run();
  setSystemTime(new Date(resetAt.getTime() + 2_000));
  const fresh = await connectAs(c.adminId);
  expect(await kvKeys(`grant:${c.adminId}:`)).toHaveLength(2);

  const { body } = await list(c.cookie);
  expect(body.connections).toHaveLength(1);
  expect(Date.parse(body.connections[0]?.connectedAt ?? '')).toBeGreaterThan(resetAt.getTime());
  expect(await kvKeys(`grant:${c.adminId}:`)).toHaveLength(1);
  expect(await kvKeys(`token:${c.adminId}:`)).toHaveLength(1);
  expect(await mcpStatus(old.access_token)).toBe(401);
  expect(await mcpStatus(fresh.access_token)).toBe(200);
});
