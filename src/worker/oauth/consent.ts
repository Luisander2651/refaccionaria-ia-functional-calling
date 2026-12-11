import {
  AuthorizationError,
  CimdFetchError,
  type OAuthHelpers,
} from '@cloudflare/workers-oauth-provider';
import type { ConsentInfo } from '../../../shared/oauth';
import { type McpProps, OAUTH_PATHS } from './provider';

/**
 * Consent step of the OAuth flow (spec 017 T2, decisions 042 and 043), on the library's consent
 * helpers: a single-use handle bound to the browser by a `__Host-` cookie, valid 10 minutes.
 * The routes in `routes/oauth.ts` call these with the session's admin; the admin id bound to a
 * grant never comes from the request (R-2).
 */

export type ConsentOutcome<T> =
  | { kind: 'ok'; value: T; cookies: string[] }
  /** The request or the handle is not valid (expired, used, other browser, unknown client). */
  | { kind: 'invalid' };

/** Expected failures of the helpers; anything else (a KV outage, a bug) surfaces as a 500. */
function isExpected(error: unknown): boolean {
  return error instanceof AuthorizationError || error instanceof CimdFetchError;
}

function cookiesOf(headers: Headers): string[] {
  return headers.getSetCookie();
}

/**
 * Validates the authorization request Claude opened `/oauth/authorize` with (client, registered
 * redirect URI, PKCE, resource) and starts a consent for it. `query` is that page's query string.
 */
export async function beginConsent(
  helpers: OAuthHelpers,
  origin: string,
  query: string,
): Promise<ConsentOutcome<ConsentInfo>> {
  try {
    // The library accepts the request only at the advertised authorize endpoint.
    const authRequest = await helpers.parseAuthRequest(
      new Request(`${origin}${OAUTH_PATHS.authorize}?${query}`),
    );
    // Described first: a failed lookup leaves nothing in KV.
    const details = await helpers.describeConsent(authRequest);
    const consent = await helpers.beginConsent(authRequest);
    return {
      kind: 'ok',
      value: {
        handle: consent.handle,
        clientName: details.clientName,
        redirectHost: details.redirectHost,
        redirectIsLoopback: details.redirectIsLoopback,
        scopes: details.scope,
      },
      cookies: cookiesOf(consent.headers),
    };
  } catch (error) {
    if (isExpected(error)) return { kind: 'invalid' };
    throw error;
  }
}

/**
 * "Permitir": spends the handle (the browser's cookie must match) and creates the grant for
 * `adminId`, the session's admin. Answers where to send the browser: Claude's callback with
 * the code.
 */
export async function approveConsent(
  helpers: OAuthHelpers,
  request: Request,
  handle: string,
  adminId: string,
  now: Date = new Date(),
): Promise<ConsentOutcome<string>> {
  try {
    const approved = await helpers.approveConsent(request, handle);
    const props: McpProps = { adminId, connectedAt: now.toISOString() };
    const { redirectTo } = await helpers.completeAuthorization({
      request: approved.request, // from storage, not from the page
      userId: adminId,
      metadata: {},
      scope: approved.request.scope,
      props,
    });
    return { kind: 'ok', value: redirectTo, cookies: cookiesOf(approved.headers) };
  } catch (error) {
    if (isExpected(error)) return { kind: 'invalid' };
    throw error;
  }
}

/** "Cancelar": spends the handle; Claude's callback receives `access_denied`. No grant. */
export async function denyConsent(
  helpers: OAuthHelpers,
  request: Request,
  handle: string,
): Promise<ConsentOutcome<string>> {
  try {
    const denied = await helpers.denyConsent(request, handle);
    return { kind: 'ok', value: denied.redirectTo, cookies: cookiesOf(denied.headers) };
  } catch (error) {
    if (isExpected(error)) return { kind: 'invalid' };
    throw error;
  }
}
