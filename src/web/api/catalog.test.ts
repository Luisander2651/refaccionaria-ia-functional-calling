import { afterEach, describe, expect, test } from 'bun:test';
import { fetchCatalogBrands, fetchCatalogPart, fetchCatalogParts } from './catalog';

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

describe('fetchCatalogPart (spec 010)', () => {
  const part = { id: ID, name: 'Cámara de gas', brandName: 'Celorio', sellCents: 185000 };

  test('one request to the part; parses it', async () => {
    const urls: string[] = [];
    mock(200, { part }, urls);
    expect(await fetchCatalogPart(ID)).toEqual({ kind: 'ok', part });
    expect(urls).toEqual([`/api/catalog/parts/${ID}`]);
  });

  test('404 not_found, 429 rate_limited, 500 / bad body / network error', async () => {
    mock(404, { error: 'not_found' });
    expect(await fetchCatalogPart(ID)).toEqual({ kind: 'not_found' });
    mock(429, { error: 'rate_limited' });
    expect(await fetchCatalogPart(ID)).toEqual({ kind: 'rate_limited' });
    mock(500, {});
    expect(await fetchCatalogPart(ID)).toEqual({ kind: 'error' });
    mock(200, { part: { ...part, buyCents: 1 }, extra: 1 });
    // Extra keys are dropped by the allow-list, never shown.
    expect(await fetchCatalogPart(ID)).toEqual({ kind: 'ok', part });
    mock(200, 'not json');
    expect(await fetchCatalogPart(ID)).toEqual({ kind: 'error' });
    globalThis.fetch = (async () => {
      throw new Error('offline');
    }) as unknown as typeof fetch;
    expect(await fetchCatalogPart(ID)).toEqual({ kind: 'error' });
  });

  test('the id is encoded in the path', async () => {
    const urls: string[] = [];
    mock(404, {}, urls);
    await fetchCatalogPart('a/b?c');
    expect(urls[0]).toBe('/api/catalog/parts/a%2Fb%3Fc');
  });
});
