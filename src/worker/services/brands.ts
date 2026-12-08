/**
 * Brand use cases (spec 005; decisions 005 and 030). Used by the brand screen (spec 007), parts
 * (spec 006) and proposals (specs 014, 019). Two names are the same brand when their keys are
 * equal (no capitals, accents or extra spaces).
 */
import { type Brand, BrandName, brandKey } from '../../../shared/brands';
import {
  type BrandRow,
  findBrandRowById,
  findBrandRowByKey,
  insertBrandRow,
  isDuplicateKeyError,
  listBrandRows,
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
