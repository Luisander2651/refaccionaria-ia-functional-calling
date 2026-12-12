import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import type { PriceProposalInput } from '../../../shared/mcp';
import type { Env } from '../env';
import { insertTestAdmin } from '../testing/admins';
import { createLocalEnv } from '../testing/localEnv';
import { createBrand } from './brands';
import { partDetailForAdmin } from './partLookup';
import { hundredths, listProposals, proposePriceChanges } from './proposals';

// Spec 019: price proposals (decisions 011, 012, 018, 020, 050) over a local D1.

let env: Env;
let dispose: () => Promise<void>;
let admin = '';
let brandId = '';

const ORIGIN = 'Nota Proveedor X 2026-12-01';

async function addPart(name: string, buy: number, margin: number, sell: number, active = true) {
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  await env.DB.prepare(
    'INSERT INTO parts (id, name, brand_id, buy_cents, margin_bp, sell_cents, active, search_key, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
  )
    .bind(id, name, brandId, buy, margin, sell, active ? 1 : 0, name.toLowerCase(), now, now)
    .run();
  return id;
}

/** A part at buy $1,237.00, margin 35 %, sell $1,670.00 (decision 011's example). */
const addStandard = (name: string) => addPart(name, 123700, 3500, 167000);

async function snapshot(): Promise<string> {
  const rows = await env.DB.batch([
    env.DB.prepare(
      'SELECT id, buy_cents, margin_bp, sell_cents, active, updated_at FROM parts ORDER BY id',
    ),
    env.DB.prepare('SELECT count(*) AS n FROM brands'),
    env.DB.prepare('SELECT count(*) AS n FROM audit_log'),
  ]);
  return JSON.stringify(rows.map((r) => r.results));
}

async function propose(input: PriceProposalInput, who = admin, now?: Date) {
  return proposePriceChanges(env, who, input, now);
}

async function created(input: PriceProposalInput, who = admin, now?: Date) {
  const out = await propose(input, who, now);
  if (out.kind !== 'ok') throw new Error(JSON.stringify(out));
  return out.value;
}

const line = (
  id: string,
  precio: 'compra' | 'venta',
  change: { porcentaje?: number; valor?: number },
) => ({
  id,
  precio,
  ...change,
  motivo: 'subió en la nota',
});

beforeAll(async () => {
  ({ env, dispose } = await createLocalEnv());
  admin = await insertTestAdmin(env, 'proposals@example.com', 'pw');
  const b = await createBrand(env, 'Verástegui');
  if (b.kind !== 'ok') throw new Error('setup');
  brandId = b.brand.id;
}, 30_000);
afterAll(() => dispose());

test('hundredths: at most two decimals', () => {
  expect(hundredths(10)).toBe(1000);
  expect(hundredths(1250.5)).toBe(125050);
  expect(hundredths(-5.25)).toBe(-525);
  expect(hundredths(0.1 + 0.2)).toBe(30);
  expect(hundredths(1.234)).toBeNull();
});

describe('CA-2 / CA-3: prices computed by the server; the catalog is unchanged', () => {
  test('buy price by percentage and by value: sell recalculated from the margin, rounded up to $5', async () => {
    const id = await addStandard('Rodillo A');
    const before = await snapshot();
    const pct = await created({ origen: ORIGIN, lineas: [line(id, 'compra', { porcentaje: 10 })] });
    expect(pct.creadas[0]).toMatchObject({
      precio: 'compra',
      actual: { compraCents: 123700, margenBp: 3500, ventaCents: 167000 },
      nuevo: { compraCents: 136070, margenBp: 3500, ventaCents: 184000, venta: '$1,840.00' },
    });
    const val = await created({ origen: ORIGIN, lineas: [line(id, 'compra', { valor: 1300 })] });
    expect(val.creadas[0]?.nuevo).toMatchObject({
      compraCents: 130000,
      margenBp: 3500,
      ventaCents: 175500,
    });
    expect(await snapshot()).toBe(before);
  });

  test('sell price by percentage (rounded up to $5) and by value (as given, margin derived); below buy is an error', async () => {
    const id = await addStandard('Rodillo B');
    const pct = await created({ origen: ORIGIN, lineas: [line(id, 'venta', { porcentaje: 10 })] });
    expect(pct.creadas[0]?.nuevo).toMatchObject({ compraCents: 123700, ventaCents: 184000 });
    const val = await created({ origen: ORIGIN, lineas: [line(id, 'venta', { valor: 1700 })] });
    expect(val.creadas[0]?.nuevo).toMatchObject({
      compraCents: 123700,
      margenBp: 3743,
      ventaCents: 170000,
    });
    const low = await propose({ origen: ORIGIN, lineas: [line(id, 'venta', { valor: 1000 })] });
    expect(low).toEqual({
      kind: 'lines',
      errors: [{ linea: 1, motivo: 'el precio de venta quedaría abajo del precio de compra' }],
    });
  });
});

test('CA-4: one batch with the origin and the server stamp; one proposal per line', async () => {
  const ids = await Promise.all(['C1', 'C2', 'C3'].map((n) => addStandard(`Rodillo ${n}`)));
  const at = new Date('2026-12-12T10:00:00.000Z');
  const out = await created(
    { origen: ORIGIN, lineas: ids.map((id) => line(id, 'compra', { porcentaje: 5 })) },
    admin,
    at,
  );
  expect(out.lote).not.toBeNull();
  expect(out.creadas.map((c) => c.linea)).toEqual([1, 2, 3]);
  const batch = await env.DB.prepare('SELECT * FROM proposal_batches WHERE id = ?')
    .bind(out.lote)
    .first();
  expect(batch).toMatchObject({
    admin_id: admin,
    channel: 'mcp',
    origin: ORIGIN,
    created_at: at.toISOString(),
  });
  const rows = await env.DB.prepare('SELECT state FROM price_proposals WHERE batch_id = ?')
    .bind(out.lote)
    .all();
  expect(rows.results.map((r) => r.state)).toEqual(['pending', 'pending', 'pending']);
});

test('CA-5: a line with no change is reported and not created; all unchanged → no batch', async () => {
  const id = await addStandard('Rodillo D');
  const other = await addStandard('Rodillo E');
  const mixed = await created({
    origen: ORIGIN,
    lineas: [line(id, 'venta', { valor: 1670 }), line(other, 'compra', { porcentaje: 1 })],
  });
  expect(mixed.sinCambio).toEqual([{ linea: 1, id, nombre: 'Rodillo D' }]);
  expect(mixed.creadas.map((c) => c.id)).toEqual([other]);
  const batches = async () =>
    (await env.DB.prepare('SELECT count(*) AS n FROM proposal_batches').first<{ n: number }>())?.n;
  const before = await batches();
  const none = await created({ origen: ORIGIN, lineas: [line(id, 'compra', { porcentaje: 0 })] });
  expect(none).toEqual({
    lote: null,
    creadas: [],
    sinCambio: [{ linea: 1, id, nombre: 'Rodillo D' }],
  });
  expect(await batches()).toBe(before);
});

test('CA-6: one bad line and nothing is created; every bad line is listed', async () => {
  const ok = await addStandard('Rodillo F');
  const inactive = await addPart('Rodillo viejo', 100000, 3500, 135000, false);
  const count = async () =>
    (await env.DB.prepare('SELECT count(*) AS n FROM price_proposals').first<{ n: number }>())?.n;
  const before = await count();

  const dup = await propose({
    origen: ORIGIN,
    lineas: [line(ok, 'compra', { porcentaje: 5 }), line(ok, 'venta', { porcentaje: 5 })],
  });
  expect(dup).toEqual({
    kind: 'lines',
    errors: [{ linea: 2, motivo: 'la refacción ya está en otra línea' }],
  });

  const both = await propose({
    origen: ORIGIN,
    lineas: [
      line(ok, 'compra', { porcentaje: 5, valor: 10 }),
      { id: crypto.randomUUID(), precio: 'compra', motivo: 'x' },
    ],
  });
  expect(both.kind === 'lines' && both.errors.map((e) => e.linea)).toEqual([1, 2]);

  const bad = await propose({
    origen: ORIGIN,
    lineas: [
      line(ok, 'compra', { porcentaje: 5 }),
      line(crypto.randomUUID(), 'compra', { porcentaje: 5 }),
      line(inactive, 'compra', { porcentaje: 5 }),
      line(await addStandard('Rodillo G'), 'compra', { porcentaje: -95 }),
      line(await addStandard('Rodillo H'), 'compra', { valor: 10.123 }),
    ],
  });
  expect(bad).toEqual({
    kind: 'lines',
    errors: [
      { linea: 2, motivo: 'no existe una refacción con ese id' },
      { linea: 3, motivo: 'la refacción está inactiva; reactívala en el panel primero' },
      { linea: 4, motivo: 'el porcentaje debe estar entre -90 y 1,000' },
      { linea: 5, motivo: 'el número tiene más de dos decimales' },
    ],
  });
  expect(await count()).toBe(before);
});

describe('CA-7 / CA-11: limits and bounded D1 work', () => {
  let ids: string[] = [];
  let heavy = '';

  beforeAll(async () => {
    heavy = await insertTestAdmin(env, 'heavy@example.com', 'pw');
    const now = new Date().toISOString();
    ids = Array.from({ length: 200 }, () => crypto.randomUUID());
    await env.DB.batch(
      ids.map((id, i) =>
        env.DB.prepare(
          'INSERT INTO parts (id, name, brand_id, buy_cents, margin_bp, sell_cents, active, search_key, created_at, updated_at) VALUES (?, ?, ?, 100000, 3500, 135000, 1, ?, ?, ?)',
        ).bind(id, `Pieza ${i}`, brandId, `pieza ${i}`, now, now),
      ),
    );
  });

  const lines = (n: number, pct: number) =>
    ids.slice(0, n).map((id) => line(id, 'compra', { porcentaje: pct }));

  /** A D1 binding that counts calls: one per executed statement, one per batch. */
  function counting(failBatch = false): { binding: D1Database; calls: () => number } {
    let calls = 0;
    const wrapStmt = (s: D1PreparedStatement): D1PreparedStatement =>
      new Proxy(s, {
        get(target, prop) {
          const v = Reflect.get(target, prop);
          if (prop === 'bind') return (...a: unknown[]) => wrapStmt(v.apply(target, a));
          if (['all', 'run', 'raw', 'first'].includes(String(prop)) && typeof v === 'function') {
            return (...a: unknown[]) => {
              calls++;
              return v.apply(target, a);
            };
          }
          return typeof v === 'function' ? v.bind(target) : v;
        },
      });
    const unwrap = new WeakMap<object, D1PreparedStatement>();
    const binding = new Proxy(env.DB, {
      get(target, prop) {
        if (prop === 'prepare') {
          return (q: string) => {
            const raw = target.prepare(q);
            const w = wrapStmt(raw);
            unwrap.set(w, raw);
            return w;
          };
        }
        if (prop === 'batch') {
          return (stmts: D1PreparedStatement[]) => {
            calls++;
            const extra = failBatch ? [target.prepare('SELECT * FROM no_such_table')] : [];
            return target.batch([...stmts, ...extra]);
          };
        }
        const v = Reflect.get(target, prop);
        return typeof v === 'function' ? v.bind(target) : v;
      },
    });
    return { binding, calls: () => calls };
  }

  test('CA-11: a 200-line call makes at most 5 D1 calls and writes in one batch', async () => {
    const c = counting();
    const out = await proposePriceChanges({ ...env, DB: c.binding }, heavy, {
      origen: ORIGIN,
      lineas: lines(200, 1),
    });
    expect(out.kind).toBe('ok');
    expect(out.kind === 'ok' && out.value.creadas).toHaveLength(200);
    expect(c.calls()).toBeGreaterThanOrEqual(4); // the counter sees the calls
    expect(c.calls()).toBeLessThanOrEqual(5);
  });

  test('CA-11: if the write fails, no row of the call exists', async () => {
    const c = counting(true);
    const before = await snapshot();
    const n = async () =>
      (await env.DB.prepare('SELECT count(*) AS n FROM price_proposals').first<{ n: number }>())?.n;
    const batches = async () =>
      (await env.DB.prepare('SELECT count(*) AS n FROM proposal_batches').first<{ n: number }>())
        ?.n;
    const [p0, b0] = [await n(), await batches()];
    await expect(
      proposePriceChanges({ ...env, DB: c.binding }, heavy, {
        origen: ORIGIN,
        lineas: lines(3, 2),
      }),
    ).rejects.toThrow(/no_such_table/);
    expect([await n(), await batches()]).toEqual([p0, b0]);
    expect(await snapshot()).toBe(before);
  });

  test('CA-7: 1,000 in the last 24 hours; older ones do not count', async () => {
    const other = await insertTestAdmin(env, 'limit@example.com', 'pw');
    const old = new Date(Date.now() - 25 * 3600_000);
    // 200 old proposals: outside the window.
    await created({ origen: ORIGIN, lineas: lines(200, 3) }, other, old);
    // 990 recent ones (5 calls of 198).
    for (let k = 0; k < 5; k++) await created({ origen: ORIGIN, lineas: lines(198, 4 + k) }, other);
    const over = await propose({ origen: ORIGIN, lineas: lines(11, 20) }, other);
    expect(over).toEqual({ kind: 'limit', left: 10 });
    const fits = await propose({ origen: ORIGIN, lineas: lines(10, 21) }, other);
    expect(fits.kind).toBe('ok');
  });
});

test('CA-8: a new price proposal supersedes the pending ones of that part; decided ones stay', async () => {
  const id = await addStandard('Rodillo S');
  const first = await created({ origen: ORIGIN, lineas: [line(id, 'compra', { porcentaje: 5 })] });
  const decided = await created({ origen: ORIGIN, lineas: [line(id, 'venta', { porcentaje: 5 })] });
  const decidedId = decided.creadas[0]?.propuesta as string;
  expect(decided.creadas[0]?.reemplazo).toEqual([first.creadas[0]?.propuesta as string]);
  await env.DB.prepare("UPDATE price_proposals SET state = 'approved' WHERE id = ?")
    .bind(decidedId)
    .run();

  const third = await created({ origen: ORIGIN, lineas: [line(id, 'venta', { valor: 1800 })] });
  expect(third.creadas[0]?.reemplazo).toEqual([]);
  const states = await env.DB.prepare(
    'SELECT id, state FROM price_proposals WHERE part_id = ? ORDER BY created_at, id',
  )
    .bind(id)
    .all<{ id: string; state: string }>();
  const byId = new Map(states.results.map((r) => [r.id, r.state]));
  expect(byId.get(first.creadas[0]?.propuesta as string)).toBe('superseded');
  expect(byId.get(decidedId)).toBe('approved');
  expect(byId.get(third.creadas[0]?.propuesta as string)).toBe('pending');
});

test('CA-9: listar_propuestas filters and orders; obtener_detalle shows pending proposals', async () => {
  const id = await addStandard('Rodillo L');
  const a = await created(
    { origen: 'Orden del admin', lineas: [line(id, 'compra', { porcentaje: 5 })] },
    admin,
    new Date(Date.now() - 1000),
  );
  const b = await created({
    origen: 'Orden del admin',
    lineas: [line(id, 'compra', { porcentaje: 6 })],
  });

  const ofPart = await listProposals(env, { id });
  expect(ofPart.propuestas.map((p) => p.propuesta)).toEqual([
    b.creadas[0]?.propuesta as string,
    a.creadas[0]?.propuesta as string,
  ]);
  expect(ofPart.propuestas.map((p) => p.estado)).toEqual(['pendiente', 'reemplazada']);
  expect(ofPart.propuestas[0]).toMatchObject({
    nombre: 'Rodillo L',
    marca: 'Verástegui',
    origen: 'Orden del admin',
    canal: 'mcp',
    decidida: null,
  });

  expect((await listProposals(env, { id, estado: 'pendiente' })).total).toBe(1);
  expect((await listProposals(env, { lote: a.lote as string })).propuestas).toHaveLength(1);
  const all = await listProposals(env, {});
  expect(all.propuestas).toHaveLength(50);
  expect(all.total).toBeGreaterThan(50);
  expect((await listProposals(env, { limite: 100 })).propuestas.length).toBeLessThanOrEqual(100);

  const detail = await partDetailForAdmin(env, id);
  expect(detail?.refaccion.propuestasPendientes.map((p) => p.propuesta)).toEqual([
    b.creadas[0]?.propuesta as string,
  ]);
});
