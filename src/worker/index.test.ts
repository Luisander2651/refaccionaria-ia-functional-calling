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
