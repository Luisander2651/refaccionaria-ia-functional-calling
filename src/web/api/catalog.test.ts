import { afterEach, describe, expect, test } from 'bun:test';
import { fetchCatalogBrands, fetchCatalogParts } from './catalog';

// Spec 009: the public screen's fetch client.
const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

const ID = '00000000-0000-4000-8000-0000000000a1';
const BRAND = '00000000-0000-4000-8000-0000000000b1';
const list = {
  parts: [{ id: ID, name: 'Cámara de gas', brandName: 'Celorio', sellCents: 185000 }],
  total: 1,
  page: 1,
  pages: 1,
};

function mock(status: number, body: unknown, urls: string[] = []) {
  globalThis.fetch = (async (url: string) => {
    urls.push(String(url));
    return new Response(typeof body === 'string' ? body : JSON.stringify(body), { status });
  }) as unknown as typeof fetch;
}

describe('fetchCatalogParts', () => {
  test('builds the query string and parses the list', async () => {
    const urls: string[] = [];
    mock(200, list, urls);
    const r = await fetchCatalogParts({ q: 'masa rodillo', brandId: BRAND, page: 2 });
    expect(r).toEqual({ kind: 'ok', list });
    expect(urls[0]).toBe(`/api/catalog/parts?q=masa+rodillo&brandId=${BRAND}&page=2`);
  });
  test('no filters: no query string', async () => {
    const urls: string[] = [];
    mock(200, list, urls);
    await fetchCatalogParts();
    expect(urls[0]).toBe('/api/catalog/parts');
  });
  test('429 is rate_limited', async () => {
    mock(429, { error: 'rate_limited' });
    expect(await fetchCatalogParts()).toEqual({ kind: 'rate_limited' });
  });
  test('other status, bad body, bad JSON and network failure are errors', async () => {
    mock(500, {});
    expect(await fetchCatalogParts()).toEqual({ kind: 'error' });
    mock(200, { parts: 'x' });
    expect(await fetchCatalogParts()).toEqual({ kind: 'error' });
    mock(200, 'not json');
    expect(await fetchCatalogParts()).toEqual({ kind: 'error' });
    globalThis.fetch = (async () => {
      throw new Error('offline');
    }) as unknown as typeof fetch;
    expect(await fetchCatalogParts()).toEqual({ kind: 'error' });
  });
});

describe('fetchCatalogBrands', () => {
  test('ok, 429 and error', async () => {
    const urls: string[] = [];
    mock(200, { brands: [{ id: BRAND, name: 'Celorio' }] }, urls);
    expect(await fetchCatalogBrands()).toEqual({
      kind: 'ok',
      brands: [{ id: BRAND, name: 'Celorio' }],
    });
    expect(urls[0]).toBe('/api/catalog/brands');
    mock(429, {});
    expect(await fetchCatalogBrands()).toEqual({ kind: 'rate_limited' });
    mock(200, { brands: [{ id: 'nope', name: 'X' }] });
    expect(await fetchCatalogBrands()).toEqual({ kind: 'error' });
  });
});
