import { expect, test } from 'bun:test';
import { securityHeaders } from '../shared/securityHeaders';
import { checkOnce, checkWithRetries } from './health-check';

const okBody = JSON.stringify({ status: 'ok', db: 'ok' });
const fakeFetch = (status: number, body: string, headers: Record<string, string>) =>
  (async () => new Response(body, { status, headers })) as unknown as typeof fetch;

test('CA-7: passes with 200, a HealthResponse body and every security header', async () => {
  expect(await checkOnce('https://x.example', fakeFetch(200, okBody, securityHeaders))).toEqual({
    ok: true,
  });
});

test('CA-7: fails when HSTS is missing', async () => {
  const { 'Strict-Transport-Security': _, ...rest } = securityHeaders;
  const r = await checkOnce('https://x.example', fakeFetch(200, okBody, rest));
  expect(r).toEqual({
    ok: false,
    problems: ['header Strict-Transport-Security missing or different'],
  });
});

test('CA-7: fails on a non-200 status or a body that is not the contract', async () => {
  const r = await checkOnce(
    'https://x.example',
    fakeFetch(500, '{"status":"down"}', securityHeaders),
  );
  expect(r.ok).toBe(false);
  if (!r.ok)
    expect(r.problems).toEqual(['status 500, expected 200', 'body is not a HealthResponse']);
});

test('CA-7: a network error is a failure, not an exception', async () => {
  const boom = (async () => {
    throw new Error('ECONNREFUSED');
  }) as unknown as typeof fetch;
  expect(await checkOnce('https://x.example', boom)).toEqual({
    ok: false,
    problems: ['request failed: ECONNREFUSED'],
  });
});

test('CA-7: retries until the new version answers', async () => {
  let calls = 0;
  const flaky = (async () => {
    calls++;
    return calls < 3
      ? new Response('', { status: 503 })
      : new Response(okBody, { status: 200, headers: securityHeaders });
  }) as unknown as typeof fetch;
  expect(
    await checkWithRetries('https://x.example', { attempts: 5, delayMs: 0, fetchFn: flaky }),
  ).toEqual({
    ok: true,
  });
  expect(calls).toBe(3);
});
