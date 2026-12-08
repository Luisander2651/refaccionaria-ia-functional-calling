/**
 * Brand use cases (spec 005; decisions 005 and 030). Used by the brand screen (spec 007), parts
 * (spec 006) and proposals (specs 014, 019). Two names are the same brand when their keys are
 * equal (no capitals, accents or extra spaces).
 */
import { type Brand, BrandName, type BrandWithCount, brandKey } from '../../../shared/brands';
import {
  type BrandRow,
  countPartsOfBrand,
  deleteBrandRow,
  findBrandRowById,
  findBrandRowByKey,
  insertBrandRow,
  isDuplicateKeyError,
  isForeignKeyError,
  listBrandRows,
  listBrandRowsWithCounts,
  updateBrandRowName,
} from '../db/brands';
import type { Env } from '../env';

export type BrandResult =
  | { kind: 'ok'; brand: Brand }
  | { kind: 'invalid' }
  | { kind: 'duplicate'; brand: Brand }
  | { kind: 'not_found' };

const toBrand = (row: BrandRow): Brand => ({ id: row.id, name: row.name });

export async function listBrands(env: Env): Promise<Brand[]> {
  return (await listBrandRows(env.DB)).map(toBrand);
}

export async function getBrand(env: Env, id: string): Promise<Brand | null> {
  const row = await findBrandRowById(env.DB, id);
  return row ? toBrand(row) : null;
}

/** Finds a brand by name ignoring capitals, accents and spaces ("lenín" finds "Lenin"). */
export async function findBrandByName(env: Env, name: string): Promise<Brand | null> {
  const row = await findBrandRowByKey(env.DB, brandKey(name));
  return row ? toBrand(row) : null;
}

/** The existing brand that holds a key, as a `duplicate` answer (or `invalid` if it vanished). */
async function duplicateOf(env: Env, key: string): Promise<BrandResult> {
  const row = await findBrandRowByKey(env.DB, key);
  return row ? { kind: 'duplicate', brand: toBrand(row) } : { kind: 'invalid' };
}

export async function createBrand(env: Env, input: string, now = new Date()): Promise<BrandResult> {
  const parsed = BrandName.safeParse(input);
  if (!parsed.success) return { kind: 'invalid' };
  const name = parsed.data;
  const key = brandKey(name);
  const existing = await findBrandRowByKey(env.DB, key);
  if (existing) return { kind: 'duplicate', brand: toBrand(existing) };
  const id = crypto.randomUUID();
  try {
    await insertBrandRow(env.DB, { id, name, name_key: key, now: now.toISOString() });
  } catch (err) {
    // Another creation with the same key got in between: the unique index refused this one.
    if (isDuplicateKeyError(err)) return duplicateOf(env, key);
    throw err;
  }
  return { kind: 'ok', brand: { id, name } };
}

export async function renameBrand(
  env: Env,
  id: string,
  input: string,
  now = new Date(),
): Promise<BrandResult> {
  const parsed = BrandName.safeParse(input);
  if (!parsed.success) return { kind: 'invalid' };
  const current = await findBrandRowById(env.DB, id);
  if (!current) return { kind: 'not_found' };
  const name = parsed.data;
  const key = brandKey(name);
  if (key !== current.name_key) {
    const other = await findBrandRowByKey(env.DB, key);
    if (other) return { kind: 'duplicate', brand: toBrand(other) };
  }
  try {
    await updateBrandRowName(env.DB, { id, name, name_key: key, now: now.toISOString() });
  } catch (err) {
    if (isDuplicateKeyError(err)) return duplicateOf(env, key);
    throw err;
  }
  return { kind: 'ok', brand: { id, name } };
}

/** Brands with their part count, for the "Marcas" screen (spec 007). */
export async function listBrandsWithCounts(env: Env): Promise<BrandWithCount[]> {
  return (await listBrandRowsWithCounts(env.DB)).map((r) => ({
    id: r.id,
    name: r.name,
    parts: r.parts,
  }));
}

export type DeleteBrandResult =
  | { kind: 'ok' }
  | { kind: 'not_found' }
  | { kind: 'in_use'; parts: number };

/**
 * Deletes a brand without parts (`funcionamiento.md` §5). If a part is added between the count
 * and the delete, D1's foreign key refuses the delete and the answer is still `in_use`.
 */
export async function deleteBrand(env: Env, id: string): Promise<DeleteBrandResult> {
  if (!(await findBrandRowById(env.DB, id))) return { kind: 'not_found' };
  const n = await countPartsOfBrand(env.DB, id);
  if (n > 0) return { kind: 'in_use', parts: n };
  try {
    return (await deleteBrandRow(env.DB, id)) ? { kind: 'ok' } : { kind: 'not_found' };
  } catch (err) {
    if (isForeignKeyError(err)) {
      return { kind: 'in_use', parts: Math.max(1, await countPartsOfBrand(env.DB, id)) };
    }
    throw err;
  }
}
