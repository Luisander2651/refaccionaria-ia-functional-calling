import { afterAll, afterEach, beforeAll, describe, expect, test } from 'bun:test';
import type { Env } from '../env';
import { createLocalEnv } from '../testing/localEnv';
import { adminSession } from '../testing/session';
import type { Session } from './auth';
import { createBrand, renameBrand } from './brands';
import {
  CATALOG_MAX_AGE_MS,
  getCatalogPart,
  listCatalogBrands,
  searchCatalog,
  setCatalogClock,
} from './catalog';
import { createPart, setPartActive, updatePart } from './parts';

// Spec 024 (decision 040): CA-2 to CA-6. The catalog's own results are spec 009/010's tests.
let base: Env;
let dispose: () => Promise<void>;
let session: Session;
let celorio: string;

beforeAll(async () => {
  ({ env: base, dispose } = await createLocalEnv());
  const s = await adminSession(base);
  session = { adminId: s.adminId, email: 'admin@example.com', tokenHash: 'x' };
  const b = await createBrand(base, 'Celorio');
  if (b.kind !== 'ok') throw new Error('setup');
  celorio = b.brand.id;
}, 60_000);
afterAll(() => dispose());
afterEach(() => setCatalogClock());

/**
 * A fresh view of the same D1 (so a fresh cache: one copy per binding) that records the SQL it
 * runs, both single statements and batches.
 */
function watched() {
  const sql: string[] = [];
  const target = base.DB;
  const DB = new Proxy(target, {
    get(t, prop) {
      if (prop === 'prepare') {
        return (query: string) => {
          sql.push(query);
          return t.prepare(query);
        };
      }
      const v = Reflect.get(t, prop);
      return typeof v === 'function' ? v.bind(t) : v;
    },
  });
  const env: Env = { ...base, DB };
  const loads = () => sql.filter((q) => q.includes('"search_key"') && q.includes('join')).length;
  return { env, sql, loads };
}

async function newPart(name: string) {
  const r = await createPart(base, session, {
    name,
    brandId: celorio,
    buyCents: 100_00,
    marginBp: 3500,
  });
  if (r.kind !== 'ok') throw new Error(r.kind);
  return r.part;
}

describe('CA-2: no change, no reload', () => {
  test('20 reads after the first load only ask the version', async () => {
    const part = await newPart('Rodillo de masa');
    const w = watched();
    await searchCatalog(w.env, {});
    expect(w.loads()).toBe(1);
    const afterLoad = w.sql.length;
    for (let i = 0; i < 20; i++) {
      if (i % 3 === 0) await searchCatalog(w.env, { q: 'rodillo' });
      else if (i % 3 === 1) await listCatalogBrands(w.env);
      else await getCatalogPart(w.env, part.id);
    }
    expect(w.loads()).toBe(1);
    const later = w.sql.slice(afterLoad);
    expect(later.length).toBeGreaterThanOrEqual(40);
    expect(later.every((q) => q.includes('max('))).toBe(true);
  });
});

describe('CA-3: a change shows on the next request', () => {
  test('create, rename, price, deactivate, reactivate and brand rename', async () => {
    const w = watched();
    const names = async (q: string) =>
      (await searchCatalog(w.env, { q })).parts.map(
        (p) => `${p.name}|${p.brandName}|${p.sellCents}`,
      );

    const p = await newPart('Cámara de gas');
    expect(await names('camara')).toEqual(['Cámara de gas|Celorio|13500']);

    const renamed = await updatePart(base, session, p.id, {
      expectedUpdatedAt: p.updatedAt,
      name: 'Cámara de combustión',
    });
    if (renamed.kind !== 'ok') throw new Error(renamed.kind);
    expect(await names('camara')).toEqual(['Cámara de combustión|Celorio|13500']);

    const priced = await updatePart(base, session, p.id, {
      expectedUpdatedAt: renamed.part.updatedAt,
      price: { buyCents: 200_00, marginBp: 3500 },
    });
    if (priced.kind !== 'ok') throw new Error(priced.kind);
    expect(await names('camara')).toEqual(['Cámara de combustión|Celorio|27000']);

    const off = await setPartActive(base, session, p.id, false, priced.part.updatedAt);
    if (off.kind !== 'ok') throw new Error(off.kind);
    expect(await names('camara')).toEqual([]);
    expect(await getCatalogPart(w.env, p.id)).toBeNull();

    const on = await setPartActive(base, session, p.id, true, off.part.updatedAt);
    if (on.kind !== 'ok') throw new Error(on.kind);
    expect(await names('camara')).toEqual(['Cámara de combustión|Celorio|27000']);

    const brand = await renameBrand(base, celorio, 'Celorio Hermanos');
    expect(brand.kind).toBe('ok');
    expect(await names('camara')).toEqual(['Cámara de combustión|Celorio Hermanos|27000']);
    expect((await listCatalogBrands(w.env)).brands.map((b) => b.name)).toContain(
      'Celorio Hermanos',
    );
  });
});

describe('CA-4: 60 s safety reload', () => {
  test('without a version change, reloads once the copy is 60 s old', async () => {
    let now = 1_000_000;
    setCatalogClock(() => now);
    const w = watched();
    await searchCatalog(w.env, {});
    now += CATALOG_MAX_AGE_MS - 1;
    await searchCatalog(w.env, {});
    expect(w.loads()).toBe(1);
    now += 1;
    await searchCatalog(w.env, {});
    expect(w.loads()).toBe(2);
    await searchCatalog(w.env, {});
    expect(w.loads()).toBe(2);
  });
});

describe('CA-5: requests at the same time load on their own', () => {
  test('both answer; the next request uses the kept copy', async () => {
    const w = watched();
    const [a, b] = await Promise.all([searchCatalog(w.env, {}), searchCatalog(w.env, {})]);
    expect(a).toEqual(b);
    expect(w.loads()).toBe(2);
    await searchCatalog(w.env, {});
    expect(w.loads()).toBe(2);
  });
});

describe('CA-6: the version reads indexes, not the tables', () => {
  const plans = {
    parts: 'EXPLAIN QUERY PLAN SELECT max(updated_at) FROM parts',
    brands: 'EXPLAIN QUERY PLAN SELECT max(updated_at) FROM brands',
  } as const;

  test.each([
    ['parts', 'parts_updated_at'],
    ['brands', 'brands_updated_at'],
  ] as const)('max(updated_at) of %s uses %s', async (table, index) => {
    const plan = await base.DB.prepare(plans[table]).all<{ detail: string }>();
    const detail = plan.results.map((r) => r.detail).join(' / ');
    expect(detail).toContain(index);
    expect(detail).not.toMatch(/^SCAN \w+$/);
  });
});
