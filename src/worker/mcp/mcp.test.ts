import { afterAll, afterEach, beforeAll, expect, setSystemTime, test } from 'bun:test';
import { d1Db, upsertAdmin } from '../../../scripts/create-admin';
import type { Env } from '../env';
import { createOAuthProvider } from '../oauth/provider';
import { insertTestAdmin } from '../testing/admins';
import { createLocalEnv } from '../testing/localEnv';
import { authorizeAs, connectClient, TEST_ORIGIN, testCtx } from '../testing/oauth';
import { MCP_SERVER_NAME, mcpHandler, tokenKey } from './handler';

// Spec 017 T3: /mcp (CA-2, CA-3, CA-9) with the real MCP handler behind the real provider.

let env: Env;
let dispose: () => Promise<void>;
let adminId = '';

beforeAll(async () => {
  ({ env, dispose } = await createLocalEnv());
  adminId = await insertTestAdmin(env, 'mcp-admin@example.com', 'pw');
}, 30_000);
afterAll(() => dispose());
afterEach(() => setSystemTime());

const provider = createOAuthProvider(TEST_ORIGIN, {
  mcp: mcpHandler,
  app: authorizeAs(() => adminId),
});

const METADATA = 'resource_metadata="http://localhost/.well-known/oauth-protected-resource/mcp"';

let nextId = 0;
function rpc(method: string, token: string | null, testEnv: Env = env, params: object = {}) {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'application/json, text/event-stream',
    'MCP-Protocol-Version': '2025-06-18',
    // Workers always receive Host; a hand-built Request lacks it, and the MCP handler checks it.
    Host: 'localhost',
  };
  if (token) headers.Authorization = `Bearer ${token}`;
  return provider.fetch(
    new Request(`${TEST_ORIGIN}/mcp`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ jsonrpc: '2.0', id: ++nextId, method, params }),
    }),
    testEnv,
    testCtx,
  );
}

const INITIALIZE = {
  protocolVersion: '2025-06-18',
  capabilities: {},
  clientInfo: { name: 'test-client', version: '1.0.0' },
};

/** The JSON-RPC message of an answer, whether sent as JSON or as one SSE event. */
async function message(
  res: Response,
): Promise<{ result?: Record<string, unknown>; error?: unknown }> {
  const text = await res.text();
  if (!(res.headers.get('content-type') ?? '').includes('text/event-stream'))
    return JSON.parse(text);
  const data = text
    .split('\n')
    .filter((line) => line.startsWith('data:'))
    .map((line) => line.slice(5).trim())
    .join('');
  return JSON.parse(data);
}

// CA-2

test('CA-2: without a token, /mcp answers 401 naming the resource metadata', async () => {
  const res = await rpc('initialize', null, env, INITIALIZE);
  expect(res.status).toBe(401);
  expect(res.headers.get('WWW-Authenticate')).toContain(METADATA);
});

test('CA-2: an invalid token answers 401 naming the resource metadata', async () => {
  const { access_token } = await connectClient(provider, env);
  for (const token of [`${access_token}x`, 'not-a-token', `${adminId}:grant:secret`]) {
    const res = await rpc('initialize', token, env, INITIALIZE);
    expect(res.status).toBe(401);
    expect(res.headers.get('WWW-Authenticate')).toContain(METADATA);
  }
});

test('CA-2: an expired access token (over 1 h) answers 401', async () => {
  const { access_token } = await connectClient(provider, env);
  setSystemTime(new Date(Date.now() + 61 * 60 * 1000));
  const res = await rpc('initialize', access_token, env, INITIALIZE);
  expect(res.status).toBe(401);
  expect(res.headers.get('WWW-Authenticate')).toContain(METADATA);
});

test('CA-2 / R-1: a token whose admin was deleted answers 401 naming the resource metadata', async () => {
  const goneId = await insertTestAdmin(env, `gone-${crypto.randomUUID()}@example.com`, 'pw');
  const goneProvider = createOAuthProvider(TEST_ORIGIN, {
    mcp: mcpHandler,
    app: authorizeAs(() => goneId),
  });
  const { access_token } = await connectClient(goneProvider, env);
  await env.DB.prepare('DELETE FROM admins WHERE id = ?').bind(goneId).run();
  const res = await rpc('initialize', access_token, env, INITIALIZE);
  expect(res.status).toBe(401);
  expect(res.headers.get('WWW-Authenticate')).toContain(METADATA);
});

// CA-3 / CA-8

test('CA-3: with a valid token, initialize answers our server and tools/list has the six tools (specs 018, 019, 027)', async () => {
  const { access_token } = await connectClient(provider, env);

  const init = await rpc('initialize', access_token, env, INITIALIZE);
  expect(init.status).toBe(200);
  const initMsg = await message(init);
  expect(initMsg.error).toBeUndefined();
  expect(initMsg.result?.serverInfo).toMatchObject({ name: MCP_SERVER_NAME });
  expect(initMsg.result?.capabilities).toHaveProperty('tools');

  const list = await rpc('tools/list', access_token);
  expect(list.status).toBe(200);
  const listMsg = await message(list);
  expect(listMsg.error).toBeUndefined();
  expect(((listMsg.result?.tools ?? []) as { name: string }[]).map((t) => t.name).sort()).toEqual([
    'buscar_refaccion',
    'listar_propuestas',
    'obtener_detalle',
    'proponer_alta',
    'proponer_baja',
    'proponer_cambio_precio',
  ]);
});

// Spec 025 CA-4 (decision 045): a password reset ends the connections made before it.

/** A fresh admin and a provider that grants to it with the given `connectedAt`. */
async function adminWithProvider(connectedAt: () => string | undefined) {
  const email = `reset-${crypto.randomUUID()}@example.com`;
  const id = await insertTestAdmin(env, email, 'pw');
  const p = createOAuthProvider(TEST_ORIGIN, {
    mcp: mcpHandler,
    app: authorizeAs(() => id, connectedAt),
  });
  return { email, provider: p };
}

async function initializeStatus(p: typeof provider, token: string): Promise<number> {
  const res = await p.fetch(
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
        id: ++nextId,
        method: 'initialize',
        params: INITIALIZE,
      }),
    }),
    env,
    testCtx,
  );
  return res.status;
}

test('CA-4 (spec 025): a connection made before a password reset gets 401', async () => {
  const { email, provider: p } = await adminWithProvider(() => '2026-12-11T10:00:00.000Z');
  const { access_token } = await connectClient(p, env);
  expect(await initializeStatus(p, access_token)).toBe(200);

  await upsertAdmin(d1Db(env.DB), email, new Date('2026-12-11T11:00:00.000Z'), 1_000);
  expect(await initializeStatus(p, access_token)).toBe(401);
});

test('CA-4 (spec 025): a connection made after the reset works', async () => {
  const { email, provider: p } = await adminWithProvider(() => '2026-12-11T12:00:00.000Z');
  await upsertAdmin(d1Db(env.DB), email, new Date('2026-12-11T11:00:00.000Z'), 1_000);
  const { access_token } = await connectClient(p, env);
  expect(await initializeStatus(p, access_token)).toBe(200);
});

test('CA-4 (spec 025): a grant without connectedAt works until the first reset', async () => {
  const { email, provider: p } = await adminWithProvider(() => undefined);
  const { access_token } = await connectClient(p, env);
  expect(await initializeStatus(p, access_token)).toBe(200);

  await upsertAdmin(d1Db(env.DB), email, new Date(), 1_000);
  expect(await initializeStatus(p, access_token)).toBe(401);
});

// CA-9

function limiter(success: boolean): { limiter: RateLimit; keys: string[] } {
  const keys: string[] = [];
  return {
    keys,
    limiter: {
      limit: async ({ key }: { key: string }) => {
        keys.push(key);
        return { success };
      },
    } as unknown as RateLimit,
  };
}

test('CA-9: over 60 a minute, a token gets 429 with Retry-After, before any D1 read', async () => {
  const { access_token } = await connectClient(provider, env);
  const untouchableDb = new Proxy({} as D1Database, {
    get() {
      throw new Error('D1 was touched');
    },
  });
  const { limiter: refuse } = limiter(false);
  const res = await rpc('tools/list', access_token, {
    ...env,
    DB: untouchableDb,
    RATE_LIMIT_MCP: refuse,
  });
  expect(res.status).toBe(429);
  expect(res.headers.get('Retry-After')).toBe('60');
  expect(await res.json()).toEqual({ error: 'rate_limited' });
});

test('CA-9: counted per token (a hash of it), not per IP', async () => {
  const a = await connectClient(provider, env);
  const b = await connectClient(provider, env);
  const { limiter: allow, keys } = limiter(true);
  const testEnv = { ...env, RATE_LIMIT_MCP: allow };
  await rpc('tools/list', a.access_token, testEnv);
  await rpc('tools/list', a.access_token, testEnv);
  await rpc('tools/list', b.access_token, testEnv);
  expect(keys[0]).toBe(await tokenKey(a.access_token));
  expect(keys[1]).toBe(keys[0]);
  expect(keys[2]).not.toBe(keys[0]);
  for (const key of keys) {
    expect(key).toMatch(/^mcp:[0-9a-f]{32}$/);
    expect(key).not.toContain(a.access_token);
  }
});
