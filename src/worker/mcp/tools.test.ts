import { afterAll, beforeAll, expect, test } from 'bun:test';
import type { Env } from '../env';
import { createOAuthProvider } from '../oauth/provider';
import { createBrand } from '../services/brands';
import { insertTestAdmin } from '../testing/admins';
import { createLocalEnv } from '../testing/localEnv';
import { authorizeAs, connectClient, TEST_ORIGIN, testCtx } from '../testing/oauth';
import { insertTestPart } from '../testing/session';
import { mcpHandler } from './handler';
import { NEEDS_QUERY, NOT_FOUND } from './tools';

// Spec 018: the read tools through the real /mcp handler behind the real OAuth provider.

let env: Env;
let dispose: () => Promise<void>;
let adminId = '';
let token = '';
let partId = '';
let htmlId = '';

const provider = createOAuthProvider(TEST_ORIGIN, {
  mcp: mcpHandler,
  app: authorizeAs(() => adminId),
});

beforeAll(async () => {
  ({ env, dispose } = await createLocalEnv());
  adminId = await insertTestAdmin(env, 'tools-admin@example.com', 'pw');
  const brand = await createBrand(env, 'Verástegui');
  if (brand.kind !== 'ok') throw new Error('setup');
  partId = await insertTestPart(env, brand.brand.id, 'Rodillo superior');
  htmlId = await insertTestPart(env, brand.brand.id, '<b>Rodillo</b> <script>x</script>');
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

async function counts(): Promise<string> {
  const rows = await Promise.all([
    env.DB.prepare('SELECT count(*) AS n FROM parts').first<{ n: number }>(),
    env.DB.prepare('SELECT count(*) AS n FROM brands').first<{ n: number }>(),
    env.DB.prepare('SELECT count(*) AS n FROM audit_log').first<{ n: number }>(),
  ]);
  return rows.map((r) => r?.n).join(',');
}

const PART_KEYS = [
  'activa',
  'compra',
  'compraCents',
  'id',
  'marca',
  'margen',
  'margenBp',
  'nombre',
  'venta',
  'ventaCents',
];

test('CA-1 (specs 018, 019): tools/list has exactly the six tools (spec 027 CA-1), with descriptions and input schemas', async () => {
  const { msg } = await rpc('tools/list', {});
  const tools = msg.result.tools as { name: string; description?: string; inputSchema?: object }[];
  expect(tools.map((t) => t.name).sort()).toEqual([
    'buscar_refaccion',
    'listar_propuestas',
    'obtener_detalle',
    'proponer_alta',
    'proponer_baja',
    'proponer_cambio_precio',
  ]);
  // Spec 019 CA-1: Claude asks buy or sell when the order doesn't say.
  expect(tools.find((t) => t.name === 'proponer_cambio_precio')?.description).toContain(
    'PREGÚNTALE',
  );
  // Spec 027 CA-1: no margin in a new product; possible duplicates are reported.
  const alta = tools.find((t) => t.name === 'proponer_alta')?.description ?? '';
  expect(alta).toContain('NO lleva margen');
  expect(alta).toContain('posibleDuplicado');
  for (const t of tools) {
    expect(t.description?.length).toBeGreaterThan(20);
    expect(t.inputSchema).toMatchObject({ type: 'object' });
  }
});

test('CA-2/CA-3: buscar_refaccion answers JSON text and structured content', async () => {
  const r = await call('buscar_refaccion', { consulta: 'rod. sup.' });
  expect(r.isError).toBeFalsy();
  expect(JSON.parse(r.content[0]?.text ?? '')).toEqual(r.structuredContent);
  const first = ((r.structuredContent?.resultados ?? []) as { id: string }[])[0];
  expect(first?.id).toBe(partId);
});

test('CA-5: neither consulta nor marca is an error Claude can read', async () => {
  const r = await call('buscar_refaccion', {});
  expect(r.isError).toBe(true);
  expect(r.content[0]?.text).toBe(NEEDS_QUERY);
});

test('CA-6: limite 0 or 51 is an error', async () => {
  for (const limite of [0, 51]) {
    expect((await call('buscar_refaccion', { consulta: 'rodillo', limite })).isError).toBe(true);
  }
});

test('CA-7: obtener_detalle returns the part; an unknown id is a readable error', async () => {
  const r = await call('obtener_detalle', { id: partId });
  expect(r.isError).toBeFalsy();
  expect(r.structuredContent?.refaccion).toMatchObject({ id: partId, nombre: 'Rodillo superior' });
  const gone = await call('obtener_detalle', { id: crypto.randomUUID() });
  expect(gone.isError).toBe(true);
  expect(gone.content[0]?.text).toBe(NOT_FOUND);
});

test('CA-8: malicious arguments are refused or searched as plain text; nothing changes', async () => {
  const before = await counts();
  const refused = [
    call('buscar_refaccion', { consulta: 'x'.repeat(101) }),
    call('buscar_refaccion', { consulta: 'a b c d e f g h i' }),
    call('buscar_refaccion', { consulta: 'rodillo', adminId }),
    call('buscar_refaccion', { consulta: 'rodillo', limite: 2.5 }),
    call('obtener_detalle', { id: 'not-a-uuid' }),
    call('obtener_detalle', { id: partId, active: false }),
  ];
  for (const r of await Promise.all(refused)) expect(r.isError).toBe(true);
  const html = await call('buscar_refaccion', { consulta: '<script>alert(1)</script>' });
  expect(html.isError).toBeFalsy();
  expect(await counts()).toBe(before);
});

test('CA-9: results carry only the allow-listed keys; HTML in a name comes back as the same text', async () => {
  const search = await call('buscar_refaccion', { consulta: 'rodillo' });
  expect(Object.keys(search.structuredContent ?? {}).sort()).toEqual(['resultados', 'total']);
  for (const hit of (search.structuredContent?.resultados ?? []) as Record<string, unknown>[]) {
    expect(Object.keys(hit).sort()).toEqual([...PART_KEYS, 'coincidencia'].sort());
  }
  const detail = await call('obtener_detalle', { id: htmlId });
  const part = detail.structuredContent?.refaccion as Record<string, unknown>;
  expect(Object.keys(part).sort()).toEqual(
    [...PART_KEYS, 'actualizada', 'bajaPendiente', 'propuestasPendientes'].sort(),
  );
  expect(part.nombre).toBe('<b>Rodillo</b> <script>x</script>');
  expect(detail.content[0]?.text).toContain('<b>Rodillo</b> <script>x</script>');
});

test('CA-11: a revoked connection gets 401 and the tool does not run', async () => {
  const kv = env.OAUTH_KV;
  if (!kv) throw new Error('OAUTH_KV missing');
  // What the library's revokeGrant does (spec 025): the admin's grants and tokens are gone.
  for (const prefix of [`grant:${adminId}:`, `token:${adminId}:`]) {
    for (const key of (await kv.list({ prefix })).keys) await kv.delete(key.name);
  }
  const args = { name: 'buscar_refaccion', arguments: { consulta: 'rodillo' } };
  expect((await rpc('tools/call', args)).status).toBe(401);
});
