import { afterAll, beforeAll, expect, test } from 'bun:test';
import { createApp } from './app';
import type { Env } from './env';
import { mcpHandler } from './mcp/handler';
import { createOAuthProvider } from './oauth/provider';
import { createBrand } from './services/brands';
import { createLocalEnv } from './testing/localEnv';
import { authorizeAs, connectClient, TEST_ORIGIN, testCtx } from './testing/oauth';
import { adminSession, insertTestPart } from './testing/session';

/**
 * Minimum fixed M-3 (decision 056): the main flow of `funcionamiento.md` §1.1, end to end over
 * HTTP with the real handlers. Claude proposes a price change through `/mcp` with the admin's
 * OAuth token; the catalog doesn't change; the admin confirms it in the panel; the public
 * catalog shows the new price and the Bitácora the change. If this fails, no PR and no release.
 */

let env: Env;
let dispose: () => Promise<void>;
let cookie = '';
let adminId = '';
let partId = '';
const app = createApp();

beforeAll(async () => {
  ({ env, dispose } = await createLocalEnv());
  ({ cookie, adminId } = await adminSession(env, 'flujo@example.com'));
  const brand = await createBrand(env, 'Toledo');
  if (brand.kind !== 'ok') throw new Error('setup');
  // Buy $1,000.00, margin 35 %, sell $1,350.00.
  partId = await insertTestPart(env, brand.brand.id, 'Rodillo superior');
}, 30_000);
afterAll(() => dispose());

const provider = createOAuthProvider(TEST_ORIGIN, {
  mcp: mcpHandler,
  app: authorizeAs(() => adminId),
});

let nextId = 0;
async function tool(token: string, name: string, args: object) {
  const res = await provider.fetch(
    new Request(`${TEST_ORIGIN}/mcp`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
        'MCP-Protocol-Version': '2025-06-18',
        Host: 'localhost',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: ++nextId,
        method: 'tools/call',
        params: { name, arguments: args },
      }),
    }),
    env,
    testCtx,
  );
  expect(res.status).toBe(200);
  const text = await res.text();
  const body = (res.headers.get('content-type') ?? '').includes('text/event-stream')
    ? text
        .split('\n')
        .filter((l) => l.startsWith('data:'))
        .map((l) => l.slice(5).trim())
        .join('')
    : text;
  const result = JSON.parse(body).result as {
    structuredContent?: Record<string, unknown>;
    isError?: boolean;
  };
  expect(result.isError).toBeFalsy();
  return result.structuredContent ?? {};
}

let ip = 0;
function http(method: string, path: string, body?: unknown, withCookie = true) {
  const headers: Record<string, string> = {
    Origin: TEST_ORIGIN,
    'Content-Type': 'application/json',
    'CF-Connecting-IP': `192.0.2.${++ip % 250}`,
  };
  if (withCookie) headers.Cookie = cookie;
  return app.request(
    path,
    { method, headers, body: body === undefined ? undefined : JSON.stringify(body) },
    env,
  );
}

async function publicSellCents(): Promise<number> {
  const res = await http('GET', `/api/catalog/parts/${partId}`, undefined, false);
  expect(res.status).toBe(200);
  return ((await res.json()) as { part: { sellCents: number } }).part.sellCents;
}

test('M-3: Claude proposes, the admin confirms in the panel, the public catalog shows the price', async () => {
  expect(await publicSellCents()).toBe(135000);

  // 1. Claude (through /mcp, the admin's OAuth token) finds the part and proposes +10 % on the buy price.
  const { access_token } = await connectClient(provider, env);
  const found = await tool(access_token, 'buscar_refaccion', { consulta: 'rod. sup.' });
  const hit = (found.resultados as { id: string }[])[0];
  expect(hit?.id).toBe(partId);
  const proposed = await tool(access_token, 'proponer_cambio_precio', {
    origen: 'Orden del admin en el chat',
    lineas: [{ id: partId, precio: 'compra', porcentaje: 10, motivo: 'subió el proveedor' }],
  });
  const proposalId = (proposed.creadas as { propuesta: string }[])[0]?.propuesta as string;
  expect(proposalId).toBeTruthy();

  // Nothing changes in the catalog until the admin confirms.
  expect(await publicSellCents()).toBe(135000);

  // 2. The admin sees it in "Propuestas por revisar" and confirms it.
  const review = await http('GET', '/api/admin/proposals');
  expect(review.status).toBe(200);
  const list = (await review.json()) as { batches: { rows: { id: string }[] }[] };
  expect(list.batches.flatMap((b) => b.rows).some((r) => r.id === proposalId)).toBe(true);
  const approve = await http('POST', `/api/admin/proposals/${proposalId}/approve`, {});
  expect(approve.status).toBe(200);

  // 3. The public catalog shows the new price: buy $1,100.00 at 35 % → $1,485.00.
  expect(await publicSellCents()).toBe(148500);

  // And the Bitácora has the change as a Claude proposal.
  const audit = await http('GET', '/api/admin/audit?origin=proposal');
  const entries = ((await audit.json()) as { entries: { proposalId: string; kind: string }[] })
    .entries;
  expect(entries.some((e) => e.proposalId === proposalId && e.kind === 'price')).toBe(true);
});
