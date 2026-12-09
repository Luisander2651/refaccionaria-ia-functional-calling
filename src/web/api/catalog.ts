import {
  CatalogBrandList,
  CatalogPartList,
  type CatalogQuery,
  type PublicBrand,
} from '../../../shared/catalog';

/** What the public catalog screen gets back from each call (spec 009). Answers validated (A-6). */
export type CatalogPartsResult =
  | { kind: 'ok'; list: CatalogPartList }
  | { kind: 'rate_limited' }
  | { kind: 'error' };

export type CatalogBrandsResult =
  | { kind: 'ok'; brands: PublicBrand[] }
  | { kind: 'rate_limited' }
  | { kind: 'error' };

async function get<T>(
  url: string,
  parse: (body: unknown) => T | null,
): Promise<{ kind: 'ok'; value: T } | { kind: 'rate_limited' } | { kind: 'error' }> {
  try {
    const res = await fetch(url, { credentials: 'same-origin' });
    if (res.status === 429) return { kind: 'rate_limited' };
    if (res.status !== 200) return { kind: 'error' };
    let body: unknown = null;
    try {
      body = await res.json();
    } catch {
      return { kind: 'error' };
    }
    const value = parse(body);
    return value === null ? { kind: 'error' } : { kind: 'ok', value };
  } catch {
    return { kind: 'error' };
  }
}

export async function fetchCatalogParts(query: CatalogQuery = {}): Promise<CatalogPartsResult> {
  const params = new URLSearchParams();
  if (query.q !== undefined) params.set('q', query.q);
  if (query.brandId !== undefined) params.set('brandId', query.brandId);
  if (query.page !== undefined) params.set('page', String(query.page));
  const qs = params.toString();
  const r = await get(`/api/catalog/parts${qs ? `?${qs}` : ''}`, (b) => {
    const p = CatalogPartList.safeParse(b);
    return p.success ? p.data : null;
  });
  return r.kind === 'ok' ? { kind: 'ok', list: r.value } : r;
}

export async function fetchCatalogBrands(): Promise<CatalogBrandsResult> {
  const r = await get('/api/catalog/brands', (b) => {
    const p = CatalogBrandList.safeParse(b);
    return p.success ? p.data.brands : null;
  });
  return r.kind === 'ok' ? { kind: 'ok', brands: r.value } : r;
}
