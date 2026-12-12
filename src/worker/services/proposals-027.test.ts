import { afterAll, beforeAll, expect, test } from 'bun:test';
import type { Env } from '../env';
import { insertTestAdmin } from '../testing/admins';
import { createLocalEnv } from '../testing/localEnv';
import { createBrand } from './brands';
import { partDetailForAdmin } from './partLookup';
import {
  listProposals,
  proposeDeactivations,
  proposeNewProducts,
  proposePriceChanges,
} from './proposals';

// Spec 027: new-product and deactivation proposals (decisions 006, 019, 049, 050, 053).

let env: Env;
let dispose: () => Promise<void>;
let admin = '';
let toledo = '';

beforeAll(async () => {
  ({ env, dispose } = await createLocalEnv());
  admin = await insertTestAdmin(env, 'altas@example.com', 'pw');
  const b = await createBrand(env, 'Toledo');
  if (b.kind !== 'ok') throw new Error('setup');
  toledo = b.brand.id;
}, 30_000);
afterAll(() => dispose());

async function addPart(name: string, active = true) {
  const id = crypto.randomUUID();
  const now = new Date(Date.now() - 60_000).toISOString();
  const key = name.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');
  await env.DB.prepare(
    'INSERT INTO parts (id, name, brand_id, buy_cents, margin_bp, sell_cents, active, search_key, created_at, updated_at) VALUES (?, ?, ?, 100000, 3500, 135000, ?, ?, ?, ?)',
  )
    .bind(id, name, toledo, active ? 1 : 0, key, now, now)
    .run();
  return { id, stamp: now };
}

const product = (nombre: string, extra: Record<string, unknown> = {}) => ({
  nombre,
  compra: 3.5,
  marca: 'toledo',
  motivo: 'viene en la nota',
  ...extra,
});

async function alta(productos: ReturnType<typeof product>[], who = admin) {
  const out = await proposeNewProducts(env, who, { origen: 'Nota Toledo', productos } as never);
  if (out.kind !== 'ok') throw new Error(JSON.stringify(out));
  return out.value;
}

async function snapshot(): Promise<string> {
  const rows = await env.DB.batch([
    env.DB.prepare('SELECT id, buy_cents, sell_cents, active, updated_at FROM parts ORDER BY id'),
    env.DB.prepare('SELECT id, name FROM brands ORDER BY id'),
    env.DB.prepare('SELECT count(*) AS n FROM audit_log'),
  ]);
  return JSON.stringify(rows.map((r) => r.results));
}

test('CA-2: a new product with an existing brand (by key) or an unknown brand kept as text', async () => {
  const before = await snapshot();
  const out = await alta([
    product(' Opresor  Allem 1/2 '),
    product('Resorte tensor', { marca: 'Marca Nueva' }),
  ]);
  expect(out.creadas[0]).toMatchObject({
    nombre: 'Opresor Allem 1/2',
    compraCents: 350,
    compra: '$3.50',
    marca: 'Toledo',
    marcaExiste: true,
    posibleDuplicado: null,
  });
  expect(out.creadas[1]).toMatchObject({ marca: 'Marca Nueva', marcaExiste: false });
  const rows = await env.DB.prepare(
    'SELECT name, buy_cents, brand_id, brand_text, state FROM new_product_proposals WHERE batch_id = ? ORDER BY name',
  )
    .bind(out.lote)
    .all();
  expect(rows.results).toEqual([
    {
      name: 'Opresor Allem 1/2',
      buy_cents: 350,
      brand_id: toledo,
      brand_text: 'toledo',
      state: 'pending',
    },
    {
      name: 'Resorte tensor',
      buy_cents: 350,
      brand_id: null,
      brand_text: 'Marca Nueva',
      state: 'pending',
    },
  ]);
  const batch = await env.DB.prepare(
    'SELECT admin_id, channel, origin FROM proposal_batches WHERE id = ?',
  )
    .bind(out.lote)
    .first();
  expect(batch).toEqual({ admin_id: admin, channel: 'mcp', origin: 'Nota Toledo' });
  expect(await snapshot()).toBe(before);
});

test('CA-3: a name that matches an existing part is created and flagged as a possible duplicate', async () => {
  const part = await addPart('Balero 7210B', false);
  const out = await alta([product('BALERO 7210b')]);
  expect(out.creadas[0]?.posibleDuplicado).toEqual({
    id: part.id,
    nombre: 'Balero 7210B',
    activa: false,
  });
});

test('CA-4: the same name supersedes the pending proposal; twice in one call is a line error', async () => {
  const first = await alta([product('Cadena 40')]);
  const second = await alta([product('cadena 40')]);
  expect(second.creadas[0]?.reemplazo).toEqual([first.creadas[0]?.propuesta as string]);
  const state = await env.DB.prepare('SELECT state FROM new_product_proposals WHERE id = ?')
    .bind(first.creadas[0]?.propuesta)
    .first<{ state: string }>();
  expect(state?.state).toBe('superseded');
  const dup = await proposeNewProducts(env, admin, {
    origen: 'x',
    productos: [product('Polea 3'), product('polea 3')],
  });
  expect(dup).toEqual({
    kind: 'lines',
    errors: [{ linea: 2, motivo: 'ese nombre ya está en otra línea' }],
  });
});

test('CA-5: bad lines create nothing and are all listed', async () => {
  const count = async () =>
    (await env.DB.prepare('SELECT count(*) AS n FROM new_product_proposals').first<{ n: number }>())
      ?.n;
  const before = await count();
  const out = await proposeNewProducts(env, admin, {
    origen: 'x',
    productos: [
      product('Buena'),
      product('   '),
      product('Sin marca', { marca: '  ' }),
      product('Cero', { compra: 0 }),
      product('Decimales', { compra: 10.123 }),
      product('Carísima', { compra: 2_000_000 }),
    ],
  });
  expect(out).toEqual({
    kind: 'lines',
    errors: [
      { linea: 2, motivo: 'falta el nombre' },
      { linea: 3, motivo: 'falta la marca' },
      { linea: 4, motivo: 'el precio de compra quedaría fuera de rango ($0.01 a $1,000,000.00)' },
      { linea: 5, motivo: 'el número tiene más de dos decimales' },
      { linea: 6, motivo: 'el precio de compra quedaría fuera de rango ($0.01 a $1,000,000.00)' },
    ],
  });
  expect(await count()).toBe(before);
});

test('CA-6: deactivations of active parts; inactive, unknown and repeated are line errors; superseding', async () => {
  const a = await addPart('Comal 40');
  const b = await addPart('Comal 50');
  const off = await addPart('Comal viejo', false);
  const before = await snapshot();
  const first = await proposeDeactivations(env, admin, {
    origen: 'Orden del admin',
    refacciones: [
      { id: a.id, motivo: 'ya no se surte' },
      { id: b.id, motivo: 'descontinuado' },
    ],
  });
  if (first.kind !== 'ok') throw new Error(JSON.stringify(first));
  expect(first.value.creadas.map((c) => [c.linea, c.nombre, c.marca])).toEqual([
    [1, 'Comal 40', 'Toledo'],
    [2, 'Comal 50', 'Toledo'],
  ]);
  const stored = await env.DB.prepare(
    'SELECT current_part_updated_at AS s, state FROM deactivation_proposals WHERE part_id = ?',
  )
    .bind(a.id)
    .first();
  expect(stored).toEqual({ s: a.stamp, state: 'pending' });

  const bad = await proposeDeactivations(env, admin, {
    origen: 'x',
    refacciones: [
      { id: a.id, motivo: 'm' },
      { id: off.id, motivo: 'm' },
      { id: crypto.randomUUID(), motivo: 'm' },
    ],
  });
  expect(bad).toEqual({
    kind: 'lines',
    errors: [
      { linea: 2, motivo: 'la refacción ya está inactiva' },
      { linea: 3, motivo: 'no existe una refacción con ese id' },
    ],
  });
  const twice = await proposeDeactivations(env, admin, {
    origen: 'x',
    refacciones: [
      { id: a.id, motivo: 'm' },
      { id: a.id, motivo: 'm' },
    ],
  });
  expect(twice.kind).toBe('lines');

  const again = await proposeDeactivations(env, admin, {
    origen: 'x',
    refacciones: [{ id: a.id, motivo: 'otra vez' }],
  });
  if (again.kind !== 'ok') throw new Error('again');
  expect(again.value.creadas[0]?.reemplazo).toEqual([first.value.creadas[0]?.propuesta as string]);
  expect(await snapshot()).toBe(before);
});

test('CA-7: the 24-hour limit counts every kind together', async () => {
  const heavy = await insertTestAdmin(env, 'limite-027@example.com', 'pw');
  // 995 recent price proposals through 5 calls of 199 parts.
  const now = new Date().toISOString();
  const ids = Array.from({ length: 199 }, () => crypto.randomUUID());
  await env.DB.batch(
    ids.map((id, i) =>
      env.DB.prepare(
        'INSERT INTO parts (id, name, brand_id, buy_cents, margin_bp, sell_cents, active, search_key, created_at, updated_at) VALUES (?, ?, ?, 100000, 3500, 135000, 1, ?, ?, ?)',
      ).bind(id, `Límite ${i}`, toledo, `limite ${i}`, now, now),
    ),
  );
  for (let k = 0; k < 5; k++) {
    const out = await proposePriceChanges(env, heavy, {
      origen: 'x',
      lineas: ids.map((id) => ({ id, precio: 'compra', porcentaje: 1 + k, motivo: 'm' })),
    });
    expect(out.kind).toBe('ok');
  }
  const six = Array.from({ length: 6 }, (_, i) => product(`Nuevo límite ${i}`));
  expect(await proposeNewProducts(env, heavy, { origen: 'x', productos: six })).toEqual({
    kind: 'limit',
    left: 5,
  });
  const five = await proposeNewProducts(env, heavy, { origen: 'x', productos: six.slice(0, 5) });
  expect(five.kind).toBe('ok');
  expect(
    await proposeDeactivations(env, heavy, {
      origen: 'x',
      refacciones: [{ id: ids[0] as string, motivo: 'm' }],
    }),
  ).toEqual({ kind: 'limit', left: 0 });
});

test('CA-8: listar_propuestas by kind; obtener_detalle shows the pending deactivation', async () => {
  const part = await addPart('Tolva 8');
  await alta([product('Engrane 48')]);
  const baja = await proposeDeactivations(env, admin, {
    origen: 'x',
    refacciones: [{ id: part.id, motivo: 'se rompe' }],
  });
  if (baja.kind !== 'ok') throw new Error('baja');

  const altas = await listProposals(env, { tipo: 'alta', limite: 100 });
  expect(altas.propuestas.every((p) => p.tipo === 'alta')).toBe(true);
  expect(altas.propuestas.some((p) => p.tipo === 'alta' && p.nombre === 'Engrane 48')).toBe(true);
  const bajas = await listProposals(env, { tipo: 'baja', id: part.id });
  expect(bajas.propuestas).toHaveLength(1);
  expect(bajas.propuestas[0]).toMatchObject({
    tipo: 'baja',
    id: part.id,
    nombre: 'Tolva 8',
    marca: 'Toledo',
    estado: 'pendiente',
  });
  expect(
    (await listProposals(env, { tipo: 'precio', limite: 100 })).propuestas.every(
      (p) => p.tipo === 'precio',
    ),
  ).toBe(true);

  const all = await listProposals(env, { limite: 100 });
  const kinds = new Set(all.propuestas.map((p) => p.tipo));
  expect(kinds).toEqual(new Set(['precio', 'alta', 'baja']));
  const dates = all.propuestas.map((p) => p.creada);
  expect(dates).toEqual([...dates].sort().reverse());
  const totals = await Promise.all(
    (['precio', 'alta', 'baja'] as const).map(
      async (tipo) => (await listProposals(env, { tipo })).total,
    ),
  );
  expect(all.total).toBe(totals.reduce((a, b) => a + b, 0));

  const detail = await partDetailForAdmin(env, part.id);
  expect(detail?.refaccion.bajaPendiente).toMatchObject({
    propuesta: baja.value.creadas[0]?.propuesta,
    motivo: 'se rompe',
  });
});

test('CA-10: a 200-line call of each tool makes at most 5 D1 calls', async () => {
  const now = new Date().toISOString();
  const ids = Array.from({ length: 200 }, () => crypto.randomUUID());
  await env.DB.batch(
    ids.map((id, i) =>
      env.DB.prepare(
        'INSERT INTO parts (id, name, brand_id, buy_cents, margin_bp, sell_cents, active, search_key, created_at, updated_at) VALUES (?, ?, ?, 100000, 3500, 135000, 1, ?, ?, ?)',
      ).bind(id, `Masa ${i}`, toledo, `masa ${i}`, now, now),
    ),
  );
  let calls = 0;
  const wrap = <T extends object>(o: T, onExec: boolean): T =>
    new Proxy(o, {
      get(t, p) {
        const v = Reflect.get(t, p);
        if (typeof v !== 'function') return v;
        if (p === 'prepare')
          return (q: string) => wrap((v as (q: string) => object).call(t, q), true);
        if (p === 'bind')
          return (...a: unknown[]) => wrap((v as (...a: unknown[]) => object).apply(t, a), true);
        if (p === 'batch') {
          return (s: unknown) => {
            calls++;
            return (v as (s: unknown) => unknown).call(t, s);
          };
        }
        if (onExec && ['all', 'run', 'raw', 'first'].includes(String(p))) {
          return (...a: unknown[]) => {
            calls++;
            return (v as (...a: unknown[]) => unknown).apply(t, a);
          };
        }
        return v.bind(t);
      },
    });
  const counted = { ...env, DB: wrap(env.DB, false) };
  const who = await insertTestAdmin(env, 'cuenta-027@example.com', 'pw');
  const a = await proposeNewProducts(counted, who, {
    origen: 'x',
    productos: ids.map((_, i) => product(`Producto nuevo ${i}`)),
  });
  expect(a.kind).toBe('ok');
  expect(calls).toBeGreaterThanOrEqual(3);
  expect(calls).toBeLessThanOrEqual(5);
  calls = 0;
  const b = await proposeDeactivations(counted, who, {
    origen: 'x',
    refacciones: ids.map((id) => ({ id, motivo: 'm' })),
  });
  expect(b.kind).toBe('ok');
  expect(calls).toBeGreaterThanOrEqual(3);
  expect(calls).toBeLessThanOrEqual(5);
});
