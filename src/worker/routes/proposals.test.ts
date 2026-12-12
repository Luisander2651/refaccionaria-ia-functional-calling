import { afterAll, beforeAll, expect, test } from 'bun:test';
import { ReviewList } from '../../../shared/proposals';
import { createApp } from '../app';
import type { Env } from '../env';
import { createBrand } from '../services/brands';
import { proposeNewProducts, proposePriceChanges } from '../services/proposals';
import { createLocalEnv } from '../testing/localEnv';
import { adminSession, insertTestPart } from '../testing/session';

// Spec 014: /api/admin/proposals and /api/admin/proposal-batches (CA-1, CA-9).

let env: Env;
let dispose: () => Promise<void>;
let cookie = '';
let adminId = '';
let partId = '';
let proposalId = '';
let batchId = '';
const app = createApp();
const ORIGIN = 'http://localhost';

beforeAll(async () => {
  ({ env, dispose } = await createLocalEnv());
  ({ cookie, adminId } = await adminSession(env));
  const b = await createBrand(env, 'Toledo');
  if (b.kind !== 'ok') throw new Error('setup');
  partId = await insertTestPart(env, b.brand.id, 'Opresor <b>Allem</b>');
  const out = await proposePriceChanges(env, adminId, {
    origen: '<script>nota</script>',
    lineas: [{ id: partId, precio: 'venta', porcentaje: 10, motivo: '<i>sube</i>' }],
  });
  if (out.kind !== 'ok' || !out.value.lote) throw new Error('setup');
  batchId = out.value.lote;
  proposalId = out.value.creadas[0]?.propuesta as string;
}, 30_000);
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
    `/api/admin${path}`,
    { method, headers, body: body === undefined ? undefined : JSON.stringify(body) },
    env,
  );
}

test('CA-1: the list and the count, with Claude text as data', async () => {
  const res = await call('GET', '/proposals');
  expect(res.status).toBe(200);
  expect(res.headers.get('Cache-Control')).toBe('no-store');
  const list = ReviewList.parse(await res.json());
  const batch = list.batches.find((b) => b.id === batchId);
  expect(batch?.origin).toBe('<script>nota</script>');
  expect(batch?.rows[0]).toMatchObject({
    id: proposalId,
    reason: '<i>sube</i>',
    partName: 'Opresor <b>Allem</b>',
  });
  const count = await call('GET', '/proposals/count');
  expect(await count.json()).toEqual({ pending: list.pending });
});

test('CA-9: no session → 401; another Origin → 403; extra fields and bad ids → 400', async () => {
  for (const [m, p] of [
    ['GET', '/proposals'],
    ['GET', '/proposals/count'],
    ['POST', `/proposals/${proposalId}/approve`],
    ['POST', `/proposals/${proposalId}/reject`],
    ['POST', `/proposal-batches/${batchId}/approve`],
    ['POST', `/proposal-batches/${batchId}/reject`],
  ] as const) {
    expect((await call(m, p, m === 'POST' ? {} : undefined, { cookie: null })).status).toBe(401);
  }
  expect(
    (await call('POST', `/proposals/${proposalId}/approve`, {}, { origin: 'https://evil.example' }))
      .status,
  ).toBe(403);
  for (const body of [
    { buyCents: 1 },
    { marginBp: 1 },
    { adminId },
    { sellCents: -5 },
    { sellCents: 1.5 },
  ]) {
    expect((await call('POST', `/proposals/${proposalId}/approve`, body)).status).toBe(400);
  }
  expect((await call('POST', `/proposals/${proposalId}/reject`, { x: 1 })).status).toBe(400);
  expect((await call('POST', '/proposals/not-a-uuid/approve', {})).status).toBe(400);
  expect(
    (await call('POST', `/proposal-batches/${batchId}/approve`, { sellCents: { x: 1 } })).status,
  ).toBe(400);
  expect((await call('POST', `/proposals/${crypto.randomUUID()}/approve`, {})).status).toBe(404);
  expect((await call('POST', `/proposal-batches/${crypto.randomUUID()}/reject`, {})).status).toBe(
    404,
  );
});

test('CA-3 / CA-7: invalid typed price is 400 with its reason; approving twice is 409 already', async () => {
  const low = await call('POST', `/proposals/${proposalId}/approve`, { sellCents: 1 });
  expect(low.status).toBe(400);
  expect(await low.json()).toEqual({ error: 'invalid_price', reason: 'sell_below_buy' });
  const ok = await call('POST', `/proposals/${proposalId}/approve`, {});
  expect(ok.status).toBe(200);
  expect(await ok.json()).toEqual({ state: 'approved', changed: true });
  const again = await call('POST', `/proposals/${proposalId}/approve`, {});
  expect(again.status).toBe(409);
  expect(await again.json()).toEqual({ error: 'already', state: 'approved' });
  const batch = await call('POST', `/proposal-batches/${batchId}/approve`, {});
  expect(await batch.json()).toEqual({ approved: 0, unchanged: 0, left: [] });
});

test('spec 029 CA-8: new-product approvals refuse fields the client must not set', async () => {
  const out = await proposeNewProducts(env, adminId, {
    origen: 'x',
    productos: [{ nombre: 'Resorte 029', compra: 10, marca: 'Toledo', motivo: 'm' }],
  });
  if (out.kind !== 'ok') throw new Error('setup');
  const id = out.value.creadas[0]?.propuesta as string;
  for (const body of [
    { marginBp: 3000, name: 'Otro' },
    { marginBp: 3000, buyCents: 1 },
    { marginBp: 3000, partId: crypto.randomUUID() },
    { marginBp: 3000, sellCents: 2000 },
  ]) {
    expect((await call('POST', `/proposals/${id}/approve`, body)).status).toBe(400);
  }
  expect((await call('POST', `/proposals/${id}/approve`, {})).status).toBe(400);
  const ok = await call('POST', `/proposals/${id}/approve`, { marginBp: 3000 });
  expect(ok.status).toBe(200);
  const body = (await ok.json()) as { partId?: string };
  expect(body.partId).toMatch(/^[0-9a-f-]{36}$/);
});
