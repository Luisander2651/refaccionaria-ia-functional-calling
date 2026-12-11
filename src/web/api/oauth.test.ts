import { afterEach, describe, expect, test } from 'bun:test';
import {
  approveConsent,
  denyConsent,
  disconnect,
  getConsentRequest,
  listConnections,
} from './oauth';

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

function mock(status: number, body?: unknown) {
  const calls: { url: string; init?: RequestInit }[] = [];
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    calls.push({ url, init });
    return new Response(body === undefined ? null : JSON.stringify(body), { status });
  }) as unknown as typeof fetch;
  return calls;
}

const info = {
  handle: 'h1',
  clientName: 'Claude',
  redirectHost: 'claude.ai',
  redirectIsLoopback: false,
  scopes: [],
};

describe('getConsentRequest', () => {
  test('200 returns the info; the query goes unchanged', async () => {
    const calls = mock(200, info);
    expect(await getConsentRequest('client_id=a&state=b%20c')).toEqual({ kind: 'ok', info });
    expect(calls[0]?.url).toBe('/api/oauth/request?client_id=a&state=b%20c');
    expect(calls[0]?.init?.credentials).toBe('same-origin');
  });
  test('401, 400 and others are told apart', async () => {
    mock(401, { error: 'unauthorized' });
    expect(await getConsentRequest('x=1')).toEqual({ kind: 'no_session' });
    mock(400, { error: 'invalid_request' });
    expect(await getConsentRequest('x=1')).toEqual({ kind: 'invalid' });
    mock(500, { error: 'internal_error' });
    expect(await getConsentRequest('x=1')).toEqual({ kind: 'error' });
  });
  test('a body out of the contract, and a network failure, are errors', async () => {
    mock(200, { handle: 1 });
    expect(await getConsentRequest('x=1')).toEqual({ kind: 'error' });
    globalThis.fetch = (async () => {
      throw new Error('offline');
    }) as unknown as typeof fetch;
    expect(await getConsentRequest('x=1')).toEqual({ kind: 'error' });
  });
});

describe('approveConsent and denyConsent', () => {
  test('approve posts the handle as JSON and returns redirectTo', async () => {
    const calls = mock(200, { redirectTo: 'https://claude.ai/cb?code=1' });
    expect(await approveConsent('h1')).toEqual({
      kind: 'ok',
      redirectTo: 'https://claude.ai/cb?code=1',
    });
    expect(calls[0]?.url).toBe('/api/oauth/approve');
    expect(calls[0]?.init?.method).toBe('POST');
    expect(calls[0]?.init?.body).toBe(JSON.stringify({ handle: 'h1' }));
  });
  test('deny uses its own route', async () => {
    const calls = mock(200, { redirectTo: 'https://claude.ai/cb?error=access_denied' });
    expect((await denyConsent('h1')).kind).toBe('ok');
    expect(calls[0]?.url).toBe('/api/oauth/deny');
  });
  test('401, 400, other statuses and a bad redirect', async () => {
    mock(401, {});
    expect(await approveConsent('h')).toEqual({ kind: 'no_session' });
    mock(400, { error: 'invalid_request' });
    expect(await denyConsent('h')).toEqual({ kind: 'invalid' });
    mock(403, { error: 'forbidden' });
    expect(await approveConsent('h')).toEqual({ kind: 'error' });
    mock(200, { redirectTo: 'not a url' });
    expect(await approveConsent('h')).toEqual({ kind: 'error' });
  });
});

test('spec 017: a redirectTo that is not an http(s) URL is refused, never followed', async () => {
  for (const redirectTo of ['javascript:alert(1)', 'data:text/html,x', 'claude://callback']) {
    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ redirectTo }), { status: 200 })) as unknown as typeof fetch;
    expect(await approveConsent('h')).toEqual({ kind: 'error' });
  }
});

// Spec 025: CA-6 (client of the connections screen).
const conn = {
  id: 'AAAAAAAAAAAAAAAA',
  clientName: 'Claude',
  redirectHost: 'claude.ai',
  connectedAt: '2026-12-11T10:00:00.000Z',
};

describe('listConnections', () => {
  test('200 returns the parsed connections', async () => {
    const calls = mock(200, { connections: [conn] });
    expect(await listConnections()).toEqual({ kind: 'ok', connections: [conn] });
    expect(calls[0]?.url).toBe('/api/oauth/connections');
    expect(calls[0]?.init?.credentials).toBe('same-origin');
  });
  test('401, other statuses and a malformed body are told apart', async () => {
    mock(401, { error: 'unauthorized' });
    expect(await listConnections()).toEqual({ kind: 'unauthorized' });
    mock(500, { error: 'internal_error' });
    expect(await listConnections()).toEqual({ kind: 'error' });
    mock(200, { connections: [{ id: 'x' }] });
    expect(await listConnections()).toEqual({ kind: 'error' });
  });
  test('a network failure is an error', async () => {
    globalThis.fetch = (async () => {
      throw new Error('offline');
    }) as unknown as typeof fetch;
    expect(await listConnections()).toEqual({ kind: 'error' });
  });
});

describe('disconnect', () => {
  test('204 is ok and the request is a DELETE on the id', async () => {
    const calls = mock(204);
    expect(await disconnect('AAAAAAAAAAAAAAAA')).toEqual({ kind: 'ok' });
    expect(calls[0]?.url).toBe('/api/oauth/connections/AAAAAAAAAAAAAAAA');
    expect(calls[0]?.init?.method).toBe('DELETE');
    expect(calls[0]?.init?.credentials).toBe('same-origin');
  });
  test('401 and every other status', async () => {
    mock(401, { error: 'unauthorized' });
    expect(await disconnect('AAAAAAAAAAAAAAAA')).toEqual({ kind: 'unauthorized' });
    for (const status of [400, 403, 500]) {
      mock(status, { error: 'x' });
      expect(await disconnect('AAAAAAAAAAAAAAAA')).toEqual({ kind: 'error' });
    }
  });
});
