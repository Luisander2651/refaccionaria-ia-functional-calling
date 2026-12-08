import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { InvalidPrice, PartAnswer, PartDetail, PartError, PartList } from '../../../shared/parts';
import { createApp } from '../app';
import type { Env } from '../env';
import { createBrand } from '../services/brands';
import { createLocalEnv } from '../testing/localEnv';
import { adminSession } from '../testing/session';

// Spec 008: CA-1 (admin only), CA-2 (list), CA-3/CA-4 (answers), CA-7 (no delete), CA-8 (detail).
let env: Env;
let dispose: () => Promise<void>;
let cookie: string;
let celorio: string;
let lenin: string;
const app = createApp();
const ORIGIN = 'http://localhost';

beforeAll(async () => {
  ({ env, dispose } = await createLocalEnv());
  ({ cookie } = await adminSession(env));
  const a = await createBrand(env, 'Celorio');
  const b = await createBrand(env, 'Lenin');
  if (a.kind !== 'ok' || b.kind !== 'ok') throw new Error('setup');
  celorio = a.brand.id;
  lenin = b.brand.id;
});
afterAll(() => dispose());

let ip = 0;
function call(
  method: string,
  path: string,
  body?: unknown,
  opts: { cookie?: string | null; origin?: string } = {},
) {
  const headers: Record<string, string> = {
    Origin: opts.origin ?? ORIGIN,
    'Content-Type': 'application/json',
    'CF-Connecting-IP': `203.0.113.${++ip % 250}`,
  };
  const c = opts.cookie === undefined ? cookie : opts.cookie;
  if (c) headers.Cookie = c;
  return app.request(
    `/api/admin/parts${path}`,
    { method, headers, body: body === undefined ? undefined : JSON.stringify(body) },
    env,
  );
}
const create = async (
  name: string,
  brandId = celorio,
  extra: Record<string, number> = { buyCents: 100_000, marginBp: 3500 },
) => {
  const res = await call('POST', '', { name, brandId, ...extra });
  expect(res.status).toBe(201);
  return PartAnswer.parse(await res.json()).part;
};

test('CA-1: every route needs a session; mutating ones need the same Origin', async () => {
  const id = crypto.randomUUID();
  for (const [m, p] of [
    ['GET', ''],
    ['GET', `/${id}`],
    ['POST', ''],
    ['PATCH', `/${id}`],
    ['POST', `/${id}/deactivate`],
    ['POST', `/${id}/reactivate`],
  ] as const) {
    expect({ m, p, s: (await call(m, p, {}, { cookie: null })).status }).toEqual({ m, p, s: 401 });
  }
  expect(
    (
      await call(
        'POST',
        '',
        { name: 'x', brandId: celorio, buyCents: 1, marginBp: 1 },
        { origin: 'https://evil.example' },
      )
    ).status,
  ).toBe(403);
});

describe('CA-3 / CA-4: create and edit answers', () => {
  test('create 201; invalid price 400 with reason; unknown brand 404; bad body 400', async () => {
    const p = await create('Rodillo de masa');
    expect(p.sellCents).toBe(135_000);
    const bad = await call('POST', '', {
      name: 'X',
      brandId: celorio,
      buyCents: 100,
      sellCents: 50,
    });
    expect(bad.status).toBe(400);
    expect(InvalidPrice.parse(await bad.json()).reason).toBe('sell_below_buy');
    const nb = await call('POST', '', {
      name: 'X',
      brandId: crypto.randomUUID(),
      buyCents: 100,
      marginBp: 1,
    });
    expect(nb.status).toBe(404);
    expect(PartError.parse(await nb.json()).error).toBe('brand_not_found');
    for (const b of [
      {},
      { name: 'X', brandId: 'nope', buyCents: 1, marginBp: 1 },
      { name: 'X', brandId: celorio, buyCents: 1.5, marginBp: 1 },
      { name: 'X', brandId: celorio, buyCents: 1, marginBp: 1, sellCentsComputed: 5 },
    ]) {
      expect((await call('POST', '', b)).status).toBe(400);
    }
  });
  test('PATCH: 200; stale 409; empty body 400; unknown 404', async () => {
    const p = await create('Banda');
    const ok = await call('PATCH', `/${p.id}`, {
      expectedUpdatedAt: p.updatedAt,
      name: 'Banda 3 m',
    });
    expect(ok.status).toBe(200);
    expect(PartAnswer.parse(await ok.json()).part.name).toBe('Banda 3 m');
    const stale = await call('PATCH', `/${p.id}`, { expectedUpdatedAt: p.updatedAt, name: 'Otra' });
    expect(stale.status).toBe(409);
    expect(PartError.parse(await stale.json()).error).toBe('stale');
    expect((await call('PATCH', `/${p.id}`, { expectedUpdatedAt: p.updatedAt })).status).toBe(400);
    expect(
      (
        await call('PATCH', `/${crypto.randomUUID()}`, {
          expectedUpdatedAt: p.updatedAt,
          name: 'x',
        })
      ).status,
    ).toBe(404);
    expect(
      (await call('PATCH', '/not-a-uuid', { expectedUpdatedAt: p.updatedAt, name: 'x' })).status,
    ).toBe(404);
  });
});

test('CA-7: deactivate/reactivate; already 409; no route deletes a part', async () => {
  const p = await create('Cortador');
  const off = await call('POST', `/${p.id}/deactivate`, { expectedUpdatedAt: p.updatedAt });
  expect(off.status).toBe(200);
  const offPart = PartAnswer.parse(await off.json()).part;
  expect(offPart.active).toBe(false);
  const again = await call('POST', `/${p.id}/deactivate`, { expectedUpdatedAt: offPart.updatedAt });
  expect(again.status).toBe(409);
  expect(PartError.parse(await again.json()).error).toBe('already');
  expect((await call('DELETE', `/${p.id}`)).status).toBe(404);
  expect(
    (await call('POST', `/${p.id}/reactivate`, { expectedUpdatedAt: offPart.updatedAt })).status,
  ).toBe(200);
});

test('CA-8: detail with the last 5 entries, newest first', async () => {
  let p = await create('Engrane');
  for (let i = 1; i <= 6; i++) {
    const r = await call('PATCH', `/${p.id}`, {
      expectedUpdatedAt: p.updatedAt,
      price: { buyCents: 100_000 + i * 100, marginBp: 3500 },
    });
    p = PartAnswer.parse(await r.json()).part;
  }
  const d = PartDetail.parse(await (await call('GET', `/${p.id}`)).json());
  expect(d.part.id).toBe(p.id);
  expect(d.history).toHaveLength(5);
  expect(d.history.every((e) => e.kind === 'price')).toBe(true);
  expect(d.history[0]?.newValue.buy_cents).toBe(100_600);
  expect((await call('GET', `/${crypto.randomUUID()}`)).status).toBe(404);
});

describe('CA-2: list', () => {
  test('filters, status default active, sort, pages, admin fields', async () => {
    const lp = await create('Rodillo 50%_x', lenin);
    await create('Rodillo 50 x', lenin);
    const all = PartList.parse(await (await call('GET', '?status=all')).json());
    expect(all.total).toBeGreaterThan(5);
    expect(all.parts[0]).toHaveProperty('buyCents');
    expect(all.parts[0]).toHaveProperty('marginBp');
    const byBrand = PartList.parse(await (await call('GET', `?brandId=${lenin}`)).json());
    expect(byBrand.parts.every((x) => x.brandName === 'Lenin')).toBe(true);
    const lit = PartList.parse(
      await (await call('GET', `?q=${encodeURIComponent('50%_')}`)).json(),
    );
    expect(lit.parts.map((x) => x.id)).toEqual([lp.id]);
    const active = PartList.parse(await (await call('GET', '')).json());
    expect(active.parts.every((x) => x.active)).toBe(true);
    const byName = PartList.parse(await (await call('GET', '?sort=name&status=all')).json());
    const names = byName.parts.map((x) => x.name.toLowerCase());
    expect(names).toEqual([...names].sort());
    const recent = PartList.parse(await (await call('GET', '?status=all')).json());
    const stamps = recent.parts.map((x) => x.updatedAt);
    expect(stamps).toEqual([...stamps].sort().reverse());
    for (const q of ['?status=x', '?sort=price', '?page=0', '?brandId=nope', '?limit=5']) {
      expect((await call('GET', q)).status).toBe(400);
    }
  });
  test('pages of 25', async () => {
    for (let i = 0; i < 26; i++) await create(`Pieza ${String(i).padStart(2, '0')}`);
    const p1 = PartList.parse(await (await call('GET', '?status=all')).json());
    expect(p1.parts).toHaveLength(25);
    expect(p1.pages).toBe(Math.ceil(p1.total / 25));
    const last = PartList.parse(await (await call('GET', `?status=all&page=${p1.pages}`)).json());
    expect(last.page).toBe(p1.pages);
    const beyond = PartList.parse(await (await call('GET', '?status=all&page=999')).json());
    expect(beyond.page).toBe(p1.pages);
  });
});
