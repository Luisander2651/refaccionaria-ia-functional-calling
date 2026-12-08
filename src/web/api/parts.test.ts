import { afterEach, describe, expect, mock, test } from 'bun:test';
import { createPart, fetchPart, fetchParts, setPartActive, updatePart } from './parts';

// Spec 008 CA-10: every answer of the parts client.
const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});
function mockFetch(status: number, body?: unknown, raw?: string) {
  const fn = mock(
    async (_url: string, _init?: RequestInit) =>
      new Response(raw ?? (body === undefined ? null : JSON.stringify(body)), { status }),
  );
  globalThis.fetch = fn as unknown as typeof fetch;
  return fn;
}
const ID = '00000000-0000-4000-8000-0000000000a1';
const BRAND = '00000000-0000-4000-8000-0000000000b1';
const STAMP = '2026-11-21T10:00:00.000Z';
const part = {
  id: ID,
  name: 'Rodillo',
  brandId: BRAND,
  brandName: 'Lenin',
  buyCents: 100000,
  marginBp: 3500,
  sellCents: 135000,
  active: true,
  updatedAt: STAMP,
};

describe('fetchParts', () => {
  test('sends only the defined query fields; maps ok, 401, errors and bad bodies', async () => {
    const list = { parts: [part], total: 1, page: 1, pages: 1 };
    const fn = mockFetch(200, list);
    expect(await fetchParts({ q: 'rod', status: 'all', page: 2, sort: undefined })).toEqual({
      kind: 'ok',
      list,
    });
    expect(fn.mock.calls[0]?.[0]).toBe('/api/admin/parts?q=rod&status=all&page=2');
    expect(fn.mock.calls[0]?.[1]?.credentials).toBe('same-origin');
    mockFetch(401, { error: 'unauthorized' });
    expect(await fetchParts()).toEqual({ kind: 'unauthorized' });
    mockFetch(500, { error: 'internal_error' });
    expect(await fetchParts()).toEqual({ kind: 'error' });
    mockFetch(200, { parts: 'no' });
    expect(await fetchParts()).toEqual({ kind: 'error' });
  });
  test('no query: plain URL; network failure is an error', async () => {
    const fn = mockFetch(200, { parts: [], total: 0, page: 1, pages: 1 });
    await fetchParts();
    expect(fn.mock.calls[0]?.[0]).toBe('/api/admin/parts');
    globalThis.fetch = (async () => {
      throw new Error('down');
    }) as unknown as typeof fetch;
    expect(await fetchParts()).toEqual({ kind: 'error' });
  });
});

describe('fetchPart', () => {
  test('ok, 404, 401, error', async () => {
    const fn = mockFetch(200, { part, history: [] });
    expect(await fetchPart(ID)).toEqual({ kind: 'ok', detail: { part, history: [] } });
    expect(fn.mock.calls[0]?.[0]).toBe(`/api/admin/parts/${ID}`);
    mockFetch(404, { error: 'not_found' });
    expect(await fetchPart(ID)).toEqual({ kind: 'not_found' });
    mockFetch(401, { error: 'unauthorized' });
    expect(await fetchPart(ID)).toEqual({ kind: 'unauthorized' });
    mockFetch(200, { part: {} });
    expect(await fetchPart(ID)).toEqual({ kind: 'error' });
  });
});

describe('createPart, updatePart, setPartActive', () => {
  test('create: POST with JSON body; 201 ok', async () => {
    const fn = mockFetch(201, { part });
    const body = { name: 'Rodillo', brandId: BRAND, buyCents: 100000, marginBp: 3500 };
    expect(await createPart(body)).toEqual({ kind: 'ok', part });
    const init = fn.mock.calls[0]?.[1];
    expect(fn.mock.calls[0]?.[0]).toBe('/api/admin/parts');
    expect(init?.method).toBe('POST');
    expect(init?.credentials).toBe('same-origin');
    expect(init?.headers).toEqual({ 'content-type': 'application/json' });
    expect(init?.body).toBe(JSON.stringify(body));
  });
  test('update: PATCH to the id; 200 ok', async () => {
    const fn = mockFetch(200, { part });
    const body = { expectedUpdatedAt: STAMP, name: 'Otro' };
    expect(await updatePart(ID, body)).toEqual({ kind: 'ok', part });
    expect(fn.mock.calls[0]?.[0]).toBe(`/api/admin/parts/${ID}`);
    expect(fn.mock.calls[0]?.[1]?.method).toBe('PATCH');
  });
  test('deactivate and reactivate: POST with the stamp', async () => {
    const fn = mockFetch(200, { part });
    expect(await setPartActive(ID, false, STAMP)).toEqual({ kind: 'ok', part });
    expect(fn.mock.calls[0]?.[0]).toBe(`/api/admin/parts/${ID}/deactivate`);
    expect(fn.mock.calls[0]?.[1]?.body).toBe(JSON.stringify({ expectedUpdatedAt: STAMP }));
    const fn2 = mockFetch(200, { part });
    await setPartActive(ID, true, STAMP);
    expect(fn2.mock.calls[0]?.[0]).toBe(`/api/admin/parts/${ID}/reactivate`);
    expect(fn2.mock.calls[0]?.[1]?.method).toBe('POST');
  });
  test('maps invalid_price with its reason, invalid, 401', async () => {
    mockFetch(400, { error: 'invalid_price', reason: 'sell_below_buy' });
    expect(await createPart({ name: 'x', brandId: BRAND, buyCents: 5 })).toEqual({
      kind: 'invalid_price',
      reason: 'sell_below_buy',
    });
    mockFetch(400, { error: 'invalid_request' });
    expect(await updatePart(ID, { expectedUpdatedAt: STAMP, name: '' })).toEqual({
      kind: 'invalid',
    });
    mockFetch(401, { error: 'unauthorized' });
    expect(await setPartActive(ID, false, STAMP)).toEqual({ kind: 'unauthorized' });
  });
  test('maps 404 (brand or part), 409 stale and already, others', async () => {
    mockFetch(404, { error: 'brand_not_found' });
    expect(await createPart({ name: 'x', brandId: BRAND, buyCents: 5 })).toEqual({
      kind: 'brand_not_found',
    });
    mockFetch(404, { error: 'not_found' });
    expect(await updatePart(ID, { expectedUpdatedAt: STAMP, name: 'x' })).toEqual({
      kind: 'not_found',
    });
    mockFetch(409, { error: 'stale' });
    expect(await updatePart(ID, { expectedUpdatedAt: STAMP, name: 'x' })).toEqual({
      kind: 'stale',
    });
    mockFetch(409, { error: 'already' });
    expect(await setPartActive(ID, false, STAMP)).toEqual({ kind: 'already' });
    mockFetch(409, { error: 'other' });
    expect(await setPartActive(ID, false, STAMP)).toEqual({ kind: 'error' });
    mockFetch(500, undefined, 'oops');
    expect(await setPartActive(ID, false, STAMP)).toEqual({ kind: 'error' });
    mockFetch(200, { part: { nope: 1 } });
    expect(await setPartActive(ID, false, STAMP)).toEqual({ kind: 'error' });
  });
});
