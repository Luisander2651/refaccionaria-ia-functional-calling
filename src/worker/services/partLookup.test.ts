import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { toolWords } from '../../../shared/mcp';
import type { Env } from '../env';
import { createLocalEnv } from '../testing/localEnv';
import { insertTestPart } from '../testing/session';
import { createBrand } from './brands';
import {
  brandMatches,
  keyWords,
  nameScore,
  partDetailForAdmin,
  SCORE,
  searchPartsForAdmin,
  withinEdits,
  wordScore,
} from './partLookup';

// Spec 018 (decision 047): the tool search, pure rules first, then over D1.

describe('matching rules', () => {
  test('toolWords drops capitals, accents and punctuation', () => {
    expect(toolWords('  Rod. SUP. Cámara 3/4"  ')).toEqual(['rod', 'sup', 'camara', '3', '4']);
    expect(toolWords('...')).toEqual([]);
    expect(keyWords('rod. sup. 3/4"')).toEqual(['rod', 'sup', '3', '4']);
  });

  test('withinEdits counts changed, missing and extra letters', () => {
    expect(withinEdits('rodilo', 'rodillo', 1)).toBe(true);
    expect(withinEdits('rodiyo', 'rodillo', 2)).toBe(true);
    expect(withinEdits('rodiyo', 'rodillo', 1)).toBe(false);
    expect(withinEdits('abc', 'abcdef', 2)).toBe(false);
  });

  test('wordScore: exact, abbreviation, contained, spelling, none', () => {
    expect(wordScore('rodillo', 'rodillo')).toBe(SCORE.exact);
    expect(wordScore('rod', 'rodillo')).toBe(SCORE.prefix);
    expect(wordScore('dill', 'rodillo')).toBe(SCORE.contains);
    expect(wordScore('rodilo', 'rodillo')).toBe(SCORE.spelling); // 6 letters, 1 edit
    expect(wordScore('rodiyoo', 'rodillo')).toBe(SCORE.spelling); // 7 letters, 2 edits
    expect(wordScore('rodiyo', 'rodillo')).toBe(0); // 6 letters, 2 edits
    expect(wordScore('r', 'rodillo')).toBe(0); // one letter: exact only
    expect(wordScore('gaz', 'gas')).toBe(0); // 3 letters: no spelling tolerance
  });

  test('nameScore averages the words; needs at least half of them', () => {
    expect(nameScore(['rodillo', 'superior'], toolWords('Rodillo superior'))).toBe(1);
    expect(nameScore(['rod', 'sup'], keyWords('rodillo superior'))).toBe(0.9);
    expect(nameScore(['rodillo', 'pza'], toolWords('Rodillo superior'))).toBe(0.5); // 1 of 2: enough
    expect(nameScore(['rodillo', 'pza', 'xx'], toolWords('Rodillo superior'))).toBeNull(); // 1 of 3
  });

  test('brandMatches needs every brand word', () => {
    expect(brandMatches(['verastegui'], toolWords('Verástegui'))).toBe(true);
    expect(brandMatches(['veras'], toolWords('Verástegui'))).toBe(true);
    expect(brandMatches(['verastegui', 'hnos'], toolWords('Verástegui'))).toBe(false);
  });
});

describe('over D1', () => {
  let env: Env;
  let dispose: () => Promise<void>;
  let verastegui = '';
  let celorio = '';
  const ids: Record<string, string> = {};

  beforeAll(async () => {
    ({ env, dispose } = await createLocalEnv());
    const v = await createBrand(env, 'Verástegui');
    const c = await createBrand(env, 'Celorio');
    if (v.kind !== 'ok' || c.kind !== 'ok') throw new Error('setup');
    verastegui = v.brand.id;
    celorio = c.brand.id;
    ids.sup = await insertTestPart(env, verastegui, 'Rodillo superior');
    ids.inf = await insertTestPart(env, celorio, 'Rodillo inferior', { active: false });
    ids.gas = await insertTestPart(env, celorio, 'Cámara de gas');
    ids.rodillos = await insertTestPart(env, celorio, 'Rodillos');
    for (let i = 0; i < 30; i++) await insertTestPart(env, verastegui, `Banda ${i}`);
  }, 30_000);
  afterAll(() => dispose());

  async function search(input: Parameters<typeof searchPartsForAdmin>[1]) {
    const out = await searchPartsForAdmin(env, input);
    if (!out) throw new Error('null');
    return out;
  }

  test('CA-2: by name, inactive parts included and marked, with prices as text and cents', async () => {
    const out = await search({ consulta: 'rodillo' });
    const byId = new Map(out.resultados.map((r) => [r.id, r]));
    expect(byId.get(ids.sup as string)).toMatchObject({
      nombre: 'Rodillo superior',
      marca: 'Verástegui',
      compra: '$1,000.00',
      compraCents: 100000,
      margen: '35 %',
      margenBp: 3500,
      venta: '$1,350.00',
      ventaCents: 135000,
      activa: true,
      coincidencia: 1,
    });
    expect(byId.get(ids.inf as string)?.activa).toBe(false);
  });

  test('CA-2: accents, capitals and word order do not matter', async () => {
    const out = await search({ consulta: 'GAS camara DE' });
    expect(out.resultados[0]?.id).toBe(ids.gas as string);
  });

  test('CA-3: abbreviations, with or without dots', async () => {
    for (const consulta of ['rod sup', 'rod. sup.']) {
      expect((await search({ consulta })).resultados[0]?.id).toBe(ids.sup as string);
    }
  });

  test('CA-4: spelling mistakes are found; exact matches rank higher', async () => {
    expect((await search({ consulta: 'rodiyoo superior' })).resultados[0]?.id).toBe(
      ids.sup as string,
    );
    expect((await search({ consulta: 'rodiyo superior' })).resultados[0]?.id).toBe(
      ids.sup as string,
    );
    const out = await search({ consulta: 'rodilo' });
    expect(out.resultados.map((r) => r.id)).toContain(ids.sup as string);
    const exact = await search({ consulta: 'rodillos' });
    expect(exact.resultados[0]).toMatchObject({ id: ids.rodillos, coincidencia: 1 });
    const scores = exact.resultados.map((r) => r.coincidencia);
    expect(scores).toEqual([...scores].sort((a, b) => b - a));
  });

  test('CA-5: brand filter with and without a query; neither is refused', async () => {
    const withQuery = await search({ consulta: 'rodillo', marca: 'verastegui' });
    expect(withQuery.resultados.map((r) => r.id)).toEqual([ids.sup as string]);
    const brandOnly = await search({ marca: 'CELORIO', limite: 50 });
    expect(brandOnly.total).toBe(3);
    expect(brandOnly.resultados.every((r) => r.marca === 'Celorio' && r.coincidencia === 1)).toBe(
      true,
    );
    expect(await searchPartsForAdmin(env, {})).toBeNull();
    expect(await searchPartsForAdmin(env, { consulta: '...' })).toBeNull();
  });

  test('CA-6: 20 by default, total counts every match, up to 50', async () => {
    const out = await search({ consulta: 'banda' });
    expect(out.resultados).toHaveLength(20);
    expect(out.total).toBe(30);
    expect((await search({ consulta: 'banda', limite: 50 })).resultados).toHaveLength(30);
  });

  test('CA-7: detail of a part, null for an unknown id', async () => {
    const out = await partDetailForAdmin(env, ids.inf as string);
    expect(out?.refaccion).toMatchObject({ nombre: 'Rodillo inferior', activa: false });
    expect(out?.refaccion.actualizada).toMatch(/^\d{4}-\d\d-\d\dT/);
    expect(await partDetailForAdmin(env, crypto.randomUUID())).toBeNull();
  });
});
