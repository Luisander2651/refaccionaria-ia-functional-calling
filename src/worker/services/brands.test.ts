import { afterAll, beforeAll, expect, test } from 'bun:test';
import { isDuplicateKeyError } from '../db/brands';
import { db } from '../db/client';
import { brands } from '../db/schema';
import type { Env } from '../env';
import { createLocalEnv } from '../testing/localEnv';
import { createBrand, findBrandByName, getBrand, listBrands, renameBrand } from './brands';

// Spec 005 (decision 030).
let env: Env;
let dispose: () => Promise<void>;
beforeAll(async () => {
  ({ env, dispose } = await createLocalEnv());
});
afterAll(() => dispose());

test('CA-3: create stores the tidied name; refuses empty, too long and duplicates', async () => {
  const lenin = await createBrand(env, '  Lenin  ');
  expect(lenin.kind).toBe('ok');
  if (lenin.kind !== 'ok') return;
  expect(lenin.brand.name).toBe('Lenin');

  for (const same of ['lenin', 'LENÍN', ' Lenín ']) {
    const dup = await createBrand(env, same);
    expect(dup).toEqual({ kind: 'duplicate', brand: lenin.brand });
  }
  expect(await createBrand(env, '   ')).toEqual({ kind: 'invalid' });
  expect(await createBrand(env, 'x'.repeat(61))).toEqual({ kind: 'invalid' });
});

test('CA-1 / CA-3: the unique index refuses a duplicate key even past the service', async () => {
  await createBrand(env, 'Verdugo');
  const now = new Date().toISOString();
  await expect(
    db(env.DB)
      .insert(brands)
      .values({
        id: crypto.randomUUID(),
        name: 'verdugo',
        name_key: 'verdugo',
        created_at: now,
        updated_at: now,
      })
      .run(),
  ).rejects.toThrow();
  // The race path of createBrand/renameBrand recognizes exactly this D1 error.
  const err = await db(env.DB)
    .insert(brands)
    .values({
      id: crypto.randomUUID(),
      name: 'v',
      name_key: 'verdugo',
      created_at: now,
      updated_at: now,
    })
    .run()
    .catch((e: unknown) => e);
  expect(isDuplicateKeyError(err)).toBe(true);
  expect(isDuplicateKeyError(new Error('something else'))).toBe(false);
});

test('CA-3: two creations racing with the same key: one ok, one duplicate', async () => {
  const [a, b] = await Promise.all([createBrand(env, 'Celorio'), createBrand(env, 'CELORIO')]);
  const kinds = [a.kind, b.kind].sort();
  expect(kinds).toEqual(['duplicate', 'ok']);
  expect((await listBrands(env)).filter((x) => x.name.toLowerCase() === 'celorio')).toHaveLength(1);
});

test('CA-4: rename follows the rules; same key with another spelling is allowed', async () => {
  const r = await createBrand(env, 'Tortimaq');
  if (r.kind !== 'ok') throw new Error('setup');
  const id = r.brand.id;
  expect(await renameBrand(env, id, 'TortiMaq')).toEqual({
    kind: 'ok',
    brand: { id, name: 'TortiMaq' },
  });
  expect((await renameBrand(env, id, 'lenín')).kind).toBe('duplicate');
  expect(await renameBrand(env, id, '')).toEqual({ kind: 'invalid' });
  expect(await renameBrand(env, crypto.randomUUID(), 'Nueva')).toEqual({ kind: 'not_found' });
  expect(await renameBrand(env, id, 'Tortimaq Industrial')).toEqual({
    kind: 'ok',
    brand: { id, name: 'Tortimaq Industrial' },
  });
  expect(await findBrandByName(env, 'tortimaq')).toBeNull();
});

test('CA-5: list ordered by key; find by name ignoring accents; get by id', async () => {
  const names = (await listBrands(env)).map((b) => b.name);
  expect(names).toEqual(
    [...names].sort((x, y) => x.localeCompare(y, 'es', { sensitivity: 'base' })),
  );
  const found = await findBrandByName(env, 'lenín');
  expect(found?.name).toBe('Lenin');
  expect(await getBrand(env, found?.id as string)).toEqual(found);
  expect(await getBrand(env, crypto.randomUUID())).toBeNull();
  expect(await findBrandByName(env, 'No existe')).toBeNull();
});

test('spec 007 CA-3: deleteBrand: ok, in_use, not_found; the FK refusal maps to in_use', async () => {
  const { deleteBrand } = await import('./brands');
  const { insertTestPart } = await import('../testing/session');
  const { deleteBrandRow, isForeignKeyError } = await import('../db/brands');
  const a = await createBrand(env, 'Para borrar');
  const b = await createBrand(env, 'Con pieza');
  if (a.kind !== 'ok' || b.kind !== 'ok') throw new Error('setup');
  expect(await deleteBrand(env, a.brand.id)).toEqual({ kind: 'ok' });
  expect(await deleteBrand(env, a.brand.id)).toEqual({ kind: 'not_found' });
  await insertTestPart(env, b.brand.id);
  expect(await deleteBrand(env, b.brand.id)).toEqual({ kind: 'in_use', parts: 1 });
  // What happens when a part slips in between the count and the delete:
  const err = await deleteBrandRow(env.DB, b.brand.id).catch((e: unknown) => e);
  expect(isForeignKeyError(err)).toBe(true);
});
