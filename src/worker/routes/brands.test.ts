import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { Brand, BrandDuplicate, BrandInUse, BrandList } from '../../../shared/brands';
import { createApp } from '../app';
import type { Env } from '../env';
import { createLocalEnv } from '../testing/localEnv';
import { adminSession, insertTestPart } from '../testing/session';

// Spec 007: CA-1 (admin only, Origin), CA-2 (create and rename), CA-3 (delete).
let env: Env;
let dispose: () => Promise<void>;
let cookie: string;
const app = createApp();
const ORIGIN = 'http://localhost';

beforeAll(async () => {
  ({ env, dispose } = await createLocalEnv());
  ({ cookie } = await adminSession(env));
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
    'CF-Connecting-IP': `198.51.100.${++ip % 250}`,
  };
  const c = opts.cookie === undefined ? cookie : opts.cookie;
  if (c) headers.Cookie = c;
  return app.request(
    `/api/admin/brands${path}`,
    { method, headers, body: body === undefined ? undefined : JSON.stringify(body) },
    env,
  );
}
const create = async (name: string) => Brand.parse(await (await call('POST', '', { name })).json());

test('CA-1: every method needs a session; mutating ones need the same Origin', async () => {
  const id = crypto.randomUUID();
  for (const [m, p] of [
    ['GET', ''],
    ['POST', ''],
    ['PATCH', `/${id}`],
    ['DELETE', `/${id}`],
  ] as const) {
    expect((await call(m, p, { name: 'x' }, { cookie: null })).status).toBe(401);
  }
  expect(
    (await call('POST', '', { name: 'Ajena' }, { origin: 'https://evil.example' })).status,
  ).toBe(403);
  expect((await call('GET', '')).status).toBe(200);
});

describe('CA-2: create and rename', () => {
  test('create: 201 with the tidied name; duplicate 409 with the existing brand', async () => {
    const res = await call('POST', '', { name: '  Lenin  ' });
    expect(res.status).toBe(201);
    const lenin = Brand.parse(await res.json());
    expect(lenin.name).toBe('Lenin');
    const dup = await call('POST', '', { name: 'LENÍN' });
    expect(dup.status).toBe(409);
    expect(BrandDuplicate.parse(await dup.json())).toEqual({ error: 'duplicate', brand: lenin });
  });

  test('invalid bodies: 400', async () => {
    for (const body of [
      { name: '' },
      { name: '   ' },
      { name: 'x'.repeat(61) },
      {},
      { name: 5 },
      { name: 'a', extra: 1 },
    ]) {
      const res = await call('POST', '', body);
      expect({ body, status: res.status }).toEqual({ body, status: 400 });
    }
    const raw = await app.request(
      '/api/admin/brands',
      {
        method: 'POST',
        headers: { Origin: ORIGIN, Cookie: cookie, 'Content-Type': 'application/json' },
        body: 'not json',
      },
      env,
    );
    expect(raw.status).toBe(400);
  });

  test('rename: 200; same key with another spelling ok; duplicate 409; unknown or malformed id 404', async () => {
    const b = await create('Verdugo');
    const ok = await call('PATCH', `/${b.id}`, { name: 'VERDUGO' });
    expect(ok.status).toBe(200);
    expect(Brand.parse(await ok.json()).name).toBe('VERDUGO');
    expect((await call('PATCH', `/${b.id}`, { name: 'lenin' })).status).toBe(409);
    expect((await call('PATCH', `/${b.id}`, { name: '' })).status).toBe(400);
    expect((await call('PATCH', `/${crypto.randomUUID()}`, { name: 'Nueva' })).status).toBe(404);
    expect((await call('PATCH', '/not-a-uuid', { name: 'Nueva' })).status).toBe(404);
  });
});

describe('CA-3: delete', () => {
  test('without parts 204; with parts 409 with the count; unknown 404', async () => {
    const empty = await create('Sin piezas');
    expect((await call('DELETE', `/${empty.id}`)).status).toBe(204);
    expect((await call('DELETE', `/${empty.id}`)).status).toBe(404);

    const used = await create('Celorio');
    await insertTestPart(env, used.id, 'Rodillo');
    await insertTestPart(env, used.id, 'Banda');
    const res = await call('DELETE', `/${used.id}`);
    expect(res.status).toBe(409);
    expect(BrandInUse.parse(await res.json())).toEqual({ error: 'brand_in_use', parts: 2 });
    expect((await call('DELETE', '/not-a-uuid')).status).toBe(404);
  });

  test('the list shows each brand with its part count', async () => {
    const list = BrandList.parse(await (await call('GET', '')).json());
    const celorio = list.brands.find((b) => b.name === 'Celorio');
    expect(celorio?.parts).toBe(2);
    expect(list.brands.find((b) => b.name === 'Lenin')?.parts).toBe(0);
    const names = list.brands.map((b) => b.name.toLowerCase());
    expect(names).toEqual([...names].sort());
  });
});
