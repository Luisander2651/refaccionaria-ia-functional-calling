/**
 * Data access for the public catalog (spec 009; decisions 019 and 037), through Drizzle
 * (decision 024). Reads only: active parts and the brands that have them. The selected columns
 * are already the public ones (S-13): buy price and margin are never read here.
 */
import { and, asc, count, eq, type SQL, sql } from 'drizzle-orm';
import { containsPattern } from './audit';
import { db } from './client';
import { brands, parts } from './schema';

export type CatalogFilter = {
  /** Words in their search form (`searchWords`); every one must appear in the key. */
  words: string[];
  brandId?: string;
};

function where(f: CatalogFilter): SQL | undefined {
  return and(
    eq(parts.active, true),
    f.brandId ? eq(parts.brand_id, f.brandId) : undefined,
    ...f.words.map((w) => sql`${parts.search_key} LIKE ${containsPattern(w)} ESCAPE '\\'`),
  );
}

/**
 * One page and, on each row, the total of matching parts (`count(*) over ()`): one scan of
 * `parts` instead of two, since a `LIKE '%…%'` reads every row (S-17, spec 009 review).
 */
export async function listCatalogRows(
  binding: D1Database,
  f: CatalogFilter,
  limit: number,
  offset: number,
) {
  return db(binding)
    .select({
      id: parts.id,
      name: parts.name,
      brand_name: brands.name,
      sell_cents: parts.sell_cents,
      total: sql<number>`count(*) over ()`.mapWith(Number),
    })
    .from(parts)
    .innerJoin(brands, eq(brands.id, parts.brand_id))
    .where(where(f))
    .orderBy(asc(parts.search_key), asc(parts.id))
    .limit(limit)
    .offset(offset);
}

/** Only for a page past the last, where the page query has no row to carry the total. */
export async function countCatalogRows(binding: D1Database, f: CatalogFilter): Promise<number> {
  const row = await db(binding).select({ n: count() }).from(parts).where(where(f)).get();
  return row?.n ?? 0;
}

/** One active part by id, public columns only (spec 010); null when unknown or inactive. */
export async function findCatalogPartRow(binding: D1Database, id: string) {
  return (
    (await db(binding)
      .select({
        id: parts.id,
        name: parts.name,
        brand_name: brands.name,
        sell_cents: parts.sell_cents,
      })
      .from(parts)
      .innerJoin(brands, eq(brands.id, parts.brand_id))
      .where(and(eq(parts.id, id), eq(parts.active, true)))
      .get()) ?? null
  );
}

/** Brands with at least one active part, by name (R-1: an inactive part never shows its brand). */
export async function listCatalogBrandRows(binding: D1Database) {
  return db(binding)
    .selectDistinct({ id: brands.id, name: brands.name, name_key: brands.name_key })
    .from(brands)
    .innerJoin(parts, and(eq(parts.brand_id, brands.id), eq(parts.active, true)))
    .orderBy(asc(brands.name_key), asc(brands.id));
}
