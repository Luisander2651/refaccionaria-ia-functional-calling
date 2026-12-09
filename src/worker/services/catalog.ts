/**
 * Public catalog use cases (spec 009; decisions 004, 005, 019, 037). Read only. Every answer is
 * parsed with the public schemas before it leaves (A-5, S-13).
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
  countCatalogRows,
  findCatalogPartRow,
  listCatalogBrandRows,
  listCatalogRows,
} from '../db/catalog';
import type { Env } from '../env';

export async function searchCatalog(env: Env, query: CatalogQuery): Promise<CatalogPartList> {
  const filter = { words: searchWords(query.q ?? ''), brandId: query.brandId };
  const page = query.page ?? 1;
  const rows = await listCatalogRows(
    env.DB,
    filter,
    CATALOG_PAGE_SIZE,
    (page - 1) * CATALOG_PAGE_SIZE,
  );
  // Each row carries the total (one scan). An empty page 1 means no match; an empty later page
  // is past the last, which answers the real totals (R-4) with a count.
  const total = rows[0]?.total ?? (page > 1 ? await countCatalogRows(env.DB, filter) : 0);
  const pages = Math.max(1, Math.ceil(total / CATALOG_PAGE_SIZE));
  return CatalogPartList.parse({
    parts: rows.map((r) => ({
      id: r.id,
      name: r.name,
      brandName: r.brand_name,
      sellCents: r.sell_cents,
    })),
    total,
    page,
    pages,
  });
}

export async function listCatalogBrands(env: Env): Promise<CatalogBrandList> {
  return CatalogBrandList.parse({ brands: await listCatalogBrandRows(env.DB) });
}

/** The product page's part (spec 010): null for an unknown or inactive part (decision 019). */
export async function getCatalogPart(env: Env, id: string): Promise<CatalogPartAnswer | null> {
  const r = await findCatalogPartRow(env.DB, id);
  if (!r) return null;
  return CatalogPartAnswer.parse({
    part: { id: r.id, name: r.name, brandName: r.brand_name, sellCents: r.sell_cents },
  });
}
