import { ConsentInfo, ConsentRedirect } from '../../../shared/oauth';

export type ConsentRequestResult =
  | { kind: 'ok'; info: ConsentInfo }
  | { kind: 'no_session' }
  | { kind: 'invalid' }
  | { kind: 'error' };

export type ConsentDecisionResult =
  | { kind: 'ok'; redirectTo: string }
  | { kind: 'no_session' }
  | { kind: 'invalid' }
  | { kind: 'error' };

async function readJson(res: Response): Promise<unknown> {
  try {
    return await res.json();
  } catch {
    return null;
  }
}

/**
 * GET /api/oauth/request. `query` is the page's own `location.search` without the `?`,
 * passed on unchanged: the server validates it (spec 017).
 */
export async function getConsentRequest(query: string): Promise<ConsentRequestResult> {
  try {
    const res = await fetch(`/api/oauth/request?${query}`, { credentials: 'same-origin' });
    if (res.status === 401) return { kind: 'no_session' };
    if (res.status === 400) return { kind: 'invalid' };
    if (res.status !== 200) return { kind: 'error' };
    const parsed = ConsentInfo.safeParse(await readJson(res));
    return parsed.success ? { kind: 'ok', info: parsed.data } : { kind: 'error' };
  } catch {
    return { kind: 'error' };
  }
}

async function decide(path: string, handle: string): Promise<ConsentDecisionResult> {
  try {
    const res = await fetch(path, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ handle }),
    });
    if (res.status === 401) return { kind: 'no_session' };
    if (res.status === 400) return { kind: 'invalid' };
    if (res.status !== 200) return { kind: 'error' };
    const parsed = ConsentRedirect.safeParse(await readJson(res));
    return parsed.success ? { kind: 'ok', redirectTo: parsed.data.redirectTo } : { kind: 'error' };
  } catch {
    return { kind: 'error' };
  }
}

/** POST /api/oauth/approve. */
export function approveConsent(handle: string): Promise<ConsentDecisionResult> {
  return decide('/api/oauth/approve', handle);
}

/** POST /api/oauth/deny (decision 043): the answer sends the browser back with `access_denied`. */
export function denyConsent(handle: string): Promise<ConsentDecisionResult> {
  return decide('/api/oauth/deny', handle);
}
