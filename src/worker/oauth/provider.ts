import { OAuthProvider } from '@cloudflare/workers-oauth-provider';
import type { Env } from '../env';

/**
 * OAuth authorization server for Claude Desktop (spec 017, decisions 020 and 042), built on
 * `@cloudflare/workers-oauth-provider`. The library serves discovery, dynamic client
 * registration and the token endpoint, stores grants and hashed tokens in KV `OAUTH_KV`, and
 * checks the bearer token before any `/mcp` request reaches its handler (A-7).
 * Our part is the authorize page (`/oauth/authorize`, React) and `/api/oauth/*` (spec 017 T2).
 */

/** Paths (spec 017, API table). The authorize page is ours; the other three are the library's. */
export const OAUTH_PATHS = {
  authorize: '/oauth/authorize',
  token: '/token',
  register: '/register',
  mcp: '/mcp',
} as const;

/** Decision 042: access 1 h; refresh 30 days, rotated on every use, expiring after 30 days idle. */
export const ACCESS_TOKEN_TTL_SECONDS = 60 * 60;
export const REFRESH_TOKEN_TTL_SECONDS = 30 * 24 * 60 * 60;

export type { McpProps } from '../../../shared/oauth';

/** A handler with `fetch` (the library's own type for it is not exported). */
export type FetchHandler = ExportedHandler<Env> & Required<Pick<ExportedHandler<Env>, 'fetch'>>;

type Handlers = {
  /** The `/mcp` handler; runs only with a valid token (spec 017 T3). */
  mcp: FetchHandler;
  /** Everything else: the Hono app (`/api/*`, including `/api/oauth/*`). */
  app: ExportedHandler<Env>;
};

/**
 * Decision 044 (security review of spec 017): only Claude may register. Every redirect URI must be
 * `https` on `claude.ai` or `claude.com`, so a client registered by someone else can't send an
 * admin's approval to their own site, and the consent card's "Claude Desktop" is true.
 */
export const ALLOWED_REDIRECT_HOSTS = ['claude.ai', 'claude.com'] as const;

export function redirectUrisAllowed(metadata: Record<string, unknown>): boolean {
  const uris = metadata.redirect_uris;
  if (!Array.isArray(uris) || uris.length === 0) return false;
  return uris.every((uri) => {
    if (typeof uri !== 'string') return false;
    try {
      const url = new URL(uri);
      return (
        url.protocol === 'https:' &&
        url.port === '' &&
        (ALLOWED_REDIRECT_HOSTS as readonly string[]).includes(url.hostname)
      );
    } catch {
      return false;
    }
  });
}

/**
 * Logs an OAuth error with its stable code and internal reason only (CA-7, S-11): never the
 * description, the request, headers or `detail`, which could carry a token, code or client data.
 * Returns nothing, so the library's own answer (no token, no internals) is sent.
 */
export function logOAuthError(error: {
  code: string;
  status: number;
  internal: { category: string; reason: string };
}): void {
  console.warn('oauth_error', {
    code: error.code,
    status: error.status,
    category: error.internal.category,
    reason: error.internal.reason,
  });
}

/**
 * The provider for one origin. The resource (`<origin>/mcp`) is every token's audience, so it
 * follows the host the Worker is reached at: `https://<name>.workers.dev` in production and
 * `http://localhost:8787` in `wrangler dev` (the library accepts `http` only on loopback).
 */
export function createOAuthProvider(origin: string, handlers: Handlers): OAuthProvider<Env> {
  return new OAuthProvider<Env>({
    apiRoute: OAUTH_PATHS.mcp,
    apiHandler: handlers.mcp,
    defaultHandler: handlers.app,
    authorizeEndpoint: OAUTH_PATHS.authorize,
    tokenEndpoint: OAUTH_PATHS.token,
    clientRegistrationEndpoint: OAUTH_PATHS.register,
    accessTokenTTL: ACCESS_TOKEN_TTL_SECONDS,
    refreshTokenTTL: REFRESH_TOKEN_TTL_SECONDS,
    refreshTokenIdleTTL: REFRESH_TOKEN_TTL_SECONDS,
    resourceMetadata: {
      resource: `${origin}${OAUTH_PATHS.mcp}`,
      resource_name: 'Refacciones Tortilleras',
    },
    clientRegistrationCallback: ({ clientMetadata }) =>
      redirectUrisAllowed(clientMetadata)
        ? undefined
        : { code: 'invalid_redirect_uri', description: 'Redirect URI not allowed.' },
    onError: logOAuthError,
  });
}

/** One provider per origin, built on first use. Few hosts ever reach the Worker; capped anyway. */
const MAX_ORIGINS = 8;
const providers = new Map<string, OAuthProvider<Env>>();

export function providerFor(origin: string, handlers: Handlers): OAuthProvider<Env> {
  let provider = providers.get(origin);
  if (!provider) {
    if (providers.size >= MAX_ORIGINS) providers.clear();
    provider = createOAuthProvider(origin, handlers);
    providers.set(origin, provider);
  }
  return provider;
}
