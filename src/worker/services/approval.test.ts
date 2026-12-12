import { afterAll, beforeAll, expect, test } from 'bun:test';
import type { Env } from '../env';
import { insertTestAdmin } from '../testing/admins';
import { createLocalEnv } from '../testing/localEnv';
import {
  approveBatch,
  approveProposal,
  listReview,
  pendingCount,
  rejectBatch,
  rejectProposal,
} from './approval';
import type { Session } from './auth';
import { createBrand } from './brands';
import { getCatalogPart } from './catalog';
import { proposePriceChanges } from './proposals';

// Spec 014: approving and rejecting price proposals (decisions 011, 012, 032, 051; S-08, S-12).

let env: Env;
let dispose: () => Promise<void>;
let session: Session;
let brandId = '';

beforeAll(async () => {
  ({ env, dispose } = await createLocalEnv());
  const adminId = await insertTestAdmin(env, 'review@example.com', 'pw');
  session = { adminId, email: 'review@example.com', tokenHash: 'x' };
  const b = await createBrand(env, 'Toledo');
  if (b.kind !== 'ok') throw new Error('setup');
  brandId = b.brand.id;
}, 30_000);
afterAll(() => dispose());

async function addPart(name: string, buy = 123700, margin = 3500, sell = 167000) {
  const id = crypto.randomUUID();
  const now = new Date(Date.now() - 60_000).toISOString();
  await env.DB.prepare(
    'INSERT INTO parts (id, name, brand_id, buy_cents, margin_bp, sell_cents, active, search_key, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?, ?)',
  )
    .bind(id, name, brandId, buy, margin, sell, name.toLowerCase(), now, now)
    .run();
  return id;
}

type Line = { id: string; precio: 'compra' | 'venta'; porcentaje?: number; valor?: number };

async function propose(lines: Line[], origen = 'Nota Toledo') {
  const out = await proposePriceChanges(env, session.adminId, {
    origen,
    lineas: lines.map((l) => ({ ...l, motivo: 'nota' })),
  });
  if (out.kind !== 'ok' || !out.value.lote) throw new Error(JSON.stringify(out));
  return { batch: out.value.lote, ids: out.value.creadas.map((c) => c.propuesta) };
}

const part = (id: string) =>
  env.DB.prepare(
    'SELECT buy_cents, margin_bp, sell_cents, active, updated_at FROM parts WHERE id = ?',
  )
    .bind(id)
    .first<{
      buy_cents: number;
      margin_bp: number;
      sell_cents: number;
      active: number;
      updated_at: string;
    }>();
const audits = (proposalId: string) =>
  env.DB.prepare('SELECT * FROM audit_log WHERE proposal_id = ?').bind(proposalId).all();
const proposal = (id: string) =>
  env.DB.prepare('SELECT state, decided_by, decided_at FROM price_proposals WHERE id = ?')
    .bind(id)
    .first<{ state: string; decided_by: string | null; decided_at: string | null }>();

test('CA-1: the review list groups rows by batch, newest first, with current and proposed prices', async () => {
  const a = await addPart('Opresor A');
  const b = await addPart('Opresor B');
  const first = await propose([{ id: a, precio: 'compra', porcentaje: 10 }], 'Primera');
  const second = await propose([{ id: b, precio: 'venta', valor: 1700 }], 'Segunda');
  const list = await listReview(env);
  const ids = list.batches.map((x) => x.id);
  expect(ids.indexOf(second.batch)).toBeLessThan(ids.indexOf(first.batch));
  const row = list.batches.find((x) => x.id === first.batch)?.rows[0];
  expect(row).toMatchObject({
    partName: 'Opresor A',
    brandName: 'Toledo',
    field: 'buy',
    state: 'pending',
    current: { buyCents: 123700, marginBp: 3500, sellCents: 167000 },
    proposed: { buyCents: 136070, marginBp: 3500, sellCents: 184000 },
    outdated: false,
    partActive: true,
  });
  expect(list.batches.find((x) => x.id === first.batch)).toMatchObject({
    origin: 'Primera',
    adminEmail: 'review@example.com',
    channel: 'mcp',
  });
  expect(await pendingCount(env)).toBe(list.pending);
});

test('CA-2: approving applies the price, writes one audit entry and marks the proposal, in one batch', async () => {
  const id = await addPart('Opresor C');
  const { ids } = await propose([{ id, precio: 'compra', porcentaje: 10 }], 'Nota Toledo 12 dic');
  const before = await part(id);
  const out = await approveProposal(env, session, ids[0] as string);
  expect(out).toEqual({ kind: 'ok', value: { state: 'approved', changed: true } });
  const after = await part(id);
  expect(after).toMatchObject({ buy_cents: 136070, margin_bp: 3500, sell_cents: 184000 });
  expect((after?.updated_at ?? '') > (before?.updated_at ?? '')).toBe(true);
  const entries = (await audits(ids[0] as string)).results;
  expect(entries).toHaveLength(1);
  expect(entries[0]).toMatchObject({
    kind: 'price',
    origin: 'proposal',
    origin_text: 'Nota Toledo 12 dic',
    admin_id: session.adminId,
    part_id: id,
  });
  expect(JSON.parse(entries[0]?.new_value as string)).toEqual({
    buy_cents: 136070,
    margin_bp: 3500,
    sell_cents: 184000,
  });
  expect(await proposal(ids[0] as string)).toMatchObject({
    state: 'approved',
    decided_by: session.adminId,
  });
  // The public catalog sees the new price on the next request (decision 040).
  expect((await getCatalogPart(env, id))?.part.sellCents).toBe(184000);
});

test('CA-3: a typed sell price replaces the proposed one; below the buy price is refused', async () => {
  const id = await addPart('Opresor D');
  const { ids } = await propose([{ id, precio: 'compra', porcentaje: 10 }]);
  const low = await approveProposal(env, session, ids[0] as string, { sellCents: 100000 });
  expect(low).toEqual({
    kind: 'error',
    error: { error: 'invalid_price', reason: 'sell_below_buy' },
  });
  expect(await part(id)).toMatchObject({ buy_cents: 123700, sell_cents: 167000 });
  const ok = await approveProposal(env, session, ids[0] as string, { sellCents: 185000 });
  expect(ok.kind).toBe('ok');
  expect(await part(id)).toMatchObject({ buy_cents: 136070, margin_bp: 3596, sell_cents: 185000 });
});

test('CA-4: an outdated proposal is recalculated from the current part; stored prices are ignored', async () => {
  const id = await addPart('Opresor E');
  const { ids } = await propose([{ id, precio: 'compra', porcentaje: 10 }]);
  const pid = ids[0] as string;
  // A manual edit after the proposal, and a tampered stored price.
  await env.DB.prepare(
    "UPDATE parts SET buy_cents = 130000, sell_cents = 175500, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ?",
  )
    .bind(id)
    .run();
  await env.DB.prepare(
    'UPDATE price_proposals SET proposed_buy_cents = 1, proposed_sell_cents = 1 WHERE id = ?',
  )
    .bind(pid)
    .run();
  const row = (await listReview(env)).batches.flatMap((b) => b.rows).find((r) => r.id === pid);
  expect(row).toMatchObject({ outdated: true, proposed: { buyCents: 143000 } });
  await approveProposal(env, session, pid);
  expect(await part(id)).toMatchObject({ buy_cents: 143000, margin_bp: 3500 });
});

test('CA-5: rejecting changes nothing in the catalog and writes no audit entry', async () => {
  const id = await addPart('Opresor F');
  const { ids } = await propose([{ id, precio: 'venta', porcentaje: 10 }]);
  const before = await part(id);
  expect(await rejectProposal(env, session, ids[0] as string)).toEqual({ kind: 'ok' });
  expect(await part(id)).toEqual(before);
  expect((await audits(ids[0] as string)).results).toHaveLength(0);
  expect(await proposal(ids[0] as string)).toMatchObject({
    state: 'rejected',
    decided_by: session.adminId,
  });
});

test('CA-6: a batch approves its pending rows; superseded and inactive rows are left; reject only pending', async () => {
  const a = await addPart('Lote A');
  const b = await addPart('Lote B');
  const c = await addPart('Lote C');
  const d = await addPart('Lote D');
  const old = await propose([{ id: d, precio: 'compra', porcentaje: 1 }]);
  const lot = await propose([
    { id: a, precio: 'compra', porcentaje: 10 },
    { id: b, precio: 'venta', valor: 1800 },
    { id: c, precio: 'compra', porcentaje: 5 },
  ]);
  // A superseded row inside the batch, and an inactive part.
  await env.DB.prepare("UPDATE price_proposals SET batch_id = ?, state = 'superseded' WHERE id = ?")
    .bind(lot.batch, old.ids[0])
    .run();
  await env.DB.prepare('UPDATE parts SET active = 0 WHERE id = ?').bind(c).run();

  const out = await approveBatch(env, session, lot.batch, {
    sellCents: { [lot.ids[1] as string]: 1900 * 100 },
  });
  expect(out).toEqual({
    approved: 2,
    unchanged: 0,
    left: [{ id: lot.ids[2] as string, reason: 'inactive' }],
  });
  expect(await part(a)).toMatchObject({ buy_cents: 136070 });
  expect(await part(b)).toMatchObject({ sell_cents: 190000 });
  expect(await proposal(old.ids[0] as string)).toMatchObject({ state: 'superseded' });
  expect(await proposal(lot.ids[2] as string)).toMatchObject({ state: 'pending' });

  expect(await rejectBatch(env, session, lot.batch)).toBe(1);
  expect(await proposal(lot.ids[2] as string)).toMatchObject({ state: 'rejected' });
  expect(await approveBatch(env, session, crypto.randomUUID())).toBeNull();
});

test('CA-6: a 200-row batch is approved with a bounded number of D1 calls', async () => {
  const ids = Array.from({ length: 200 }, () => crypto.randomUUID());
  const now = new Date(Date.now() - 60_000).toISOString();
  await env.DB.batch(
    ids.map((id, i) =>
      env.DB.prepare(
        'INSERT INTO parts (id, name, brand_id, buy_cents, margin_bp, sell_cents, active, search_key, created_at, updated_at) VALUES (?, ?, ?, 100000, 3500, 135000, 1, ?, ?, ?)',
      ).bind(id, `Masa ${i}`, brandId, `masa ${i}`, now, now),
    ),
  );
  const lot = await propose(ids.map((id) => ({ id, precio: 'compra' as const, porcentaje: 3 })));
  let calls = 0;
  const counted = new Proxy(env.DB, {
    get(target, prop) {
      const v = Reflect.get(target, prop);
      if (prop === 'batch') {
        return (s: D1PreparedStatement[]) => {
          calls++;
          return target.batch(s);
        };
      }
      if (prop === 'prepare') {
        return (q: string) =>
          new Proxy(target.prepare(q), {
            get(st, p) {
              const f = Reflect.get(st, p);
              if (p === 'bind') {
                return (...a: unknown[]) => {
                  const bound = (f as (...x: unknown[]) => D1PreparedStatement).apply(st, a);
                  return new Proxy(bound, {
                    get(bs, bp) {
                      const g = Reflect.get(bs, bp);
                      if (['all', 'run', 'raw', 'first'].includes(String(bp))) {
                        return (...x: unknown[]) => {
                          calls++;
                          return (g as (...y: unknown[]) => unknown).apply(bs, x);
                        };
                      }
                      return typeof g === 'function' ? g.bind(bs) : g;
                    },
                  });
                };
              }
              return typeof f === 'function' ? f.bind(st) : f;
            },
          });
      }
      return typeof v === 'function' ? v.bind(target) : v;
    },
  });
  const out = await approveBatch({ ...env, DB: counted }, session, lot.batch);
  expect(out).toEqual({ approved: 200, unchanged: 0, left: [] });
  expect(calls).toBeGreaterThanOrEqual(3);
  // Spec 029: the batch and its three kinds are read first (6 calls, whatever the size).
  expect(calls).toBeLessThanOrEqual(6);
  const n = await env.DB.prepare(
    'SELECT count(*) AS n FROM audit_log WHERE proposal_id IN (SELECT id FROM price_proposals WHERE batch_id = ?)',
  )
    .bind(lot.batch)
    .first<{ n: number }>();
  expect(n?.n).toBe(200);
});

test('CA-7: approving twice applies once; a decided proposal answers already', async () => {
  const id = await addPart('Opresor G');
  const { ids } = await propose([{ id, precio: 'venta', porcentaje: 10 }]);
  const pid = ids[0] as string;
  expect((await approveProposal(env, session, pid)).kind).toBe('ok');
  const again = await approveProposal(env, session, pid);
  expect(again).toEqual({ kind: 'error', error: { error: 'already', state: 'approved' } });
  expect((await audits(pid)).results).toHaveLength(1);
  expect(await rejectProposal(env, session, pid)).toEqual({
    kind: 'error',
    error: { error: 'already', state: 'approved' },
  });

  const other = await addPart('Opresor H');
  const first = await propose([{ id: other, precio: 'venta', porcentaje: 10 }]);
  await propose([{ id: other, precio: 'venta', porcentaje: 20 }]); // supersedes the first
  expect(await approveProposal(env, session, first.ids[0] as string)).toEqual({
    kind: 'error',
    error: { error: 'already', state: 'superseded' },
  });
  expect(await approveProposal(env, session, crypto.randomUUID())).toEqual({ kind: 'not_found' });
});

test('CA-7: a part changed between the read and the write leaves the proposal pending (stale)', async () => {
  const id = await addPart('Opresor J');
  const { ids } = await propose([{ id, precio: 'compra', porcentaje: 10 }]);
  const pid = ids[0] as string;
  // A binding that edits the part right before the write batch runs.
  const racing = new Proxy(env.DB, {
    get(target, prop) {
      if (prop === 'batch') {
        return async (s: D1PreparedStatement[]) => {
          await target
            .prepare("UPDATE parts SET updated_at = '2099-01-01T00:00:00.000Z' WHERE id = ?")
            .bind(id)
            .run();
          return target.batch(s);
        };
      }
      const v = Reflect.get(target, prop);
      return typeof v === 'function' ? v.bind(target) : v;
    },
  });
  const out = await approveProposal({ ...env, DB: racing }, session, pid);
  expect(out).toEqual({ kind: 'error', error: { error: 'stale' } });
  expect(await proposal(pid)).toMatchObject({ state: 'pending' });
  expect((await audits(pid)).results).toHaveLength(0);
  expect(await part(id)).toMatchObject({ buy_cents: 123700 });
});

test('CA-8: an inactive part can not be approved; it can be rejected', async () => {
  const id = await addPart('Opresor K');
  const { ids } = await propose([{ id, precio: 'compra', porcentaje: 10 }]);
  await env.DB.prepare('UPDATE parts SET active = 0 WHERE id = ?').bind(id).run();
  expect(await approveProposal(env, session, ids[0] as string)).toEqual({
    kind: 'error',
    error: { error: 'inactive' },
  });
  expect(await rejectProposal(env, session, ids[0] as string)).toEqual({ kind: 'ok' });
});

test('decision 051: a recalculated price equal to the current one is approved with no change', async () => {
  const id = await addPart('Opresor L');
  const { ids } = await propose([{ id, precio: 'venta', valor: 1800 }]);
  const pid = ids[0] as string;
  await env.DB.prepare('UPDATE parts SET sell_cents = 180000, margin_bp = 4551 WHERE id = ?')
    .bind(id)
    .run();
  const before = await part(id);
  expect(await approveProposal(env, session, pid)).toEqual({
    kind: 'ok',
    value: { state: 'approved', changed: false },
  });
  expect(await part(id)).toEqual(before);
  expect((await audits(pid)).results).toHaveLength(0);
});
