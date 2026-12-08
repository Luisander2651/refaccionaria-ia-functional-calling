import { afterEach, describe, expect, mock, test } from 'bun:test';
import { createBrand, deleteBrand, fetchBrands, renameBrand } from './brands';

// Spec 007 CA-5: every answer of the brand client.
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
const ID = '00000000-0000-4000-8000-0000000000b1';
const brand = { id: ID, name: 'Lenin' };

describe('fetchBrands', () => {
  test('ok, unauthorized, error, bad body', async () => {
    mockFetch(200, { brands: [{ ...brand, parts: 2 }] });
    expect(await fetchBrands()).toEqual({ kind: 'ok', brands: [{ ...brand, parts: 2 }] });
    mockFetch(401, { error: 'unauthorized' });
    expect(await fetchBrands()).toEqual({ kind: 'unauthorized' });
    mockFetch(500, { error: 'internal_error' });
    expect(await fetchBrands()).toEqual({ kind: 'error' });
    mockFetch(200, { nope: 1 });
    expect(await fetchBrands()).toEqual({ kind: 'error' });
  });
});

describe('createBrand and renameBrand', () => {
  test('sends the name; maps 201, 200, 409, 400, 401 and others', async () => {
    const fn = mockFetch(201, brand);
    expect(await createBrand('Lenin')).toEqual({ kind: 'ok', brand });
    expect(fn.mock.calls[0]?.[0]).toBe('/api/admin/brands');
    expect(fn.mock.calls[0]?.[1]?.method).toBe('POST');
    expect(fn.mock.calls[0]?.[1]?.body).toBe('{"name":"Lenin"}');
    const fn2 = mockFetch(200, brand);
    expect(await renameBrand(ID, 'Lenin')).toEqual({ kind: 'ok', brand });
    expect(fn2.mock.calls[0]?.[0]).toBe(`/api/admin/brands/${ID}`);
    expect(fn2.mock.calls[0]?.[1]?.method).toBe('PATCH');
    mockFetch(409, { error: 'duplicate', brand });
    expect(await createBrand('lenin')).toEqual({ kind: 'duplicate', brand });
    mockFetch(400, { error: 'invalid_request' });
    expect(await createBrand('')).toEqual({ kind: 'invalid' });
    mockFetch(401, { error: 'unauthorized' });
    expect(await createBrand('x')).toEqual({ kind: 'unauthorized' });
    mockFetch(500, undefined, 'oops');
    expect(await createBrand('x')).toEqual({ kind: 'error' });
    mockFetch(409, { error: 'something_else' });
    expect(await createBrand('x')).toEqual({ kind: 'error' });
  });
});

describe('deleteBrand', () => {
  test('204, 409 in use, 401, others; network failure', async () => {
    mockFetch(204);
    expect(await deleteBrand(ID)).toEqual({ kind: 'ok' });
    mockFetch(409, { error: 'brand_in_use', parts: 3 });
    expect(await deleteBrand(ID)).toEqual({ kind: 'in_use', parts: 3 });
    mockFetch(401, { error: 'unauthorized' });
    expect(await deleteBrand(ID)).toEqual({ kind: 'unauthorized' });
    mockFetch(404, { error: 'not_found' });
    expect(await deleteBrand(ID)).toEqual({ kind: 'error' });
    globalThis.fetch = (async () => {
      throw new Error('down');
    }) as unknown as typeof fetch;
    expect(await deleteBrand(ID)).toEqual({ kind: 'error' });
  });
});
