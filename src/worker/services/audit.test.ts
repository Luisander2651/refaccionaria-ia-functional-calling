import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import type { NewAuditEntry } from '../../../shared/audit';
import { db } from '../db/client';
import { admins } from '../db/schema';
import type { Env } from '../env';
import { insertTestAdmin } from '../testing/admins';
import { createLocalEnv } from '../testing/localEnv';
import { auditStatement, readAudit } from './audit';

// Spec 004: CA-4 (same batch as the change; invalid entries refused).
let env: Env;
let dispose: () => Promise<void>;
let adminId: string;
beforeAll(async () => {
  ({ env, dispose } = await createLocalEnv());
  adminId = await insertTestAdmin(env, 'admin@example.com', 'pw');
});
afterAll(() => dispose());

const PART = '00000000-0000-4000-8000-000000000001';
const entry = (over: Partial<NewAuditEntry> = {}): NewAuditEntry => ({
  at: '2026-12-08T12:00:00.000Z',
  adminId,
  adminEmail: 'admin@example.com',
  kind: 'price',
  partId: PART,
  partName: 'Rodillo de masa 8"',
  oldValue: { buy_cents: 123_700, margin_bp: 3500, sell_cents: 167_000 },
  newValue: { buy_cents: 130_000, margin_bp: 3500, sell_cents: 175_500 },
  origin: 'manual',
  proposalId: null,
  originText: null,
  ...over,
});
const count = async () =>
  (
    (await env.DB.prepare('SELECT count(*) AS n FROM audit_log').first<{ n: number }>()) as {
      n: number;
    }
  ).n;
const adminCount = async () =>
  (
    (await env.DB.prepare('SELECT count(*) AS n FROM admins').first<{ n: number }>()) as {
      n: number;
    }
  ).n;

describe('CA-4: same batch as the change', () => {
  test('the change and its entry are both written', async () => {
    const d = db(env.DB);
    const n = await count();
    const a = await adminCount();
    // A stand-in "change" (the catalog tables come in spec 006): inserting another admin.
    await d.batch([
      d.insert(admins).values({
        id: 'second-admin',
        email: 'second@example.com',
        password_hash: 'x',
        password_salt: 'x',
        password_iterations: 1,
        created_at: '2026-12-08T12:00:00.000Z',
        updated_at: '2026-12-08T12:00:00.000Z',
      }),
      auditStatement(d, entry()),
    ]);
    expect(await count()).toBe(n + 1);
    expect(await adminCount()).toBe(a + 1);
  });

  test('when another statement of the batch fails, neither is written', async () => {
    const d = db(env.DB);
    const n = await count();
    const a = await adminCount();
    await expect(
      d.batch([
        auditStatement(d, entry({ partName: 'should not stay' })),
        // Duplicate primary key: fails, so the whole batch rolls back.
        d.insert(admins).values({
          id: adminId,
          email: 'dup@example.com',
          password_hash: 'x',
          password_salt: 'x',
          password_iterations: 1,
          created_at: '2026-12-08T12:00:00.000Z',
          updated_at: '2026-12-08T12:00:00.000Z',
        }),
      ]),
    ).rejects.toThrow();
    expect(await count()).toBe(n);
    expect(await adminCount()).toBe(a);
  });

  test('invalid entries are refused before anything is built', () => {
    const d = db(env.DB);
    const bad: Partial<NewAuditEntry>[] = [
      { kind: 'nope' as never },
      { newValue: { buy_cents: 1, margin_bp: 1, sell_cents: 1, color: 'red' } as never },
      { newValue: { buy_cents: 1 } },
      { kind: 'create', oldValue: { name: 'x' } },
      { kind: 'deactivate', oldValue: { active: false }, newValue: { active: false } },
      { kind: 'edit', oldValue: { name: 'a' }, newValue: { brand: 'b' } },
      { origin: 'proposal', proposalId: null },
      { origin: 'manual', proposalId: 'p-1' },
      { origin: 'manual', originText: 'from a note' },
      { originText: 'x'.repeat(501), origin: 'proposal', proposalId: 'p-1' },
      { partId: 'not-a-uuid' },
      { at: 'yesterday' },
      { at: '2026-12-08T06:00:00-06:00' },
    ];
    for (const over of bad) expect(() => auditStatement(d, entry(over))).toThrow();
  });

  test('every kind with valid values is accepted, and times are stored as UTC with milliseconds', async () => {
    const d = db(env.DB);
    await d.batch([
      auditStatement(
        d,
        entry({
          kind: 'create',
          oldValue: null,
          newValue: {
            name: 'Banda',
            brand: 'Celorio',
            buy_cents: 1,
            margin_bp: 1,
            sell_cents: 500,
          },
        }),
      ),
      auditStatement(d, entry({ kind: 'edit', oldValue: { name: 'a' }, newValue: { name: 'b' } })),
      auditStatement(
        d,
        entry({ kind: 'deactivate', oldValue: { active: true }, newValue: { active: false } }),
      ),
      auditStatement(
        d,
        entry({
          kind: 'reactivate',
          oldValue: { active: false },
          newValue: { active: true },
          at: '2026-12-08T12:00:00Z',
          origin: 'proposal',
          proposalId: 'p-1',
          originText: 'Nota 28 nov',
        }),
      ),
    ]);
    const page = await readAudit(env, {});
    expect(page.entries[0]?.kind).toBe('reactivate');
    expect(page.entries[0]?.at).toBe('2026-12-08T12:00:00.000Z');
    expect(page.entries[0]?.originText).toBe('Nota 28 nov');
  });
});
