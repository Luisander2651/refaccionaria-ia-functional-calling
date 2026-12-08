import { afterEach, describe, expect, test } from 'bun:test';
import { login, logout, me } from './auth';

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

function mock(status: number, body?: unknown, raw?: string) {
  const calls: { url: string; init?: RequestInit }[] = [];
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    calls.push({ url, init });
    const text = raw ?? (body === undefined ? null : JSON.stringify(body));
    return new Response(text, { status });
  }) as unknown as typeof fetch;
  return calls;
}

describe('login', () => {
  test('200 returns the session and posts JSON same-origin', async () => {
    const calls = mock(200, { email: 'a@b.com' });
    expect(await login('a@b.com', 'x')).toEqual({
      kind: 'ok',
      session: { email: 'a@b.com' },
    });
    expect(calls[0]?.url).toBe('/api/auth/login');
    expect(calls[0]?.init?.credentials).toBe('same-origin');
    expect(calls[0]?.init?.method).toBe('POST');
  });
  test('401 returns remaining attempts', async () => {
    mock(401, { error: 'invalid_credentials', remainingAttempts: 2 });
    expect(await login('a@b.com', 'x')).toEqual({
      kind: 'invalid',
      remainingAttempts: 2,
    });
  });
  test('429 returns retryAt as Date', async () => {
    mock(429, { error: 'locked', retryAt: '2026-01-01T13:05:00.000Z' });
    const r = await login('a@b.com', 'x');
    expect(r.kind).toBe('locked');
    if (r.kind === 'locked') {
      expect(r.retryAt.toISOString()).toBe('2026-01-01T13:05:00.000Z');
    }
  });
  test('spec 003 CA-7: 429 rate_limited is its own result, apart from locked', async () => {
    mock(429, { error: 'rate_limited' });
    expect(await login('a@b.com', 'x')).toEqual({ kind: 'rate_limited' });
    mock(429, { error: 'forbidden' });
    expect(await login('a@b.com', 'x')).toEqual({ kind: 'error' });
  });
  test('400 and 500 are errors', async () => {
    mock(400, { error: 'invalid_request' });
    expect(await login('a', 'b')).toEqual({ kind: 'error' });
    mock(500, { error: 'internal_error' });
    expect(await login('a', 'b')).toEqual({ kind: 'error' });
  });
  test('malformed bodies are errors', async () => {
    mock(200, { nope: 1 });
    expect(await login('a', 'b')).toEqual({ kind: 'error' });
    mock(401, { error: 'invalid_credentials' });
    expect(await login('a', 'b')).toEqual({ kind: 'error' });
    mock(429, undefined, 'not json');
    expect(await login('a', 'b')).toEqual({ kind: 'error' });
  });
  test('network failure is an error', async () => {
    globalThis.fetch = (async () => {
      throw new Error('down');
    }) as unknown as typeof fetch;
    expect(await login('a', 'b')).toEqual({ kind: 'error' });
  });
});

describe('me and logout', () => {
  test('me returns the session on 200', async () => {
    mock(200, { email: 'a@b.com' });
    expect(await me()).toEqual({ email: 'a@b.com' });
  });
  test('me returns null on 401', async () => {
    mock(401, { error: 'unauthorized' });
    expect(await me()).toBeNull();
  });
  test('logout posts to /api/auth/logout', async () => {
    const calls = mock(204);
    expect(await logout()).toBe(true);
    expect(calls[0]?.url).toBe('/api/auth/logout');
    expect(calls[0]?.init?.method).toBe('POST');
  });
});
