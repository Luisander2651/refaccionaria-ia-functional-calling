import type { OAuthProvider } from '@cloudflare/workers-oauth-provider';
import type { Env } from '../env';
import { type FetchHandler, OAUTH_PATHS } from '../oauth/provider';

/**
 * Test helpers for the OAuth flow (spec 017). `authorizeAs` stands in for the authorize page and
 * `/api/oauth/approve`: it completes any valid request for the admin it is given.
 */

export const TEST_ORIGIN = 'http://localhost';
export const TEST_REDIRECT_URI = 'https://claude.ai/api/mcp/auth_callback';

export const testCtx = {
  waitUntil() {},
  passThroughOnException() {},
  props: {},
} as unknown as ExecutionContext;

/**
 * An app whose `/oauth/authorize` grants to `adminId()`; anything else is a 404. The grant's
 * `connectedAt` (spec 025) is now by default; `connectedAt` returning `undefined` makes a grant
 * like the ones made before spec 025.
 */
export function authorizeAs(
  adminId: () => string,
  connectedAt: () => string | undefined = () => new Date().toISOString(),
): FetchHandler {
  return {
    async fetch(request, env) {
      const helpers = (env as Env).OAUTH_PROVIDER;
      if (!helpers || new URL(request.url).pathname !== OAUTH_PATHS.authorize) {
        return new Response('not found', { status: 404 });
      }
      try {
        const authRequest = await helpers.parseAuthRequest(request);
        const id = adminId();
        const { redirectTo } = await helpers.completeAuthorization({
          request: authRequest,
          userId: id,
          metadata: {},
          scope: authRequest.scope,
          props: { adminId: id, ...(connectedAt() ? { connectedAt: connectedAt() } : {}) },
        });
        return Response.redirect(redirectTo, 302);
      } catch {
        return new Response('invalid request', { status: 400 });
      }
    },
  };
}

/** Registers a client, authorizes it with PKCE and exchanges the code. Returns the tokens. */
export async function connectClient(
  provider: OAuthProvider<Env>,
  env: Env,
): Promise<{ access_token: string; refresh_token: string; clientId: string }> {
  const call = (path: string, init?: RequestInit) =>
    provider.fetch(new Request(`${TEST_ORIGIN}${path}`, init), env, testCtx);

  const reg = await call(OAUTH_PATHS.register, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      client_name: 'Claude',
      redirect_uris: [TEST_REDIRECT_URI],
      token_endpoint_auth_method: 'none',
    }),
  });
  const { client_id: clientId } = (await reg.json()) as { client_id: string };

  const verifier = Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64url');
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  const challenge = Buffer.from(new Uint8Array(digest)).toString('base64url');

  const query = new URLSearchParams({
    response_type: 'code',
    client_id: clientId,
    redirect_uri: TEST_REDIRECT_URI,
    code_challenge: challenge,
    code_challenge_method: 'S256',
    state: 's',
    resource: `${TEST_ORIGIN}${OAUTH_PATHS.mcp}`,
  });
  const auth = await call(`${OAUTH_PATHS.authorize}?${query}`);
  const code = new URL(auth.headers.get('Location') ?? '').searchParams.get('code') ?? '';

  const tokens = await call(OAUTH_PATHS.token, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      redirect_uri: TEST_REDIRECT_URI,
      client_id: clientId,
      code_verifier: verifier,
    }).toString(),
  });
  if (tokens.status !== 200) throw new Error(`token exchange failed: ${tokens.status}`);
  return {
    ...((await tokens.json()) as { access_token: string; refresh_token: string }),
    clientId,
  };
}
