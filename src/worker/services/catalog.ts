/**
 * Public catalog use cases (specs 009, 010, 024; decisions 004, 005, 019, 037, 040). Read only.
 * Every answer is parsed with the public schemas before it leaves (A-5, S-13).
 *
 * Spec 024: each Worker instance keeps the active catalog in memory, one copy per D1 binding.
 * Every request reads the version (two index entries); the copy is reloaded only when the
 * version changed or the copy is `CATALOG_MAX_AGE_MS` old (clocks may disagree). A request never
 * waits on a load started by another request (Cloudflare may cancel I/O with its request): each
 * loads on its own and the newest copy is kept.
 */
import {
  CATALOG_PAGE_SIZE,
  CatalogBrandList,
  CatalogPartAnswer,
  CatalogPartList,
  type CatalogQuery,
  searchWords,
} from '../../../shared/catalog';
import {
  type CatalogBrandRow,
  type CatalogPartRow,
  loadCatalogRows,
  readCatalogVersion,
} from '../db/catalog';
import type { Env } from '../env';

export const CATALOG_MAX_AGE_MS = 60_000;

type Snapshot = {
  version: string;
  loadedAt: number;
  parts: CatalogPartRow[];
  byId: Map<string, CatalogPartRow>;
  brands: CatalogBrandRow[];
};

const copies = new WeakMap<D1Database, Snapshot>();
let clock: () => number = () => Date.now();

/** Tests only: a fake clock for the 60 s safety reload. */
export function setCatalogClock(fn: () => number = () => Date.now()): void {
  clock = fn;
}

async function catalog(binding: D1Database): Promise<Snapshot> {
  const version = await readCatalogVersion(binding);
  const current = copies.get(binding);
  if (current && current.version === version && clock() - current.loadedAt < CATALOG_MAX_AGE_MS) {
    return current;
  }
  const startedAt = clock();
  const rows = await loadCatalogRows(binding);
  const fresh: Snapshot = {
    version,
    loadedAt: startedAt,
    parts: rows.parts,
    byId: new Map(rows.parts.map((p) => [p.id, p])),
    brands: rows.brands,
  };
  // Two requests may load at once: keep the copy that started last, never an older one.
  const latest = copies.get(binding);
  if (!latest || latest.loadedAt <= startedAt) copies.set(binding, fresh);
  return fresh;
}

const toPublic = (p: CatalogPartRow) => ({
  id: p.id,
  name: p.name,
  brandName: p.brand_name,
  sellCents: p.sell_cents,
});

export async function searchCatalog(env: Env, query: CatalogQuery): Promise<CatalogPartList> {
  const { parts } = await catalog(env.DB);
  const words = searchWords(query.q ?? '');
  const matches = parts.filter(
    (p) =>
      (!query.brandId || p.brand_id === query.brandId) &&
      words.every((w) => p.search_key.includes(w)),
  );
  const page = query.page ?? 1;
  const start = (page - 1) * CATALOG_PAGE_SIZE;
  // A page past the last answers an empty list with the real totals (R-4).
  return CatalogPartList.parse({
    parts: matches.slice(start, start + CATALOG_PAGE_SIZE).map(toPublic),
    total: matches.length,
    page,
    pages: Math.max(1, Math.ceil(matches.length / CATALOG_PAGE_SIZE)),
  });
}

export async function listCatalogBrands(env: Env): Promise<CatalogBrandList> {
  const { brands } = await catalog(env.DB);
  return CatalogBrandList.parse({ brands });
}

/** The product page's part (spec 010): null for an unknown or inactive part (decision 019). */
export async function getCatalogPart(env: Env, id: string): Promise<CatalogPartAnswer | null> {
  const part = (await catalog(env.DB)).byId.get(id);
  return part ? CatalogPartAnswer.parse({ part: toPublic(part) }) : null;
}
