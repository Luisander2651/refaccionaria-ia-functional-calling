import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { brandKey } from '../../../shared/brands';
import { CatalogBrandList, CatalogPartList } from '../../../shared/catalog';
import { createApp } from '../app';
import { insertBrandRow } from '../db/brands';
import { CATALOG_MAX_AGE_MS, setCatalogClock } from '../services/catalog';
import type { Env } from '../env';
import { createLocalEnv, splitStatements } from '../testing/localEnv';
import { insertTestPart } from '../testing/session';

// Spec 009: CA-1 to CA-8 against a local D1 with every migration.
let env: Env;
let dispose: () => Promise<void>;
const app = createApp();
const brand: Record<string, string> = {};

async function addBrand(name: string) {
  const id = crypto.randomUUID();
  await insertBrandRow(env.DB, {
    id,
    name,
    name_key: brandKey(name),
    now: new Date().toISOString(),
  });
  brand[name] = id;
  return id;
}

let ip = 0;
function get(path: string, method = 'GET') {
  return app.request(
    `/api/catalog${path}`,
    {
      method,
      headers: { 'CF-Connecting-IP': `203.0.113.${++ip % 250}`, Origin: 'http://localhost' },
    },
    env,
  );
}
async function parts(query = '') {
  const res = await get(`/parts${query}`);
  expect(res.status).toBe(200);
  return CatalogPartList.parse(await res.json());
}
const names = (l: { parts: { name: string }[] }) => l.parts.map((p) => p.name);

beforeAll(async () => {
  ({ env, dispose } = await createLocalEnv());
  const celorio = await addBrand('Celorio');
  const verdugo = await addBrand('Verdugo');
  const lenin = await addBrand('Lenin');
  await addBrand('Vacía');
  await insertTestPart(env, celorio, 'Cámara de gas', { sellCents: 1_850_00 });
  await insertTestPart(env, celorio, 'Rodillo de masa 8"');
  await insertTestPart(env, verdugo, 'Motorreductor 1/2 HP');
  await insertTestPart(env, verdugo, 'Banda 100% lona_3m');
  await insertTestPart(env, lenin, 'Termopar oculto', { active: false });
}, 60_000);
afterAll(() => {
  setCatalogClock();
  return dispose();
});

test('CA-1: without filters, only active parts sorted by name, with totals', async () => {
  const l = await parts();
  expect(names(l)).toEqual([
    'Banda 100% lona_3m',
    'Cámara de gas',
    'Motorreductor 1/2 HP',
    'Rodillo de masa 8"',
  ]);
  expect(l).toMatchObject({ total: 4, page: 1, pages: 1 });
});

describe('CA-2: search ignores capitals and accents; every word must match', () => {
  test.each([['camara'], ['CÁMARA'], ['cámara GAS']])('%s finds "Cámara de gas"', async (q) => {
    expect(names(await parts(`?q=${encodeURIComponent(q)}`))).toEqual(['Cámara de gas']);
  });

  test('words in any order', async () => {
    expect(names(await parts('?q=masa%20rodillo'))).toEqual(['Rodillo de masa 8"']);
  });

  test('a word that matches nothing empties the result', async () => {
    expect(await parts('?q=rodillo%20xyz')).toMatchObject({ parts: [], total: 0, pages: 1 });
  });
});

test('CA-3: every part has exactly id, name, brandName and sellCents', async () => {
  const res = await get('/parts');
  const body = (await res.json()) as { parts: Record<string, unknown>[] };
  expect(body.parts.length).toBeGreaterThan(0);
  for (const p of body.parts) {
    expect(Object.keys(p).sort()).toEqual(['brandName', 'id', 'name', 'sellCents']);
  }
  const camara = body.parts.find((p) => p.name === 'Cámara de gas');
  expect(camara).toMatchObject({ brandName: 'Celorio', sellCents: 1_850_00 });
  const text = JSON.stringify(body);
  for (const word of ['buy', 'margin', 'active', 'updated', 'brandId', 'search']) {
    expect(text).not.toContain(word);
  }
});

test('CA-4: public, GET only, behind the /api rate limit', async () => {
  expect((await get('/parts')).status).toBe(200);
  expect((await get('/brands')).status).toBe(200);
  for (const m of ['POST', 'PUT', 'PATCH', 'DELETE']) {
    for (const p of ['/parts', '/brands']) expect((await get(p, m)).status).toBe(404);
  }
  // The catalog limit (spec 023, decision 038) runs before the route: a refused request never reaches it.
  const limited = await app.request(
    '/api/catalog/parts',
    { headers: { 'CF-Connecting-IP': '203.0.113.251' } },
    { ...env, RATE_LIMIT_CATALOG: { limit: async () => ({ success: false }) } } as unknown as Env,
  );
  expect(limited.status).toBe(429);
});

describe('CA-5: wildcards are literal; queries out of contract are 400', () => {
  test('% and _ match only themselves', async () => {
    expect(names(await parts('?q=100%25'))).toEqual(['Banda 100% lona_3m']);
    expect(names(await parts('?q=lona_3'))).toEqual(['Banda 100% lona_3m']);
    expect(await parts('?q=%25%25%25')).toMatchObject({ total: 0 });
    expect(await parts('?q=_')).toMatchObject({ total: 1 });
    expect(await parts('?q=%5C')).toMatchObject({ total: 0 });
  });

  test("S-06: ' OR 1=1 -- is searched as text", async () => {
    expect(await parts(`?q=${encodeURIComponent("' OR 1=1 --")}`)).toMatchObject({ total: 0 });
  });

  test.each([
    [`?q=${'x'.repeat(101)}`],
    ['?q=a%20b%20c%20d%20e%20f%20g%20h%20i'],
    ['?sort=name'],
    ['?brandId=not-a-uuid'],
    ['?page=0'],
  ])('%s → 400 invalid_request', async (query) => {
    const res = await get(`/parts${query}`);
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'invalid_request' });
  });
});

describe('CA-6: brand filter, alone or with a search', () => {
  test('only active parts of the brand', async () => {
    expect(names(await parts(`?brandId=${brand.Celorio}`))).toEqual([
      'Cámara de gas',
      'Rodillo de masa 8"',
    ]);
    expect(await parts(`?brandId=${brand.Lenin}`)).toMatchObject({ total: 0 });
  });

  test('combined with q', async () => {
    expect(names(await parts(`?brandId=${brand.Celorio}&q=gas`))).toEqual(['Cámara de gas']);
    expect(await parts(`?brandId=${brand.Verdugo}&q=gas`)).toMatchObject({ total: 0 });
  });

  test('an unknown brand is an empty list, not 404', async () => {
    expect(await parts(`?brandId=${crypto.randomUUID()}`)).toMatchObject({ parts: [], total: 0 });
  });
});

test('CA-7: only brands with active parts, by name, only id and name', async () => {
  const res = await get('/brands');
  const raw = (await res.json()) as { brands: Record<string, unknown>[] };
  const list = CatalogBrandList.parse(raw);
  expect(list.brands.map((b) => b.name)).toEqual(['Celorio', 'Verdugo']);
  for (const b of raw.brands) expect(Object.keys(b).sort()).toEqual(['id', 'name']);
});

test('CA-1: 24 per page; a page past the last is empty with the real totals', async () => {
  const many = await addBrand('Muchas');
  for (let i = 0; i < 26; i++) {
    await insertTestPart(env, many, `Pieza ${String(i).padStart(2, '0')}`);
  }
  const p1 = await parts(`?brandId=${many}`);
  expect(p1).toMatchObject({ total: 26, page: 1, pages: 2 });
  expect(p1.parts).toHaveLength(24);
  const p2 = await parts(`?brandId=${many}&page=2`);
  expect(names(p2)).toEqual(['Pieza 24', 'Pieza 25']);
  expect(await parts(`?brandId=${many}&page=3`)).toMatchObject({ parts: [], total: 26, pages: 2 });
});

test('CA-8: the migration backfills the key of parts that already exist', async () => {
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  await env.DB.prepare(
    `INSERT INTO parts (id, name, brand_id, buy_cents, margin_bp, sell_cents, created_at, updated_at)
     VALUES (?, 'ÉMBOLO DE PIÑÓN Último', ?, 100, 0, 100, ?, ?)`,
  )
    .bind(id, brand.Celorio, now, now)
    .run();
  expect(await parts('?q=embolo')).toMatchObject({ total: 0 });
  const sql = readFileSync(
    resolve(import.meta.dirname, '../../../migrations/20261209191156_parts_search_key.sql'),
    'utf8',
  );
  const backfill = splitStatements(sql).find((s) => s.startsWith('UPDATE'));
  expect(backfill).toBeDefined();
  await env.DB.prepare(backfill as string).run();
  // Raw SQL doesn't stamp updated_at: the cache (spec 024) sees it at its 60 s safety reload.
  setCatalogClock(() => Date.now() + CATALOG_MAX_AGE_MS);
  expect(names(await parts('?q=embolo%20pinon%20ultimo'))).toEqual(['ÉMBOLO DE PIÑÓN Último']);
});

describe('spec 010: one part for the product page', () => {
  test('CA-1: an active part → exactly id, name, brandName, sellCents', async () => {
    const id = await insertTestPart(env, brand.Celorio as string, 'Rodillo <b>x</b>', {
      sellCents: 1_850_00,
    });
    const res = await get(`/parts/${id}`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { part: Record<string, unknown> };
    expect(Object.keys(body)).toEqual(['part']);
    expect(Object.keys(body.part).sort()).toEqual(['brandName', 'id', 'name', 'sellCents']);
    expect(body.part).toEqual({
      id,
      name: 'Rodillo <b>x</b>',
      brandName: 'Celorio',
      sellCents: 1_850_00,
    });
  });

  test('CA-2: inactive, unknown and malformed ids → the same 404; GET only', async () => {
    const hidden = await insertTestPart(env, brand.Celorio as string, 'Oculta', {
      active: false,
    });
    for (const id of [hidden, crypto.randomUUID(), 'not-a-uuid', "1' OR '1'='1"]) {
      const res = await get(`/parts/${encodeURIComponent(id)}`);
      expect(res.status).toBe(404);
      expect(await res.json()).toEqual({ error: 'not_found' });
    }
    const active = await insertTestPart(env, brand.Celorio as string, 'Visible');
    for (const m of ['POST', 'PUT', 'PATCH', 'DELETE']) {
      expect((await get(`/parts/${active}`, m)).status).toBe(404);
    }
  });
});
