import { afterAll, beforeAll, expect, test } from 'bun:test';
import { securityHeaders } from '../../shared/securityHeaders';
import type { Env } from './env';
import worker from './index';
import { createLocalEnv } from './testing/localEnv';

// Spec 017 T1: the Worker entry is the OAuth provider; the Hono app still answers /api/*.

let env: Env;
let dispose: () => Promise<void>;

beforeAll(async () => {
  ({ env, dispose } = await createLocalEnv());
});
afterAll(async () => {
  await dispose();
});

const ctx = {
  waitUntil() {},
  passThroughOnException() {},
  props: {},
} as unknown as ExecutionContext;

function get(path: string): Promise<Response> {
  return worker.fetch(
    new Request(`http://localhost${path}`) as Parameters<typeof worker.fetch>[0],
    env,
    ctx,
  ) as Promise<Response>;
}

test('spec 017: /api/* still reaches the Hono app through the provider', async () => {
  const res = await get('/api/nope');
  expect(res.status).toBe(404);
  expect(await res.json()).toEqual({ error: 'not_found' });
});

test('spec 017 / S-05: answers built by the OAuth library carry the security headers', async () => {
  for (const path of ['/.well-known/oauth-authorization-server', '/mcp']) {
    const res = await get(path);
    for (const [name, value] of Object.entries(securityHeaders)) {
      expect({ path, name, value: res.headers.get(name) }).toEqual({ path, name, value });
    }
  }
});

test('spec 017 CA-2 (part): /mcp without a token is 401 pointing to the resource metadata', async () => {
  const res = await get('/mcp');
  expect(res.status).toBe(401);
  expect(res.headers.get('WWW-Authenticate')).toContain(
    'resource_metadata="http://localhost/.well-known/oauth-protected-resource/mcp"',
  );
});

// Decision 043 (CA-9): /register and /token, 10 per minute per IP on the login binding.

/** A KV that fails the test if anything touches it. */
const untouchableKv = new Proxy({} as KVNamespace, {
  get() {
    throw new Error('KV was touched');
  },
});

function recordingLimiter(success: boolean): { limiter: RateLimit; keys: string[] } {
  const keys: string[] = [];
  const limiter = {
    limit: async ({ key }: { key: string }) => {
      keys.push(key);
      return { success };
    },
  } as unknown as RateLimit;
  return { limiter, keys };
}

function post(path: string, testEnv: Env): Promise<Response> {
  return worker.fetch(
    new Request(`http://localhost${path}`, {
      method: 'POST',
      headers: { 'CF-Connecting-IP': '203.0.113.7', 'Content-Type': 'application/json' },
      body: '{}',
    }) as Parameters<typeof worker.fetch>[0],
    testEnv,
    ctx,
  ) as Promise<Response>;
}

test('decision 043 / CA-9: over the limit, /register and /token answer 429 before any KV access', async () => {
  const { limiter } = recordingLimiter(false);
  const testEnv = { ...env, OAUTH_KV: untouchableKv, RATE_LIMIT_LOGIN: limiter };
  for (const path of ['/register', '/token']) {
    const res = await post(path, testEnv);
    expect(res.status).toBe(429);
    expect(res.headers.get('Retry-After')).toBe('60');
    expect(await res.json()).toEqual({ error: 'rate_limited' });
    expect(res.headers.get('X-Frame-Options')).toBe('DENY');
  }
});

test('decision 043 / CA-9: counted per IP on a key apart from the login, only on those two paths', async () => {
  const { limiter, keys } = recordingLimiter(true);
  const testEnv = { ...env, RATE_LIMIT_LOGIN: limiter };
  await post('/register', testEnv);
  await post('/token', testEnv);
  expect(keys).toEqual(['oauth:203.0.113.7', 'oauth:203.0.113.7']);
  await get('/.well-known/oauth-authorization-server');
  expect(keys).toHaveLength(2);
});
