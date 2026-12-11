import { afterAll, afterEach, beforeAll, expect, spyOn, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Env } from '../env';
import { createLocalEnv } from '../testing/localEnv';
import {
  ACCESS_TOKEN_TTL_SECONDS,
  createOAuthProvider,
  type FetchHandler,
  OAUTH_PATHS,
} from './provider';

// Spec 017 T1: the OAuth provider (CA-1, CA-3, CA-4, CA-7) against a local KV and D1.
// The authorize step stands in for spec 017 T2 (`/api/oauth/approve`): it completes the request
// for a fixed admin, the way the real route does for the session's admin.

const ORIGIN = 'http://localhost';
const REDIRECT_URI = 'https://claude.ai/api/mcp/auth_callback';
const ADMIN_ID = 'admin-test-1';

let env: Env;
let dispose: () => Promise<void>;

beforeAll(async () => {
  ({ env, dispose } = await createLocalEnv());
});
afterAll(async () => {
  await dispose();
});

/** Stand-in for the authorize page plus `/api/oauth/approve`; anything else is a 404. */
const app: FetchHandler = {
  async fetch(request, env) {
    const helpers = (env as Env).OAUTH_PROVIDER;
    if (!helpers || new URL(request.url).pathname !== OAUTH_PATHS.authorize) {
      return new Response('not found', { status: 404 });
    }
    try {
      const authRequest = await helpers.parseAuthRequest(request);
      const { redirectTo } = await helpers.completeAuthorization({
        request: authRequest,
        userId: ADMIN_ID,
        metadata: {},
        scope: authRequest.scope,
        props: { adminId: ADMIN_ID },
      });
      return Response.redirect(redirectTo, 302);
    } catch {
      return new Response('invalid request', { status: 400 });
    }
  },
};

/** Stand-in for the MCP handler: echoes the props the token carries. */
const mcp: FetchHandler = {
  async fetch(_request, _env, ctx) {
    return Response.json({ props: (ctx as ExecutionContext & { props: unknown }).props });
  },
};

const provider = createOAuthProvider(ORIGIN, { mcp, app });

const ctx = {
  waitUntil() {},
  passThroughOnException() {},
  props: {},
} as unknown as ExecutionContext;

function call(path: string, init?: RequestInit): Promise<Response> {
  return provider.fetch(new Request(`${ORIGIN}${path}`, init), env, ctx);
}

function form(body: Record<string, string>): RequestInit {
  return {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(body).toString(),
  };
}

function base64url(bytes: ArrayBuffer | Uint8Array): string {
  return Buffer.from(bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes)).toString(
    'base64url',
  );
}

async function pkce(): Promise<{ verifier: string; challenge: string }> {
  const verifier = base64url(crypto.getRandomValues(new Uint8Array(32)));
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  return { verifier, challenge: base64url(digest) };
}

async function register(): Promise<string> {
  const res = await call(OAUTH_PATHS.register, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      client_name: 'Claude',
      redirect_uris: [REDIRECT_URI],
      token_endpoint_auth_method: 'none',
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
    }),
  });
  expect(res.status).toBe(201);
  const body = (await res.json()) as { client_id: string };
  return body.client_id;
}

async function authorize(
  clientId: string,
  challenge: string,
  redirectUri = REDIRECT_URI,
): Promise<Response> {
  const query = new URLSearchParams({
    response_type: 'code',
    client_id: clientId,
    redirect_uri: redirectUri,
    code_challenge: challenge,
    code_challenge_method: 'S256',
    state: 'state-123',
    resource: `${ORIGIN}${OAUTH_PATHS.mcp}`,
  });
  return call(`${OAUTH_PATHS.authorize}?${query}`);
}

type Tokens = { access_token: string; refresh_token: string; expires_in: number };

/** Register, authorize and exchange the code: the whole CA-3 flow. */
async function connect(): Promise<{ clientId: string; code: string; verifier: string } & Tokens> {
  const clientId = await register();
  const { verifier, challenge } = await pkce();
  const res = await authorize(clientId, challenge);
  expect(res.status).toBe(302);
  const location = new URL(res.headers.get('Location') ?? '');
  expect(`${location.origin}${location.pathname}`).toBe(REDIRECT_URI);
  expect(location.searchParams.get('state')).toBe('state-123');
  const code = location.searchParams.get('code') ?? '';
  expect(code).not.toBe('');
  const tokenRes = await call(
    OAUTH_PATHS.token,
    form({
      grant_type: 'authorization_code',
      code,
      redirect_uri: REDIRECT_URI,
      client_id: clientId,
      code_verifier: verifier,
    }),
  );
  expect(tokenRes.status).toBe(200);
  return { clientId, code, verifier, ...((await tokenRes.json()) as Tokens) };
}

function refresh(clientId: string, refreshToken: string): Promise<Response> {
  return call(
    OAUTH_PATHS.token,
    form({ grant_type: 'refresh_token', refresh_token: refreshToken, client_id: clientId }),
  );
}

function mcpWith(token: string): Promise<Response> {
  return call(OAUTH_PATHS.mcp, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: '{}',
  });
}

// CA-1

test('CA-1: the authorization server metadata names our authorize, token and register endpoints', async () => {
  const res = await call('/.well-known/oauth-authorization-server');
  expect(res.status).toBe(200);
  const meta = (await res.json()) as Record<string, unknown>;
  expect(meta.issuer).toBe(ORIGIN);
  expect(meta.authorization_endpoint).toBe(`${ORIGIN}/oauth/authorize`);
  expect(meta.token_endpoint).toBe(`${ORIGIN}/token`);
  expect(meta.registration_endpoint).toBe(`${ORIGIN}/register`);
  expect(meta.code_challenge_methods_supported).toEqual(['S256']);
  expect(meta.response_types_supported).toEqual(['code']);
});

test('CA-1: the protected resource metadata describes /mcp and points to our server', async () => {
  const res = await call('/.well-known/oauth-protected-resource/mcp');
  expect(res.status).toBe(200);
  const meta = (await res.json()) as Record<string, unknown>;
  expect(meta.resource).toBe(`${ORIGIN}/mcp`);
  expect(meta.authorization_servers).toEqual([ORIGIN]);
});

test('CA-1: wrangler runs the Worker first on the OAuth and MCP paths, with the KV binding', () => {
  const raw = readFileSync(resolve(import.meta.dirname, '../../../wrangler.jsonc'), 'utf8');
  const config = JSON.parse(raw.replace(/^\s*\/\/.*$/gm, '')) as {
    assets: { run_worker_first: string[] };
    kv_namespaces: { binding: string; id?: string; remote?: boolean }[];
  };
  for (const path of ['/api/*', '/mcp', '/token', '/register', '/.well-known/*']) {
    expect(config.assets.run_worker_first).toContain(path);
  }
  // The authorize page is the React app: a static file, not a Worker route.
  expect(config.assets.run_worker_first).not.toContain('/oauth/*');
  expect(config.kv_namespaces.map((k) => k.binding)).toEqual(['OAUTH_KV']);
  // The production namespace (deploy.md step 8); never a remote binding for dev and tests.
  expect(config.kv_namespaces[0]?.id).toMatch(/^[0-9a-f]{32}$/);
  expect(config.kv_namespaces[0]?.remote).toBeUndefined();
});

// CA-3

test('CA-3: register, authorize with PKCE and exchange the code: 1 h access, refresh, bound to the admin', async () => {
  const tokens = await connect();
  expect(tokens.expires_in).toBe(ACCESS_TOKEN_TTL_SECONDS);
  expect(tokens.refresh_token).toBeTruthy();
  const res = await mcpWith(tokens.access_token);
  expect(res.status).toBe(200);
  expect(await res.json()).toEqual({ props: { adminId: ADMIN_ID } });
});

test('CA-3 / R-3: a token request without the PKCE verifier is refused', async () => {
  const clientId = await register();
  const { challenge } = await pkce();
  const res = await authorize(clientId, challenge);
  const code = new URL(res.headers.get('Location') ?? '').searchParams.get('code') ?? '';
  const tokenRes = await call(
    OAUTH_PATHS.token,
    form({
      grant_type: 'authorization_code',
      code,
      redirect_uri: REDIRECT_URI,
      client_id: clientId,
    }),
  );
  expect(tokenRes.status).toBe(400);
});

test('CA-3 / R-3: a wrong PKCE verifier is refused', async () => {
  const clientId = await register();
  const { challenge } = await pkce();
  const other = await pkce();
  const res = await authorize(clientId, challenge);
  const code = new URL(res.headers.get('Location') ?? '').searchParams.get('code') ?? '';
  const tokenRes = await call(
    OAUTH_PATHS.token,
    form({
      grant_type: 'authorization_code',
      code,
      redirect_uri: REDIRECT_URI,
      client_id: clientId,
      code_verifier: other.verifier,
    }),
  );
  expect(tokenRes.status).toBe(400);
});

// CA-4

test('CA-4: a code is single use', async () => {
  const { clientId, code, verifier } = await connect();
  const again = await call(
    OAUTH_PATHS.token,
    form({
      grant_type: 'authorization_code',
      code,
      redirect_uri: REDIRECT_URI,
      client_id: clientId,
      code_verifier: verifier,
    }),
  );
  expect(again.status).toBe(400);
  expect(((await again.json()) as { error: string }).error).toBe('invalid_grant');
});

test('CA-4: a refresh issues a new pair; once the new one is used, the old refresh token no longer works', async () => {
  const first = await connect();
  const r1 = await refresh(first.clientId, first.refresh_token);
  expect(r1.status).toBe(200);
  const second = (await r1.json()) as Tokens;
  expect(second.access_token).not.toBe(first.access_token);
  expect(second.refresh_token).not.toBe(first.refresh_token);
  expect((await mcpWith(second.access_token)).status).toBe(200);

  // The library keeps the previous refresh token valid until its replacement is first used
  // (a client that lost the answer can retry). Using the new one retires the old one.
  const r2 = await refresh(first.clientId, second.refresh_token);
  expect(r2.status).toBe(200);
  const stale = await refresh(first.clientId, first.refresh_token);
  expect(stale.status).toBe(400);
  expect(((await stale.json()) as { error: string }).error).toBe('invalid_grant');
});

test('CA-4 / R-3: a redirect URI the client did not register is refused, with no redirect', async () => {
  const clientId = await register();
  const { challenge } = await pkce();
  const res = await authorize(clientId, challenge, 'https://attacker.example/callback');
  expect(res.status).toBe(400);
  expect(res.headers.get('Location')).toBeNull();
});

test('CA-4: an unknown client is refused at authorize', async () => {
  const { challenge } = await pkce();
  const res = await authorize('no-such-client', challenge);
  expect(res.status).toBe(400);
});

// CA-7

const spies = [
  spyOn(console, 'log'),
  spyOn(console, 'warn'),
  spyOn(console, 'error'),
  spyOn(console, 'info'),
  spyOn(console, 'debug'),
];
afterEach(() => {
  for (const spy of spies) spy.mockClear();
});

function logged(): string {
  return spies.flatMap((spy) => spy.mock.calls.map((args) => JSON.stringify(args))).join('\n');
}

test('CA-7: OAuth and /mcp errors carry no token, code or secret in the answer or the logs', async () => {
  const tokens = await connect();
  const secrets = [tokens.access_token, tokens.refresh_token, tokens.code, tokens.verifier];

  const answers: string[] = [];
  // Reused code, stale refresh token, a tampered access token, a token at the wrong client.
  for (const res of [
    await call(
      OAUTH_PATHS.token,
      form({
        grant_type: 'authorization_code',
        code: tokens.code,
        redirect_uri: REDIRECT_URI,
        client_id: tokens.clientId,
        code_verifier: tokens.verifier,
      }),
    ),
    await refresh('other-client', tokens.refresh_token),
    await mcpWith(`${tokens.access_token}x`),
    await mcpWith(tokens.refresh_token),
  ]) {
    expect(res.status).toBeGreaterThanOrEqual(400);
    answers.push(await res.text(), JSON.stringify([...res.headers]));
  }

  const everything = `${answers.join('\n')}\n${logged()}`;
  for (const secret of secrets) expect(everything).not.toContain(secret);
});

test('CA-7: the error log line has only the code, status and internal reason', async () => {
  const tokens = await connect();
  await refresh('other-client', tokens.refresh_token);
  const lines = spies[1]?.mock.calls.filter((args) => args[0] === 'oauth_error') ?? [];
  expect(lines.length).toBeGreaterThan(0);
  for (const [, fields] of lines) {
    expect(Object.keys(fields as object).sort()).toEqual(['category', 'code', 'reason', 'status']);
  }
});
