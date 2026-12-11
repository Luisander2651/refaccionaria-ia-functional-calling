import { afterAll, beforeAll, expect, test } from 'bun:test';
import { ConsentInfo, ConsentRedirect } from '../../../shared/oauth';
import { createApp } from '../app';
import type { Env } from '../env';
import { createOAuthProvider, type FetchHandler, OAUTH_PATHS } from '../oauth/provider';
import { createLocalEnv } from '../testing/localEnv';
import { adminSession } from '../testing/session';

// Spec 017 T2: /api/oauth/* (CA-5, CA-6; decision 043), through the real provider and Hono app.

const ORIGIN = 'http://localhost';
const CLAUDE_CALLBACK = 'https://claude.ai/api/mcp/auth_callback';

let env: Env;
let dispose: () => Promise<void>;
let session: { cookie: string; adminId: string };

beforeAll(async () => {
  ({ env, dispose } = await createLocalEnv());
  session = await adminSession(env, 'oauth-admin@example.com');
});
afterAll(() => dispose());

/** Stand-in for the MCP handler: echoes the props the token carries. */
const echo: FetchHandler = {
  async fetch(_request, _env, ctx) {
    return Response.json({ props: (ctx as ExecutionContext & { props: unknown }).props });
  },
};
const provider = createOAuthProvider(ORIGIN, { mcp: echo, app: createApp() });
const ctx = {
  waitUntil() {},
  passThroughOnException() {},
  props: {},
} as unknown as ExecutionContext;

let ip = 0;
function call(
  path: string,
  init: { method?: string; body?: unknown; cookie?: string | null; origin?: string } = {},
): Promise<Response> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'CF-Connecting-IP': `198.51.100.${++ip % 250}`,
  };
  if (init.method === 'POST') headers.Origin = init.origin ?? ORIGIN;
  const cookie = init.cookie === undefined ? session.cookie : init.cookie;
  if (cookie) headers.Cookie = cookie;
  return provider.fetch(
    new Request(`${ORIGIN}${path}`, {
      method: init.method ?? 'GET',
      headers,
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    }),
    env,
    ctx,
  );
}

async function register(redirectUri = CLAUDE_CALLBACK): Promise<string> {
  const res = await call(OAUTH_PATHS.register, {
    method: 'POST',
    cookie: null,
    body: {
      client_name: 'Claude',
      redirect_uris: [redirectUri],
      token_endpoint_auth_method: 'none',
    },
  });
  expect(res.status).toBe(201);
  return ((await res.json()) as { client_id: string }).client_id;
}

async function pkce(): Promise<{ verifier: string; challenge: string }> {
  const verifier = Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64url');
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  return { verifier, challenge: Buffer.from(new Uint8Array(digest)).toString('base64url') };
}

function authorizeQuery(clientId: string, challenge: string, redirectUri = CLAUDE_CALLBACK) {
  return new URLSearchParams({
    response_type: 'code',
    client_id: clientId,
    redirect_uri: redirectUri,
    code_challenge: challenge,
    code_challenge_method: 'S256',
    state: 'state-abc',
    resource: `${ORIGIN}/mcp`,
  }).toString();
}

/** `name=value` of each cookie the answer sets, for the next request of the same "browser". */
function cookiePairs(res: Response): string[] {
  return res.headers.getSetCookie().map((c) => c.split(';')[0] as string);
}

/** Opens the consent: the page's GET /api/oauth/request. Returns the info and browser cookie. */
async function openConsent(redirectUri = CLAUDE_CALLBACK) {
  const clientId = await register(redirectUri);
  const { verifier, challenge } = await pkce();
  const res = await call(`/api/oauth/request?${authorizeQuery(clientId, challenge, redirectUri)}`);
  expect(res.status).toBe(200);
  expect(res.headers.get('Cache-Control')).toBe('no-store');
  const info = ConsentInfo.parse(await res.json());
  const browser = [session.cookie, ...cookiePairs(res)].join('; ');
  return { clientId, verifier, info, browser };
}

function decide(kind: 'approve' | 'deny', body: unknown, cookie: string | null, origin?: string) {
  return call(`/api/oauth/${kind}`, { method: 'POST', body, cookie, origin });
}

// The consent card's facts

test('decision 043: the request answers the client name, the redirect host and the scopes as data', async () => {
  const { info } = await openConsent();
  expect(info.clientName).toBe('Claude');
  expect(info.redirectHost).toBe('claude.ai');
  expect(info.redirectIsLoopback).toBe(false);
  expect(info.handle).not.toBe('');
});

test('decision 044: a client whose redirect is not on claude.ai or claude.com cannot register', async () => {
  for (const uris of [
    ['http://localhost:33418/callback'],
    ['https://attacker.example/cb'],
    ['https://claude.ai.attacker.example/cb'],
    ['https://claude.ai:8443/cb'],
    ['http://claude.ai/api/mcp/auth_callback'],
    [CLAUDE_CALLBACK, 'https://attacker.example/cb'],
    [],
  ]) {
    const res = await call(OAUTH_PATHS.register, {
      method: 'POST',
      cookie: null,
      body: { client_name: 'Claude', redirect_uris: uris, token_endpoint_auth_method: 'none' },
    });
    expect({ uris, status: res.status }).toEqual({ uris, status: 400 });
  }
  const ok = await call(OAUTH_PATHS.register, {
    method: 'POST',
    cookie: null,
    body: {
      client_name: 'Claude',
      redirect_uris: ['https://claude.com/api/mcp/auth_callback'],
      token_endpoint_auth_method: 'none',
    },
  });
  expect(ok.status).toBe(201);
});

test('an invalid or unknown authorization request answers 400 invalid_request', async () => {
  const { challenge } = await pkce();
  for (const query of [
    authorizeQuery('no-such-client', challenge),
    'client_id=x',
    `${authorizeQuery(await register(), challenge, 'https://attacker.example/cb')}`,
  ]) {
    const res = await call(`/api/oauth/request?${query}`);
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'invalid_request' });
  }
  const tooLong = await call(`/api/oauth/request?${'a'.repeat(5000)}`);
  expect(tooLong.status).toBe(400);
});

// CA-5

test('CA-5: without a session, request, approve and deny answer 401', async () => {
  const { challenge } = await pkce();
  const query = authorizeQuery(await register(), challenge);
  expect((await call(`/api/oauth/request?${query}`, { cookie: null })).status).toBe(401);
  expect((await decide('approve', { handle: 'h' }, null)).status).toBe(401);
  expect((await decide('deny', { handle: 'h' }, null)).status).toBe(401);
});

test('CA-5: with a foreign Origin, approve and deny answer 403', async () => {
  const { info, browser } = await openConsent();
  for (const kind of ['approve', 'deny'] as const) {
    const res = await decide(kind, { handle: info.handle }, browser, 'https://evil.example');
    expect(res.status).toBe(403);
  }
});

test('CA-3 / CA-5: "Permitir" sends Claude a code whose token is bound to the session admin, whatever the body says', async () => {
  const { clientId, verifier, info, browser } = await openConsent();
  const res = await decide(
    'approve',
    { handle: info.handle, adminId: 'someone-else', userId: 'someone-else' },
    browser,
  );
  expect(res.status).toBe(200);
  const { redirectTo } = ConsentRedirect.parse(await res.json());
  const back = new URL(redirectTo);
  expect(`${back.origin}${back.pathname}`).toBe(CLAUDE_CALLBACK);
  expect(back.searchParams.get('state')).toBe('state-abc');
  const code = back.searchParams.get('code') ?? '';

  const tokenRes = await call(OAUTH_PATHS.token, { method: 'POST', cookie: null });
  expect(tokenRes.status).toBe(400); // sanity: an empty token request is refused
  const tokens = await provider.fetch(
    new Request(`${ORIGIN}${OAUTH_PATHS.token}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        code,
        redirect_uri: CLAUDE_CALLBACK,
        client_id: clientId,
        code_verifier: verifier,
      }).toString(),
    }),
    env,
    ctx,
  );
  expect(tokens.status).toBe(200);
  const { access_token } = (await tokens.json()) as { access_token: string };
  const mcp = await provider.fetch(
    new Request(`${ORIGIN}/mcp`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${access_token}` },
    }),
    env,
    ctx,
  );
  // Spec 025: the grant also records when it was approved (decision 045).
  const { props } = (await mcp.json()) as { props: { adminId: string; connectedAt: string } };
  expect(props).toEqual({ adminId: session.adminId, connectedAt: expect.any(String) });
  expect(Math.abs(Date.parse(props.connectedAt) - Date.now())).toBeLessThan(60_000);
});

test('a handle works once, only in the browser that opened it, and must be well formed', async () => {
  const { info, browser } = await openConsent();
  // Without the browser's consent cookie (another browser with the same admin session).
  expect((await decide('approve', { handle: info.handle }, session.cookie)).status).toBe(400);
  expect((await decide('approve', { handle: info.handle }, browser)).status).toBe(200);
  expect((await decide('approve', { handle: info.handle }, browser)).status).toBe(400);
  expect((await decide('approve', { handle: `${info.handle}x` }, browser)).status).toBe(400);
  expect((await decide('approve', { handle: '' }, browser)).status).toBe(400);
  expect((await decide('approve', 'not-an-object', browser)).status).toBe(400);
});

// CA-6

test('CA-6: "Cancelar" sends Claude access_denied and no grant is created', async () => {
  const { info, browser } = await openConsent();
  const res = await decide('deny', { handle: info.handle }, browser);
  expect(res.status).toBe(200);
  const back = new URL(ConsentRedirect.parse(await res.json()).redirectTo);
  expect(`${back.origin}${back.pathname}`).toBe(CLAUDE_CALLBACK);
  expect(back.searchParams.get('error')).toBe('access_denied');
  expect(back.searchParams.get('state')).toBe('state-abc');
  expect(back.searchParams.get('code')).toBeNull();
  // The handle is spent: it can't be approved afterwards.
  expect((await decide('approve', { handle: info.handle }, browser)).status).toBe(400);
});
