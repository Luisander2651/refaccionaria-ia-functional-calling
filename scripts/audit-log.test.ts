import { afterAll, beforeAll, expect, test } from 'bun:test';
import { containsPattern } from '../src/worker/db/audit';
import type { Env } from '../src/worker/env';
import { insertTestAdmin } from '../src/worker/testing/admins';
import { createLocalEnv } from '../src/worker/testing/localEnv';

// Spec 004: CA-1 (table) and CA-2 (append-only in the database).
let env: Env;
let dispose: () => Promise<void>;
let adminId: string;
beforeAll(async () => {
  ({ env, dispose } = await createLocalEnv());
  adminId = await insertTestAdmin(env, 'admin@example.com', 'pw');
});
afterAll(() => dispose());

async function insertRow(): Promise<number> {
  const r = await env.DB.prepare(
    `INSERT INTO audit_log (at, admin_id, admin_email, kind, part_id, part_name, old_value, new_value, origin)
     VALUES (?, ?, 'admin@example.com', 'deactivate', '00000000-0000-4000-8000-000000000001', 'Rodillo', '{"active":true}', '{"active":false}', 'manual')
     RETURNING id`,
  )
    .bind(new Date().toISOString(), adminId)
    .first<{ id: number }>();
  return (r as { id: number }).id;
}

test('CA-1: audit_log has the columns of the spec', async () => {
  const cols = (
    await env.DB.prepare('PRAGMA table_info(audit_log)').all<{ name: string }>()
  ).results.map((c) => c.name);
  expect(cols).toEqual([
    'id',
    'at',
    'admin_id',
    'admin_email',
    'kind',
    'part_id',
    'part_name',
    'old_value',
    'new_value',
    'origin',
    'proposal_id',
    'origin_text',
  ]);
});

test('CA-2: the database refuses UPDATE and DELETE on audit_log; the row stays', async () => {
  const id = await insertRow();
  const before = await env.DB.prepare('SELECT * FROM audit_log WHERE id = ?').bind(id).first();
  await expect(
    env.DB.prepare("UPDATE audit_log SET part_name = 'otro' WHERE id = ?").bind(id).run(),
  ).rejects.toThrow(/append-only/);
  await expect(env.DB.prepare('DELETE FROM audit_log WHERE id = ?').bind(id).run()).rejects.toThrow(
    /append-only/,
  );
  await expect(env.DB.prepare('DELETE FROM audit_log').run()).rejects.toThrow(/append-only/);
  expect(await env.DB.prepare('SELECT * FROM audit_log WHERE id = ?').bind(id).first()).toEqual(
    before,
  );
});

test('containsPattern escapes LIKE wildcards and lowercases', () => {
  expect(containsPattern('Rodillo 8"')).toBe('%rodillo 8"%');
  expect(containsPattern('50%_x\\')).toBe('%50\\%\\_x\\\\%');
});
