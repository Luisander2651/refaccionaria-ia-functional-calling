import { expect, test } from 'bun:test';
import { AdminPart, PartName, PublicPart } from './parts';

// Spec 006 CA-9 (S-13): the public contract is an allow-list.
const admin: AdminPart = {
  id: '00000000-0000-4000-8000-000000000001',
  name: 'Rodillo de masa 8"',
  brandId: '00000000-0000-4000-8000-0000000000b1',
  brandName: 'Celorio',
  buyCents: 123_700,
  marginBp: 3500,
  sellCents: 167_000,
  active: true,
};

test('PublicPart keeps exactly id, name, brand name and sell price', () => {
  const out = PublicPart.parse({ ...AdminPart.parse(admin), buy_cents: 1, margin_bp: 2, cost: 3 });
  expect(Object.keys(out).sort()).toEqual(['brandName', 'id', 'name', 'sellCents']);
  expect(out.sellCents).toBe(167_000);
});

test('PublicPart never gains a buy, cost or margin key', () => {
  for (const key of Object.keys(PublicPart.shape)) {
    expect(key).not.toMatch(/buy|cost|margin|compra|costo/i);
  }
});

test('PartName tidies and bounds the name', () => {
  expect(PartName.parse('  Rodillo   de masa ')).toBe('Rodillo de masa');
  expect(PartName.safeParse('  ').success).toBe(false);
  expect(PartName.safeParse('x'.repeat(201)).success).toBe(false);
});
