import { afterAll, beforeAll, expect, test } from 'bun:test';
import type { Env } from '../env';
import { insertTestAdmin } from '../testing/admins';
import { createLocalEnv } from '../testing/localEnv';
import {
  approveBatch,
  approveProposal,
  listReview,
  pendingCount,
  rejectProposal,
} from './approval';
import type { Session } from './auth';
import { createBrand } from './brands';
import { getCatalogPart } from './catalog';
import { proposeDeactivations, proposeNewProducts, proposePriceChanges } from './proposals';

// Spec 029: approving new products and deactivations (decisions 006, 012, 049, 053, 054).

let env: Env;
let dispose: () => Promise<void>;
let session: Session;
let toledo = '';

beforeAll(async () => {
  ({ env, dispose } = await createLocalEnv());
  const adminId = await insertTestAdmin(env, 'review-029@example.com', 'pw');
  session = { adminId, email: 'review-029@example.com', tokenHash: 'x' };
  const b = await createBrand(env, 'Toledo');
  if (b.kind !== 'ok') throw new Error('setup');
  toledo = b.brand.id;
}, 30_000);
afterAll(() => dispose());

async function addPart(name: string, active = true) {
  const id = crypto.randomUUID();
  const now = new Date(Date.now() - 60_000).toISOString();
  await env.DB.prepare(
    'INSERT INTO parts (id, name, brand_id, buy_cents, margin_bp, sell_cents, active, search_key, created_at, updated_at) VALUES (?, ?, ?, 100000, 3500, 135000, ?, ?, ?, ?)',
  )
    .bind(id, name, toledo, active ? 1 : 0, name.toLowerCase(), now, now)
    .run();
  return id;
}

async function newProduct(nombre: string, marca = 'Toledo', compra = 12.5) {
  const out = await proposeNewProducts(env, session.adminId, {
    origen: 'Nota Toledo',
    productos: [{ nombre, compra, marca, motivo: 'viene en la nota' }],
  });
  if (out.kind !== 'ok') throw new Error(JSON.stringify(out));
  return { batch: out.value.lote, id: out.value.creadas[0]?.propuesta as string };
}

async function deactivation(partId: string) {
  const out = await proposeDeactivations(env, session.adminId, {
    origen: 'Orden del admin',
    refacciones: [{ id: partId, motivo: 'ya no se surte' }],
  });
  if (out.kind !== 'ok') throw new Error(JSON.stringify(out));
  return { batch: out.value.lote, id: out.value.creadas[0]?.propuesta as string };
}

const part = (id: string) =>
  env.DB.prepare(
    'SELECT name, brand_id, buy_cents, margin_bp, sell_cents, active, updated_at FROM parts WHERE id = ?',
  )
    .bind(id)
    .first<Record<string, unknown>>();
const audits = (proposalId: string) =>
  env.DB.prepare(
    'SELECT kind, origin, origin_text, part_id, new_value FROM audit_log WHERE proposal_id = ?',
  )
    .bind(proposalId)
    .all<Record<string, unknown>>();
const state = (table: string, id: string) =>
  env.DB.prepare(
    table === 'new'
      ? 'SELECT state, created_part_id FROM new_product_proposals WHERE id = ?'
      : 'SELECT state FROM deactivation_proposals WHERE id = ?',
  )
    .bind(id)
    .first<Record<string, unknown>>();

test('CA-1: the review lists new products and deactivations; the count includes every kind', async () => {
  await addPart('Polea doble');
  const np = await newProduct('polea doble');
  const p = await addPart('Tolva chica');
  const dr = await deactivation(p);
  const list = await listReview(env);
  const npBatch = list.batches.find((b) => b.id === np.batch);
  expect(npBatch?.newProducts[0]).toMatchObject({
    id: np.id,
    name: 'polea doble',
    buyCents: 1250,
    brandText: 'Toledo',
    brandId: toledo,
    brandName: 'Toledo',
    duplicate: { name: 'Polea doble', active: true },
    state: 'pending',
  });
  expect(list.batches.find((b) => b.id === dr.batch)?.deactivations[0]).toMatchObject({
    id: dr.id,
    partId: p,
    partName: 'Tolva chica',
    brandName: 'Toledo',
    partActive: true,
  });
  expect(await pendingCount(env)).toBe(list.pending);
  expect(list.pending).toBeGreaterThanOrEqual(2);
});

test('CA-2: approving a new product with a margin creates the part, its audit entry and marks it', async () => {
  const np = await newProduct('Resorte tensor');
  const out = await approveProposal(env, session, np.id, { marginBp: 4000 });
  if (out.kind !== 'ok') throw new Error(JSON.stringify(out));
  const partId = out.value.partId as string;
  expect(await part(partId)).toMatchObject({
    name: 'Resorte tensor',
    brand_id: toledo,
    buy_cents: 1250,
    margin_bp: 4000,
    sell_cents: 2000,
    active: 1,
  });
  const entries = (await audits(np.id)).results;
  expect(entries).toHaveLength(1);
  expect(entries[0]).toMatchObject({
    kind: 'create',
    origin: 'proposal',
    origin_text: 'Nota Toledo',
    part_id: partId,
  });
  expect(await state('new', np.id)).toEqual({ state: 'approved', created_part_id: partId });
  expect((await getCatalogPart(env, partId))?.part.sellCents).toBe(2000);
});

test('CA-3: a typed sell price derives the margin; neither, both or below buy are refused', async () => {
  const np = await newProduct('Engrane 22');
  expect(await approveProposal(env, session, np.id, {})).toEqual({
    kind: 'error',
    error: { error: 'needs_margin' },
  });
  expect(await approveProposal(env, session, np.id, { marginBp: 10, sellCents: 2000 })).toEqual({
    kind: 'invalid_request',
  });
  expect(await approveProposal(env, session, np.id, { sellCents: 100 })).toEqual({
    kind: 'error',
    error: { error: 'invalid_price', reason: 'sell_below_buy' },
  });
  expect(await state('new', np.id)).toEqual({ state: 'pending', created_part_id: null });
  const ok = await approveProposal(env, session, np.id, { sellCents: 2200 });
  if (ok.kind !== 'ok') throw new Error('ok');
  expect(await part(ok.value.partId as string)).toMatchObject({
    margin_bp: 7600,
    sell_cents: 2200,
  });
});

test('CA-4: a new brand is created with the part; an existing key is reused; bad brands refused', async () => {
  const brandCount = async () =>
    (await env.DB.prepare('SELECT count(*) AS n FROM brands').first<{ n: number }>())?.n;
  const a = await newProduct('Banda 30', 'Marca Nueva');
  const before = await brandCount();
  const created = await approveProposal(env, session, a.id, {
    marginBp: 3000,
    newBrand: ' Marca  Nueva ',
  });
  if (created.kind !== 'ok') throw new Error(JSON.stringify(created));
  expect(await brandCount()).toBe((before as number) + 1);
  const brand = await env.DB.prepare(
    'SELECT b.name FROM parts p JOIN brands b ON b.id = p.brand_id WHERE p.id = ?',
  )
    .bind(created.value.partId)
    .first<{ name: string }>();
  expect(brand?.name).toBe('Marca Nueva');

  const b = await newProduct('Banda 40', 'toledo');
  const reused = await approveProposal(env, session, b.id, { marginBp: 3000, newBrand: 'TOLEDO' });
  if (reused.kind !== 'ok') throw new Error('reused');
  expect(await brandCount()).toBe((before as number) + 1);
  expect((await part(reused.value.partId as string))?.brand_id).toBe(toledo);

  const c = await newProduct('Banda 50', 'Otra');
  expect(
    await approveProposal(env, session, c.id, { marginBp: 3000, brandId: crypto.randomUUID() }),
  ).toEqual({
    kind: 'error',
    error: { error: 'brand_not_found' },
  });
  expect(await approveProposal(env, session, c.id, { marginBp: 3000, newBrand: '   ' })).toEqual({
    kind: 'error',
    error: { error: 'invalid_brand' },
  });
  // No brand chosen and none matched when proposed.
  expect(await approveProposal(env, session, c.id, { marginBp: 3000 })).toEqual({
    kind: 'error',
    error: { error: 'invalid_brand' },
  });
  expect(await brandCount()).toBe((before as number) + 1);
});

test('CA-5: approving a deactivation deactivates the part with its audit entry; a price edit does not block it', async () => {
  const p = await addPart('Comal grande');
  const dr = await deactivation(p);
  await env.DB.prepare(
    "UPDATE parts SET sell_cents = 140000, margin_bp = 4000, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ?",
  )
    .bind(p)
    .run();
  const before = await part(p);
  const out = await approveProposal(env, session, dr.id, {});
  expect(out).toEqual({ kind: 'ok', value: { state: 'approved', changed: true } });
  const after = await part(p);
  expect(after?.active).toBe(0);
  expect((after?.updated_at as string) > (before?.updated_at as string)).toBe(true);
  const entries = (await audits(dr.id)).results;
  expect(entries).toHaveLength(1);
  expect(entries[0]).toMatchObject({
    kind: 'deactivate',
    origin: 'proposal',
    origin_text: 'Orden del admin',
  });

  const q = await addPart('Comal chico');
  const dq = await deactivation(q);
  await env.DB.prepare('UPDATE parts SET active = 0 WHERE id = ?').bind(q).run();
  expect(await approveProposal(env, session, dq.id, {})).toEqual({
    kind: 'error',
    error: { error: 'inactive' },
  });
});

test('CA-6: decided proposals answer already; approving twice creates one part; reject changes nothing', async () => {
  const np = await newProduct('Cadena 60');
  const first = await approveProposal(env, session, np.id, { marginBp: 3000 });
  expect(first.kind).toBe('ok');
  expect(await approveProposal(env, session, np.id, { marginBp: 3000 })).toEqual({
    kind: 'error',
    error: { error: 'already', state: 'approved' },
  });
  const n = await env.DB.prepare("SELECT count(*) AS n FROM parts WHERE name = 'Cadena 60'").first<{
    n: number;
  }>();
  expect(n?.n).toBe(1);

  const p = await addPart('Cuchilla');
  const dr = await deactivation(p);
  expect(await rejectProposal(env, session, dr.id)).toEqual({ kind: 'ok' });
  expect((await part(p))?.active).toBe(1);
  expect((await audits(dr.id)).results).toHaveLength(0);
  expect(await rejectProposal(env, session, dr.id)).toEqual({
    kind: 'error',
    error: { error: 'already', state: 'rejected' },
  });
  const other = await newProduct('Cadena 70');
  expect(await rejectProposal(env, session, other.id)).toEqual({ kind: 'ok' });
  expect(await state('new', other.id)).toMatchObject({ state: 'rejected' });
});

test('CA-7: a mixed batch applies price, deactivation and the new product that has its decisions', async () => {
  const priced = await addPart('Mixto precio');
  const gone = await addPart('Mixto baja');
  const lot = crypto.randomUUID();
  // One batch with every kind: build it through the three tools, then move rows into one batch.
  const a = await proposePriceChanges(env, session.adminId, {
    origen: 'Nota mixta',
    lineas: [{ id: priced, precio: 'compra', porcentaje: 10, motivo: 'm' }],
  });
  const b = await deactivation(gone);
  const c = await newProduct('Mixto nuevo A');
  const d = await newProduct('Mixto nuevo B');
  if (a.kind !== 'ok' || !a.value.lote) throw new Error('a');
  await env.DB.prepare(
    "INSERT INTO proposal_batches (id, admin_id, channel, origin, created_at) VALUES (?, ?, 'mcp', 'Nota mixta', ?)",
  )
    .bind(lot, session.adminId, new Date().toISOString())
    .run();
  await env.DB.batch([
    env.DB.prepare('UPDATE price_proposals SET batch_id = ? WHERE batch_id = ?').bind(
      lot,
      a.value.lote,
    ),
    env.DB.prepare('UPDATE deactivation_proposals SET batch_id = ? WHERE id = ?').bind(lot, b.id),
    env.DB.prepare('UPDATE new_product_proposals SET batch_id = ? WHERE id IN (?, ?)').bind(
      lot,
      c.id,
      d.id,
    ),
  ]);
  const out = await approveBatch(env, session, lot, {
    newProducts: { [c.id]: { marginBp: 5000 } },
  });
  expect(out).toEqual({ approved: 3, unchanged: 0, left: [{ id: d.id, reason: 'needs_margin' }] });
  expect((await part(priced))?.buy_cents).toBe(110000);
  expect((await part(gone))?.active).toBe(0);
  expect(await state('new', c.id)).toMatchObject({ state: 'approved' });
  expect(await state('new', d.id)).toMatchObject({ state: 'pending' });
});
