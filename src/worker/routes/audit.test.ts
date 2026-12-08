import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { AUDIT_PAGE_SIZE, AuditPage, type NewAuditEntry } from '../../../shared/audit';
import { createApp } from '../app';
import { db } from '../db/client';
import type { Env } from '../env';
import { auditStatement } from '../services/audit';
import { hashToken } from '../services/password';
import { insertTestAdmin } from '../testing/admins';
import { createLocalEnv } from '../testing/localEnv';

// Spec 004: CA-3 (no changing routes), CA-5 (admin only), CA-6 (read and filter), CA-7 (values).
let env: Env;
let dispose: () => Promise<void>;
const app = createApp();
const COOKIE = '__Host-session=audit-test-token';

beforeAll(async () => {
  ({ env, dispose } = await createLocalEnv());
  const adminId = await insertTestAdmin(env, 'admin@example.com', 'pw');
  const now = new Date();
  await env.DB.prepare(
    'INSERT INTO sessions (token_hash, admin_id, created_at, last_seen_at, expires_at) VALUES (?, ?, ?, ?, ?)',
  )
    .bind(
      await hashToken('audit-test-token'),
      adminId,
      now.toISOString(),
      now.toISOString(),
      new Date(now.getTime() + 3600_000).toISOString(),
    )
    .run();

  // 60 entries: ids 1..60, one per minute from 2026-11-01. Every 3rd from a proposal, every
  // 4th a deactivation; names include one with literal % and _.
  const d = db(env.DB);
  const base = Date.parse('2026-11-01T00:00:00.000Z');
  const statements = Array.from({ length: 60 }, (_, i) => {
    const n = i + 1;
    const proposal = n % 3 === 0;
    const deactivate = n % 4 === 0;
    const e: NewAuditEntry = {
      at: new Date(base + n * 60_000).toISOString(),
      adminId,
      adminEmail: 'admin@example.com',
      kind: deactivate ? 'deactivate' : 'price',
      partId: '00000000-0000-4000-8000-000000000001',
      partName: n === 7 ? 'Banda 50%_extra' : n === 8 ? 'Banda 50 extra' : `Rodillo ${n}`,
      oldValue: deactivate
        ? { active: true }
        : { buy_cents: 100, margin_bp: 3500, sell_cents: 500 },
      newValue: deactivate
        ? { active: false }
        : { buy_cents: 200, margin_bp: 3550, sell_cents: 500 },
      origin: proposal ? 'proposal' : 'manual',
      proposalId: proposal ? `p-${n}` : null,
      originText: proposal ? '<script>alert(1)</script>' : null,
    };
    return auditStatement(d, e);
  });
  await d.batch(
    statements as [ReturnType<typeof auditStatement>, ...ReturnType<typeof auditStatement>[]],
  );
});
afterAll(() => dispose());

// `null` means no cookie (an explicit `undefined` would take the default).
const get = (query = '', cookie: string | null = COOKIE) =>
  app.request(`/api/admin/audit${query}`, { headers: cookie ? { Cookie: cookie } : {} }, env);
const page = async (query = '') => {
  const res = await get(query);
  expect(res.status).toBe(200);
  return AuditPage.parse(await res.json());
};

test('CA-5: without a session 401; with one 200', async () => {
  expect((await get('', null)).status).toBe(401);
  expect((await get('', '__Host-session=wrong')).status).toBe(401);
  expect((await get()).status).toBe(200);
});

describe('CA-6: read and filter', () => {
  test('newest first, 50 per page, then the rest with the cursor', async () => {
    const first = await page();
    expect(first.entries).toHaveLength(AUDIT_PAGE_SIZE);
    expect(first.entries[0]?.id).toBe(60);
    expect(first.entries.at(-1)?.id).toBe(11);
    expect(first.nextBefore).toBe(11);
    const second = await page(`?before=${first.nextBefore}`);
    expect(second.entries.map((e) => e.id)).toEqual([10, 9, 8, 7, 6, 5, 4, 3, 2, 1]);
    expect(second.nextBefore).toBeNull();
  });

  test('kind, origin and since', async () => {
    const deact = await page('?kind=deactivate');
    expect(deact.entries.length).toBe(15);
    expect(deact.entries.every((e) => e.kind === 'deactivate')).toBe(true);
    const prop = await page('?origin=proposal');
    expect(prop.entries.length).toBe(20);
    expect(prop.entries.every((e) => e.origin === 'proposal' && e.proposalId)).toBe(true);
    const recent = await page(`?since=${encodeURIComponent('2026-11-01T00:55:00.000Z')}`);
    expect(recent.entries.map((e) => e.id)).toEqual([60, 59, 58, 57, 56, 55]);
    const both = await page('?kind=deactivate&origin=proposal');
    expect(both.entries.map((e) => e.id)).toEqual([60, 48, 36, 24, 12]);
  });

  test('q: contains, case-insensitive, % and _ literal', async () => {
    expect((await page('?q=rodillo%201')).entries.map((e) => e.partName)).toContain('Rodillo 1');
    expect((await page('?q=RODILLO%2060')).entries.map((e) => e.id)).toEqual([60]);
    const literal = await page(`?q=${encodeURIComponent('50%_')}`);
    expect(literal.entries.map((e) => e.partName)).toEqual(['Banda 50%_extra']);
    expect((await page(`?q=${encodeURIComponent('%')}`)).entries.map((e) => e.id)).toEqual([7]);
  });

  test('invalid parameters answer 400', async () => {
    for (const q of [
      '?kind=delete',
      '?origin=claude',
      '?since=yesterday',
      '?before=0',
      '?before=abc',
      `?q=${'x'.repeat(101)}`,
      '?q=',
      '?limit=500',
    ]) {
      const res = await get(q);
      expect({ q, status: res.status }).toEqual({ q, status: 400 });
      expect(await res.json()).toEqual({ error: 'invalid_request' });
    }
  });
});

test('CA-7: values come as objects; the origin text is returned as stored', async () => {
  const [e] = (await page('?kind=deactivate&origin=proposal')).entries;
  expect(e?.oldValue).toEqual({ active: true });
  expect(e?.newValue).toEqual({ active: false });
  expect(e?.originText).toBe('<script>alert(1)</script>');
  const [p] = (await page('?kind=price')).entries;
  expect(p?.newValue).toEqual({ buy_cents: 200, margin_bp: 3550, sell_cents: 500 });
});

test('CA-3: no route changes entries', async () => {
  for (const method of ['PUT', 'PATCH', 'DELETE', 'POST']) {
    const res = await app.request(
      '/api/admin/audit',
      { method, headers: { Cookie: COOKIE, Origin: 'http://localhost' } },
      env,
    );
    expect({ method, status: res.status }).toEqual({ method, status: 404 });
  }
});
