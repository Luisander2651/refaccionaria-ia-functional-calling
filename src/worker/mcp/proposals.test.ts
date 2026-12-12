import { afterAll, beforeAll, expect, test } from 'bun:test';
import type { Env } from '../env';
import { createOAuthProvider } from '../oauth/provider';
import { createBrand } from '../services/brands';
import { insertTestAdmin } from '../testing/admins';
import { createLocalEnv } from '../testing/localEnv';
import { authorizeAs, connectClient, TEST_ORIGIN, testCtx } from '../testing/oauth';
import { insertTestPart } from '../testing/session';
import { mcpHandler } from './handler';

// Spec 019: the price proposal tools through the real /mcp handler and OAuth provider.

let env: Env;
let dispose: () => Promise<void>;
let adminId = '';
let token = '';
let partId = '';

const provider = createOAuthProvider(TEST_ORIGIN, {
  mcp: mcpHandler,
  app: authorizeAs(() => adminId),
});

beforeAll(async () => {
  ({ env, dispose } = await createLocalEnv());
  adminId = await insertTestAdmin(env, 'proposals-mcp@example.com', 'pw');
  const brand = await createBrand(env, 'Celorio');
  if (brand.kind !== 'ok') throw new Error('setup');
  partId = await insertTestPart(env, brand.brand.id, 'Rodillo superior');
  ({ access_token: token } = await connectClient(provider, env));
}, 30_000);
afterAll(() => dispose());

let nextId = 0;
async function rpc(method: string, params: object, bearer = token) {
  const res = await provider.fetch(
    new Request(`${TEST_ORIGIN}/mcp`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
        'MCP-Protocol-Version': '2025-06-18',
        Host: 'localhost',
        Authorization: `Bearer ${bearer}`,
      },
      body: JSON.stringify({ jsonrpc: '2.0', id: ++nextId, method, params }),
    }),
    env,
    testCtx,
  );
  const text = await res.text();
  const body = (res.headers.get('content-type') ?? '').includes('text/event-stream')
    ? text
        .split('\n')
        .filter((l) => l.startsWith('data:'))
        .map((l) => l.slice(5).trim())
        .join('')
    : text;
  return { status: res.status, msg: body ? JSON.parse(body) : null };
}

type ToolResult = {
  content: { type: string; text: string }[];
  structuredContent?: Record<string, unknown>;
  isError?: boolean;
};

async function call(name: string, args: object): Promise<ToolResult> {
  const { status, msg } = await rpc('tools/call', { name, arguments: args });
  expect(status).toBe(200);
  expect(msg.error).toBeUndefined();
  return msg.result as ToolResult;
}

async function catalog(): Promise<string> {
  const rows = await env.DB.batch([
    env.DB.prepare('SELECT id, buy_cents, margin_bp, sell_cents, active, updated_at FROM parts'),
    env.DB.prepare('SELECT id, name FROM brands'),
    env.DB.prepare('SELECT count(*) AS n FROM audit_log'),
  ]);
  return JSON.stringify(rows.map((r) => r.results));
}

const PRICE_KEYS = ['compra', 'compraCents', 'margen', 'margenBp', 'venta', 'ventaCents'];
const line = { id: '', precio: 'compra', porcentaje: 10, motivo: 'subió en la nota' };

test("CA-4: the batch is stamped with the token's admin; the answer is allow-listed", async () => {
  const r = await call('proponer_cambio_precio', {
    origen: 'Nota Proveedor X',
    lineas: [{ ...line, id: partId }],
  });
  expect(r.isError).toBeFalsy();
  const out = r.structuredContent as { lote: string; creadas: Record<string, unknown>[] };
  expect(Object.keys(out).sort()).toEqual(['creadas', 'lote', 'sinCambio']);
  const c = out.creadas[0] as Record<string, unknown>;
  expect(Object.keys(c).sort()).toEqual(
    ['actual', 'id', 'linea', 'nombre', 'nuevo', 'precio', 'propuesta', 'reemplazo'].sort(),
  );
  expect(Object.keys(c.actual as object).sort()).toEqual([...PRICE_KEYS].sort());
  const batch = await env.DB.prepare('SELECT admin_id, channel FROM proposal_batches WHERE id = ?')
    .bind(out.lote)
    .first();
  expect(batch).toEqual({ admin_id: adminId, channel: 'mcp' });
});

test('CA-6: line errors come back as a readable error and nothing is created', async () => {
  const r = await call('proponer_cambio_precio', {
    origen: 'x',
    lineas: [{ ...line, id: crypto.randomUUID() }],
  });
  expect(r.isError).toBe(true);
  expect(r.content[0]?.text).toContain('No se creó nada');
  expect(r.content[0]?.text).toContain('"linea":1');
});

test('CA-7: more than 200 lines is refused', async () => {
  const lineas = Array.from({ length: 201 }, () => ({ ...line, id: partId }));
  const r = await call('proponer_cambio_precio', { origen: 'x', lineas });
  expect(r.isError).toBe(true);
});

test('CA-10: malicious arguments are refused or kept as plain text; the catalog never changes', async () => {
  const before = await catalog();
  const refused = [
    { origen: 'x', lineas: [{ ...line, id: partId, ventaCents: 1 }] },
    { origen: 'x', lineas: [{ ...line, id: partId, margen: 0 }] },
    { origen: 'x', adminId: crypto.randomUUID(), lineas: [{ ...line, id: partId }] },
    { origen: 'x', lineas: [{ ...line, id: partId, motivo: 'm'.repeat(501) }] },
    { origen: 'o'.repeat(201), lineas: [{ ...line, id: partId }] },
    { origen: 'x', lineas: [] },
    { origen: 'x', lineas: [{ ...line, id: 'not-a-uuid' }] },
  ];
  for (const args of refused) {
    expect((await call('proponer_cambio_precio', args)).isError).toBe(true);
  }
  const html = '<img src=x onerror=alert(1)>';
  const ok = await call('proponer_cambio_precio', {
    origen: html,
    lineas: [{ ...line, id: partId, porcentaje: 12, motivo: html }],
  });
  expect(ok.isError).toBeFalsy();
  const listed = await call('listar_propuestas', { estado: 'pendiente', id: partId });
  const first =
    ((listed.structuredContent?.propuestas ?? []) as Record<string, unknown>[])[0] ?? {};
  expect(first.motivo).toBe(html);
  expect(first.origen).toBe(html);
  expect(Object.keys(first).sort()).toEqual(
    [
      'actual',
      'canal',
      'creada',
      'decidida',
      'estado',
      'id',
      'lote',
      'marca',
      'motivo',
      'nombre',
      'nuevo',
      'origen',
      'precio',
      'propuesta',
      'tipo',
    ].sort(),
  );
  expect(await catalog()).toBe(before);
});

test('CA-9: listar_propuestas refuses a bad filter; limite 1-100', async () => {
  expect((await call('listar_propuestas', { estado: 'borrada' })).isError).toBe(true);
  expect((await call('listar_propuestas', { limite: 101 })).isError).toBe(true);
  expect((await call('listar_propuestas', { limite: 1 })).isError).toBeFalsy();
});

// Spec 027 CA-9: new products and deactivations through /mcp.
test('spec 027 CA-9: malicious arguments are refused or kept as text; allow-listed answers; catalog unchanged', async () => {
  const before = await catalog();
  const good = { nombre: 'Resorte', compra: 12.5, marca: 'Celorio', motivo: 'nota' };
  for (const args of [
    { origen: 'x', productos: [{ ...good, margen: 35 }] },
    { origen: 'x', productos: [{ ...good, venta: 20 }] },
    { origen: 'x', adminId, productos: [good] },
    { origen: 'x', productos: [{ ...good, nombre: 'n'.repeat(201) }] },
    { origen: 'x', productos: [{ ...good, marca: 'm'.repeat(61) }] },
    { origen: 'x', productos: [] },
  ]) {
    expect((await call('proponer_alta', args)).isError).toBe(true);
  }
  for (const args of [
    { origen: 'x', refacciones: [{ id: partId, motivo: 'm', activa: false }] },
    { origen: 'x', refacciones: [{ id: 'not-a-uuid', motivo: 'm' }] },
    { origen: 'x', refacciones: [{ id: partId, motivo: '' }] },
  ]) {
    expect((await call('proponer_baja', args)).isError).toBe(true);
  }
  const html = '<img src=x onerror=alert(1)>';
  const alta = await call('proponer_alta', {
    origen: html,
    productos: [{ nombre: `${html} Polea`, compra: 10, marca: html, motivo: html }],
  });
  expect(alta.isError).toBeFalsy();
  const created = ((alta.structuredContent?.creadas ?? []) as Record<string, unknown>[])[0] ?? {};
  expect(Object.keys(created).sort()).toEqual(
    [
      'compra',
      'compraCents',
      'linea',
      'marca',
      'marcaExiste',
      'nombre',
      'posibleDuplicado',
      'propuesta',
      'reemplazo',
    ].sort(),
  );
  expect(created.nombre).toBe(`${html} Polea`);
  const baja = await call('proponer_baja', {
    origen: 'x',
    refacciones: [{ id: partId, motivo: html }],
  });
  expect(baja.isError).toBeFalsy();
  const listed = await call('listar_propuestas', { tipo: 'alta', estado: 'pendiente' });
  const row = ((listed.structuredContent?.propuestas ?? []) as Record<string, unknown>[])[0] ?? {};
  expect(Object.keys(row).sort()).toEqual(
    [
      'canal',
      'compra',
      'compraCents',
      'creada',
      'decidida',
      'estado',
      'lote',
      'marca',
      'marcaExiste',
      'motivo',
      'nombre',
      'origen',
      'posibleDuplicado',
      'propuesta',
      'tipo',
    ].sort(),
  );
  expect(row.motivo).toBe(html);
  expect(await catalog()).toBe(before);
});
