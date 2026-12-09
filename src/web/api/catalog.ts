import {
  CatalogBrandList,
  CatalogPartAnswer,
  CatalogPartList,
  type CatalogQuery,
  type PublicBrand,
} from '../../../shared/catalog';
import type { PublicPart } from '../../../shared/parts';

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

export type CatalogPartResult =
  | { kind: 'ok'; part: PublicPart }
  | { kind: 'not_found' }
  | { kind: 'rate_limited' }
  | { kind: 'error' };

/** One part for the product page (spec 010), one request. 404: unknown or inactive part. */
export async function fetchCatalogPart(id: string): Promise<CatalogPartResult> {
  try {
    const res = await fetch(`/api/catalog/parts/${encodeURIComponent(id)}`, {
      credentials: 'same-origin',
    });
    if (res.status === 404) return { kind: 'not_found' };
    if (res.status === 429) return { kind: 'rate_limited' };
    if (res.status !== 200) return { kind: 'error' };
    const parsed = CatalogPartAnswer.safeParse(await res.json().catch(() => null));
    return parsed.success ? { kind: 'ok', part: parsed.data.part } : { kind: 'error' };
  } catch {
    return { kind: 'error' };
  }
}
