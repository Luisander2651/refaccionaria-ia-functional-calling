import { afterAll, beforeAll, expect, test } from 'bun:test';
import type { Env } from '../src/worker/env';
import { createBrand } from '../src/worker/services/brands';
import { createLocalEnv } from '../src/worker/testing/localEnv';

// Spec 006 CA-10: the database itself refuses impossible prices and unknown brands.
let env: Env;
let dispose: () => Promise<void>;
let brandId: string;
beforeAll(async () => {
  ({ env, dispose } = await createLocalEnv());
  const b = await createBrand(env, 'Celorio');
  if (b.kind !== 'ok') throw new Error('setup');
  brandId = b.brand.id;
});
afterAll(() => dispose());

const insert = (o: { brand?: string; buy: number; margin: number; sell: number }) =>
  env.DB.prepare(
    `INSERT INTO parts (id, name, brand_id, buy_cents, margin_bp, sell_cents, created_at, updated_at)
     VALUES (?, 'Rodillo', ?, ?, ?, ?, '2026-12-08T00:00:00.000Z', '2026-12-08T00:00:00.000Z')`,
  )
    .bind(crypto.randomUUID(), o.brand ?? brandId, o.buy, o.margin, o.sell)
    .run();

test('a valid part is stored, active by default', async () => {
  await insert({ buy: 123_700, margin: 3500, sell: 167_000 });
  const row = await env.DB.prepare('SELECT active FROM parts LIMIT 1').first<{ active: number }>();
  expect(row?.active).toBe(1);
});

test('buy 0, negative margin, sell below buy and unknown brand are refused', async () => {
  await expect(insert({ buy: 0, margin: 0, sell: 500 })).rejects.toThrow(/CHECK/);
  await expect(insert({ buy: -5, margin: 0, sell: 500 })).rejects.toThrow(/CHECK/);
  await expect(insert({ buy: 100, margin: -1, sell: 500 })).rejects.toThrow(/CHECK/);
  await expect(insert({ buy: 600, margin: 0, sell: 500 })).rejects.toThrow(/CHECK/);
  await expect(
    insert({ brand: crypto.randomUUID(), buy: 100, margin: 0, sell: 500 }),
  ).rejects.toThrow(/FOREIGN KEY/);
});
