/** Data access for brands (spec 005, decision 030), through Drizzle (decision 024; A-1, S-06). */
import { asc, count, eq } from 'drizzle-orm';
import { db } from './client';
import { brands, parts } from './schema';

export type BrandRow = Pick<typeof brands.$inferSelect, 'id' | 'name' | 'name_key'>;

const columns = { id: brands.id, name: brands.name, name_key: brands.name_key };

export async function listBrandRows(binding: D1Database): Promise<BrandRow[]> {
  return db(binding).select(columns).from(brands).orderBy(asc(brands.name_key), asc(brands.id));
}

export async function findBrandRowByKey(
  binding: D1Database,
  key: string,
): Promise<BrandRow | null> {
  return (
    (await db(binding).select(columns).from(brands).where(eq(brands.name_key, key)).get()) ?? null
  );
}

export async function findBrandRowById(binding: D1Database, id: string): Promise<BrandRow | null> {
  return (await db(binding).select(columns).from(brands).where(eq(brands.id, id)).get()) ?? null;
}

export async function insertBrandRow(
  binding: D1Database,
  row: { id: string; name: string; name_key: string; now: string },
): Promise<void> {
  await db(binding)
    .insert(brands)
    .values({
      id: row.id,
      name: row.name,
      name_key: row.name_key,
      created_at: row.now,
      updated_at: row.now,
    })
    .run();
}

export async function updateBrandRowName(
  binding: D1Database,
  row: { id: string; name: string; name_key: string; now: string },
): Promise<void> {
  await db(binding)
    .update(brands)
    .set({ name: row.name, name_key: row.name_key, updated_at: row.now })
    .where(eq(brands.id, row.id))
    .run();
}

/**
 * Whether an error is the unique index on `name_key` refusing a duplicate (two creations or
 * renames racing). Drizzle wraps D1's error; its message is in the chain.
 */
export function isDuplicateKeyError(err: unknown): boolean {
  for (let e: unknown = err; e instanceof Error; e = e.cause) {
    if (/UNIQUE constraint failed: brands\.name_key/.test(e.message)) return true;
  }
  return false;
}

/** Brands with their part count, ordered like `listBrandRows`. */
export async function listBrandRowsWithCounts(
  binding: D1Database,
): Promise<(BrandRow & { parts: number })[]> {
  return db(binding)
    .select({ ...columns, parts: count(parts.id) })
    .from(brands)
    .leftJoin(parts, eq(parts.brand_id, brands.id))
    .groupBy(brands.id)
    .orderBy(asc(brands.name_key), asc(brands.id));
}

export async function countPartsOfBrand(binding: D1Database, id: string): Promise<number> {
  const row = await db(binding)
    .select({ n: count() })
    .from(parts)
    .where(eq(parts.brand_id, id))
    .get();
  return row?.n ?? 0;
}

/** Deletes a brand; D1's foreign key refuses it if a part points at it. True if a row went. */
export async function deleteBrandRow(binding: D1Database, id: string): Promise<boolean> {
  const res = await db(binding).delete(brands).where(eq(brands.id, id)).run();
  return (res.meta.changes ?? 0) > 0;
}

/** Whether an error is a foreign key refusal (a part still points at the brand). */
export function isForeignKeyError(err: unknown): boolean {
  for (let e: unknown = err; e instanceof Error; e = e.cause) {
    if (/FOREIGN KEY constraint failed/.test(e.message)) return true;
  }
  return false;
}
