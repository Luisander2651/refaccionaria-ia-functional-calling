/** Data access for brands (spec 005, decision 030), through Drizzle (decision 024; A-1, S-06). */
import { asc, eq } from 'drizzle-orm';
import { db } from './client';
import { brands } from './schema';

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
