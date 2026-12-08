import {
  type CreatePartBody,
  InvalidPrice,
  type PanelPart,
  PartAnswer,
  PartDetail,
  PartError,
  PartList,
  type PartListQuery,
  type UpdatePartBody,
} from '../../../shared/parts';
import type { PriceError } from '../../../shared/pricing';

/** What the part screens get back from each call (spec 008). Answers validated (A-6). */
export type PartsResult =
  | { kind: 'ok'; list: PartList }
  | { kind: 'unauthorized' }
  | { kind: 'error' };

export type PartResult =
  | { kind: 'ok'; detail: PartDetail }
  | { kind: 'not_found' }
  | { kind: 'unauthorized' }
  | { kind: 'error' };

export type PartSaveResult =
  | { kind: 'ok'; part: PanelPart }
  | { kind: 'invalid_price'; reason: PriceError }
  | { kind: 'invalid' }
  | { kind: 'stale' }
  | { kind: 'already' }
  | { kind: 'brand_not_found' }
  | { kind: 'not_found' }
  | { kind: 'unauthorized' }
  | { kind: 'error' };

const JSON_HEADERS = { 'content-type': 'application/json' };
const BASE = '/api/admin/parts';

async function readJson(res: Response): Promise<unknown> {
  try {
    return await res.json();
  } catch {
    return null;
  }
}

/** GET /api/admin/parts. Only the defined fields go in the query string. */
export async function fetchParts(query: PartListQuery = {}): Promise<PartsResult> {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined) params.set(key, String(value));
  }
  const qs = params.toString();
  try {
    const res = await fetch(`${BASE}${qs ? `?${qs}` : ''}`, { credentials: 'same-origin' });
    if (res.status === 401) return { kind: 'unauthorized' };
    if (res.status !== 200) return { kind: 'error' };
    const parsed = PartList.safeParse(await readJson(res));
    return parsed.success ? { kind: 'ok', list: parsed.data } : { kind: 'error' };
  } catch {
    return { kind: 'error' };
  }
}

/** GET /api/admin/parts/:id. */
export async function fetchPart(id: string): Promise<PartResult> {
  try {
    const res = await fetch(`${BASE}/${encodeURIComponent(id)}`, { credentials: 'same-origin' });
    if (res.status === 401) return { kind: 'unauthorized' };
    if (res.status === 404) return { kind: 'not_found' };
    if (res.status !== 200) return { kind: 'error' };
    const parsed = PartDetail.safeParse(await readJson(res));
    return parsed.success ? { kind: 'ok', detail: parsed.data } : { kind: 'error' };
  } catch {
    return { kind: 'error' };
  }
}

async function send(url: string, method: 'POST' | 'PATCH', body: unknown): Promise<PartSaveResult> {
  try {
    const res = await fetch(url, {
      method,
      credentials: 'same-origin',
      headers: JSON_HEADERS,
      body: JSON.stringify(body),
    });
    const json = await readJson(res);
    if (res.status === 200 || res.status === 201) {
      const parsed = PartAnswer.safeParse(json);
      return parsed.success ? { kind: 'ok', part: parsed.data.part } : { kind: 'error' };
    }
    if (res.status === 400) {
      const price = InvalidPrice.safeParse(json);
      return price.success
        ? { kind: 'invalid_price', reason: price.data.reason }
        : { kind: 'invalid' };
    }
    if (res.status === 401) return { kind: 'unauthorized' };
    if (res.status === 404) {
      const err = PartError.safeParse(json);
      return err.success && err.data.error === 'brand_not_found'
        ? { kind: 'brand_not_found' }
        : { kind: 'not_found' };
    }
    if (res.status === 409) {
      const err = PartError.safeParse(json);
      if (err.success && err.data.error === 'stale') return { kind: 'stale' };
      if (err.success && err.data.error === 'already') return { kind: 'already' };
      return { kind: 'error' };
    }
    return { kind: 'error' };
  } catch {
    return { kind: 'error' };
  }
}

export const createPart = (body: CreatePartBody) => send(BASE, 'POST', body);

export const updatePart = (id: string, body: UpdatePartBody) =>
  send(`${BASE}/${encodeURIComponent(id)}`, 'PATCH', body);

export const setPartActive = (id: string, active: boolean, expectedUpdatedAt: string) =>
  send(`${BASE}/${encodeURIComponent(id)}/${active ? 'reactivate' : 'deactivate'}`, 'POST', {
    expectedUpdatedAt,
  });
