import { describe, expect, test } from 'bun:test';
import {
  CATALOG_PAGE_SIZE,
  CatalogBrandList,
  CatalogPartList,
  CatalogQuery,
  searchKey,
  searchWords,
} from './catalog';

const ID = '0b6f2c1e-5d4a-4c3b-9a8f-1e2d3c4b5a69';

describe('searchKey (decision 037)', () => {
  test('drops capitals, accents and extra spaces', () => {
    expect(searchKey('  Cámara  DE gas ')).toBe('camara de gas');
    expect(searchKey('PIÑÓN ÜNICO')).toBe('pinon unico');
    expect(searchKey('Rodillo 8"')).toBe('rodillo 8"');
  });

  test('searchWords splits the key; empty text has no words', () => {
    expect(searchWords(' masa   Rodíllo ')).toEqual(['masa', 'rodillo']);
    expect(searchWords('   ')).toEqual([]);
  });
});

describe('CatalogQuery (CA-5)', () => {
  test('accepts the empty query and the three keys', () => {
    expect(CatalogQuery.parse({})).toEqual({});
    expect(CatalogQuery.parse({ q: ' rodillo ', brandId: ID, page: '2' })).toEqual({
      q: 'rodillo',
      brandId: ID,
      page: 2,
    });
  });

  test.each([
    [{ q: 'x'.repeat(101) }],
    [{ q: 'a b c d e f g h i' }],
    [{ q: '   ' }],
    [{ brandId: 'not-a-uuid' }],
    [{ page: '0' }],
    [{ page: '1.5' }],
    [{ sort: 'name' }],
  ])('refuses %j', (query) => {
    expect(CatalogQuery.safeParse(query).success).toBe(false);
  });

  test('eight words are allowed', () => {
    expect(CatalogQuery.safeParse({ q: 'a b c d e f g h' }).success).toBe(true);
  });
});

describe('public answers (CA-3, S-13)', () => {
  test('a part keeps only id, name, brand name and sell price', () => {
    const parsed = CatalogPartList.parse({
      parts: [
        {
          id: ID,
          name: 'Rodillo',
          brandId: ID,
          brandName: 'Celorio',
          buyCents: 100_00,
          marginBp: 3500,
          sellCents: 135_00,
          active: true,
          updatedAt: '2026-12-09T00:00:00.000Z',
        },
      ],
      total: 1,
      page: 1,
      pages: 1,
    });
    expect(Object.keys(parsed.parts[0] ?? {}).sort()).toEqual(
      ['brandName', 'id', 'name', 'sellCents'].sort(),
    );
  });

  test('a page has at most 24 parts', () => {
    const part = { id: ID, name: 'x', brandName: 'y', sellCents: 100 };
    const list = { parts: Array(CATALOG_PAGE_SIZE + 1).fill(part), total: 25, page: 1, pages: 2 };
    expect(CatalogPartList.safeParse(list).success).toBe(false);
  });

  test('a brand keeps only id and name', () => {
    const parsed = CatalogBrandList.parse({
      brands: [{ id: ID, name: 'Celorio', name_key: 'celorio', parts: 3 }],
    });
    expect(parsed.brands[0]).toEqual({ id: ID, name: 'Celorio' });
  });
});
