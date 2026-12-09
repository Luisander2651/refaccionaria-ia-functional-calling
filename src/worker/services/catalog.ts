/**
 * Public catalog use cases (spec 009; decisions 004, 005, 019, 037). Read only. Every answer is
 * parsed with the public schemas before it leaves (A-5, S-13).
 */
import {
  CATALOG_PAGE_SIZE,
  CatalogBrandList,
  CatalogPartList,
  type CatalogQuery,
  searchWords,
} from '../../../shared/catalog';
import { countCatalogRows, listCatalogBrandRows, listCatalogRows } from '../db/catalog';
import type { Env } from '../env';

export async function searchCatalog(env: Env, query: CatalogQuery): Promise<CatalogPartList> {
  const filter = { words: searchWords(query.q ?? ''), brandId: query.brandId };
  const total = await countCatalogRows(env.DB, filter);
  const pages = Math.max(1, Math.ceil(total / CATALOG_PAGE_SIZE));
  const page = query.page ?? 1;
  // A page past the last answers an empty list with the real totals (R-4); no query needed.
  const rows =
    page > pages
      ? []
      : await listCatalogRows(env.DB, filter, CATALOG_PAGE_SIZE, (page - 1) * CATALOG_PAGE_SIZE);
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
