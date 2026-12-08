import { expect, test } from 'bun:test';
import { BRAND_NAME_MAX, BrandName, brandKey } from './brands';

test('spec 005 CA-2: names that differ only in capitals, accents or spaces share a key', () => {
  for (const name of ['Lenin', 'lenin', 'LENÍN', ' Lenin ', 'Lenín', 'lénin']) {
    expect(brandKey(name)).toBe('lenin');
  }
  expect(brandKey('  Celorio   Hermanos ')).toBe('celorio hermanos');
  expect(brandKey('Muñoz')).toBe('munoz');
  expect(brandKey('Celorio')).not.toBe(brandKey('Verdugo'));
});

test('spec 005 CA-6: BrandName tidies and bounds the name', () => {
  expect(BrandName.parse('  Celorio   Hermanos ')).toBe('Celorio Hermanos');
  expect(BrandName.safeParse('   ').success).toBe(false);
  expect(BrandName.safeParse('x'.repeat(BRAND_NAME_MAX)).success).toBe(true);
  expect(BrandName.safeParse('x'.repeat(BRAND_NAME_MAX + 1)).success).toBe(false);
});
