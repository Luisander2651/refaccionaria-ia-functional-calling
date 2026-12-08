import {
  Brand,
  BrandDuplicate,
  BrandInUse,
  BrandList,
  type BrandWithCount,
} from '../../../shared/brands';

/** What the "Marcas" screen gets back from each call (spec 007). Answers validated (A-6). */
export type BrandsResult =
  | { kind: 'ok'; brands: BrandWithCount[] }
  | { kind: 'unauthorized' }
  | { kind: 'error' };

export type SaveResult =
  | { kind: 'ok'; brand: Brand }
  | { kind: 'duplicate'; brand: Brand }
  | { kind: 'invalid' }
  | { kind: 'unauthorized' }
  | { kind: 'error' };

export type DeleteResult =
  | { kind: 'ok' }
  | { kind: 'in_use'; parts: number }
  | { kind: 'unauthorized' }
  | { kind: 'error' };

const JSON_HEADERS = { 'content-type': 'application/json' };

async function readJson(res: Response): Promise<unknown> {
  try {
    return await res.json();
  } catch {
    return null;
  }
}

export async function fetchBrands(): Promise<BrandsResult> {
  try {
    const res = await fetch('/api/admin/brands', { credentials: 'same-origin' });
    if (res.status === 401) return { kind: 'unauthorized' };
    if (res.status !== 200) return { kind: 'error' };
    const parsed = BrandList.safeParse(await readJson(res));
    return parsed.success ? { kind: 'ok', brands: parsed.data.brands } : { kind: 'error' };
  } catch {
    return { kind: 'error' };
  }
}

async function save(url: string, method: 'POST' | 'PATCH', name: string): Promise<SaveResult> {
  try {
    const res = await fetch(url, {
      method,
      credentials: 'same-origin',
      headers: JSON_HEADERS,
      body: JSON.stringify({ name }),
    });
    const body = await readJson(res);
    if (res.status === 200 || res.status === 201) {
      const parsed = Brand.safeParse(body);
      return parsed.success ? { kind: 'ok', brand: parsed.data } : { kind: 'error' };
    }
    if (res.status === 409) {
      const parsed = BrandDuplicate.safeParse(body);
      return parsed.success ? { kind: 'duplicate', brand: parsed.data.brand } : { kind: 'error' };
    }
    if (res.status === 400) return { kind: 'invalid' };
    if (res.status === 401) return { kind: 'unauthorized' };
    return { kind: 'error' };
  } catch {
    return { kind: 'error' };
  }
}

export const createBrand = (name: string) => save('/api/admin/brands', 'POST', name);

export const renameBrand = (id: string, name: string) =>
  save(`/api/admin/brands/${encodeURIComponent(id)}`, 'PATCH', name);

export async function deleteBrand(id: string): Promise<DeleteResult> {
  try {
    const res = await fetch(`/api/admin/brands/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      credentials: 'same-origin',
    });
    if (res.status === 204) return { kind: 'ok' };
    if (res.status === 409) {
      const parsed = BrandInUse.safeParse(await readJson(res));
      return parsed.success ? { kind: 'in_use', parts: parsed.data.parts } : { kind: 'error' };
    }
    if (res.status === 401) return { kind: 'unauthorized' };
    return { kind: 'error' };
  } catch {
    return { kind: 'error' };
  }
}
