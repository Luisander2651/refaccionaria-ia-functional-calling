/**
 * Data access for the public catalog (specs 009, 010, 024; decisions 019, 037, 040), through
 * Drizzle (decision 024). Reads only. The selected columns are public ones plus the search and
 * brand keys (S-13): buy price and margin are never read here.
 *
 * Spec 024: the service keeps the catalog in memory; it asks `readCatalogVersion` on every
 * request (two index lookups) and calls `loadCatalogRows` only when the version changed.
 */
import { and, asc, eq, max } from 'drizzle-orm';
import { db } from './client';
import { brands, parts } from './schema';

/**
 * The latest change of parts and of brands. Every catalog change stamps one of them (part
 * create, edit, price, deactivate, reactivate; brand rename). With the `*_updated_at` indexes
 * SQLite answers each `max()` from one index entry.
 */
export async function readCatalogVersion(binding: D1Database): Promise<string> {
  const d = db(binding);
  const [p, b] = await d.batch([
    d.select({ v: max(parts.updated_at) }).from(parts),
    d.select({ v: max(brands.updated_at) }).from(brands),
  ]);
  return `${p[0]?.v ?? ''}|${b[0]?.v ?? ''}`;
}

/** Every active part with its brand, by search key then id (the public order, spec 009). */
function partsQuery(binding: D1Database) {
  return db(binding)
    .select({
      id: parts.id,
      name: parts.name,
      search_key: parts.search_key,
      sell_cents: parts.sell_cents,
      brand_id: parts.brand_id,
      brand_name: brands.name,
    })
    .from(parts)
    .innerJoin(brands, eq(brands.id, parts.brand_id))
    .where(eq(parts.active, true))
    .orderBy(asc(parts.search_key), asc(parts.id));
}

/** Brands with at least one active part, by name key (R-1: an inactive part never shows its brand). */
function brandsQuery(binding: D1Database) {
  return db(binding)
    .selectDistinct({ id: brands.id, name: brands.name })
    .from(brands)
    .innerJoin(parts, and(eq(parts.brand_id, brands.id), eq(parts.active, true)))
    .orderBy(asc(brands.name_key), asc(brands.id));
}

export type CatalogPartRow = Awaited<ReturnType<typeof partsQuery>>[number];
export type CatalogBrandRow = Awaited<ReturnType<typeof brandsQuery>>[number];

/**
 * The whole public catalog (spec 024 reload). Two queries in parallel, not a D1 batch: in a
 * batch Drizzle reads rows as objects, so `parts.name` and `brands.name` collide and the brand
 * name is lost.
 */
export async function loadCatalogRows(
  binding: D1Database,
): Promise<{ parts: CatalogPartRow[]; brands: CatalogBrandRow[] }> {
  const [p, b] = await Promise.all([partsQuery(binding), brandsQuery(binding)]);
  return { parts: p, brands: b };
}
