import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import type { Env } from '../env';
import { createLocalEnv } from '../testing/localEnv';
import { adminSession } from '../testing/session';
import type { Session } from './auth';
import { createBrand } from './brands';
import { createPart, getPart, setPartActive, updatePart } from './parts';

// Spec 008: CA-3 to CA-7 (prices from the rules, audit entries, stale edits, no deletion).
let env: Env;
let dispose: () => Promise<void>;
let session: Session;
let celorio: string;
let lenin: string;

beforeAll(async () => {
  ({ env, dispose } = await createLocalEnv());
  const s = await adminSession(env);
  session = { adminId: s.adminId, email: 'admin@example.com', tokenHash: 'x' };
  const a = await createBrand(env, 'Celorio');
  const b = await createBrand(env, 'Lenin');
  if (a.kind !== 'ok' || b.kind !== 'ok') throw new Error('setup');
  celorio = a.brand.id;
  lenin = b.brand.id;
});
afterAll(() => dispose());

type Row = {
  kind: string;
  old_value: string | null;
  new_value: string;
  origin: string;
  admin_id: string;
};
const audit = async (partId: string) =>
  (
    await env.DB.prepare(
      'SELECT kind, old_value, new_value, origin, admin_id FROM audit_log WHERE part_id = ? ORDER BY id',
    )
      .bind(partId)
      .all<Row>()
  ).results;
const auditCount = async () =>
  (
    (await env.DB.prepare('SELECT count(*) AS n FROM audit_log').first<{ n: number }>()) as {
      n: number;
    }
  ).n;

async function newPart(
  over: Partial<{ name: string; buyCents: number; marginBp: number; sellCents: number }> = {},
) {
  const r = await createPart(env, session, {
    name: 'Rodillo de masa 8"',
    brandId: celorio,
    buyCents: 123_700,
    marginBp: 3500,
    ...over,
  });
  if (r.kind !== 'ok') throw new Error(`setup: ${r.kind}`);
  return r.part;
}

describe('CA-3: create', () => {
  test('margin → sell rounded up to $5; one create entry', async () => {
    const p = await newPart();
    expect(p).toMatchObject({
      buyCents: 123_700,
      marginBp: 3500,
      sellCents: 167_000,
      active: true,
      brandName: 'Celorio',
    });
    const rows = await audit(p.id);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.kind).toBe('create');
    expect(rows[0]?.old_value).toBeNull();
    expect(JSON.parse(rows[0]?.new_value as string)).toEqual({
      name: 'Rodillo de masa 8"',
      brand: 'Celorio',
      buy_cents: 123_700,
      margin_bp: 3500,
      sell_cents: 167_000,
    });
    expect(rows[0]?.origin).toBe('manual');
    expect(rows[0]?.admin_id).toBe(session.adminId);
  });
  test('sell → kept, margin derived', async () => {
    const p = await newPart({ marginBp: undefined, sellCents: 170_000 });
    expect(p).toMatchObject({ marginBp: 3743, sellCents: 170_000 });
  });
  test('refusals write nothing', async () => {
    const n = await auditCount();
    const base = { name: 'X', brandId: celorio, buyCents: 100 };
    expect(await createPart(env, session, { ...base })).toEqual({
      kind: 'invalid_price',
      reason: 'margin_or_sell_required',
    });
    expect(await createPart(env, session, { ...base, marginBp: 10, sellCents: 500 })).toEqual({
      kind: 'invalid_price',
      reason: 'margin_or_sell_required',
    });
    expect(await createPart(env, session, { ...base, sellCents: 99 })).toEqual({
      kind: 'invalid_price',
      reason: 'sell_below_buy',
    });
    expect(await createPart(env, session, { ...base, name: '  ', marginBp: 1 })).toEqual({
      kind: 'invalid',
    });
    expect(
      await createPart(env, session, { ...base, brandId: crypto.randomUUID(), marginBp: 1 }),
    ).toEqual({ kind: 'brand_not_found' });
    expect(await auditCount()).toBe(n);
  });
});

describe('CA-4 / CA-5: edit and its audit entries', () => {
  test('name + brand + price in one PATCH → an edit and a price entry; values recalculated', async () => {
    const p = await newPart({ name: 'Banda' });
    const r = await updatePart(env, session, p.id, {
      expectedUpdatedAt: p.updatedAt,
      name: 'Banda de lona',
      brandId: lenin,
      price: { buyCents: 130_000, marginBp: 3500 },
    });
    expect(r.kind).toBe('ok');
    if (r.kind !== 'ok') return;
    expect(r.part).toMatchObject({
      name: 'Banda de lona',
      brandName: 'Lenin',
      buyCents: 130_000,
      sellCents: 175_500,
    });
    expect(r.part.updatedAt > p.updatedAt).toBe(true);
    const rows = await audit(p.id);
    expect(rows.map((x) => x.kind)).toEqual(['create', 'edit', 'price']);
    expect(JSON.parse(rows[1]?.old_value as string)).toEqual({ name: 'Banda', brand: 'Celorio' });
    expect(JSON.parse(rows[1]?.new_value as string)).toEqual({
      name: 'Banda de lona',
      brand: 'Lenin',
    });
    expect(JSON.parse(rows[2]?.old_value as string)).toEqual({
      buy_cents: 123_700,
      margin_bp: 3500,
      sell_cents: 167_000,
    });
    expect(JSON.parse(rows[2]?.new_value as string)).toEqual({
      buy_cents: 130_000,
      margin_bp: 3500,
      sell_cents: 175_500,
    });
  });
  test('a no-op writes nothing', async () => {
    const p = await newPart({ name: 'Engrane' });
    const n = await auditCount();
    const r = await updatePart(env, session, p.id, {
      expectedUpdatedAt: p.updatedAt,
      name: ' Engrane ',
      brandId: celorio,
      price: { buyCents: 123_700, marginBp: 3500 },
    });
    expect(r).toEqual({ kind: 'ok', part: p });
    expect(await auditCount()).toBe(n);
  });
  test('a sell price sent with a margin is refused; nothing written', async () => {
    const p = await newPart({ name: 'Cortador' });
    const n = await auditCount();
    expect(
      await updatePart(env, session, p.id, {
        expectedUpdatedAt: p.updatedAt,
        price: { buyCents: 100_000, marginBp: 10, sellCents: 1 },
      }),
    ).toEqual({ kind: 'invalid_price', reason: 'margin_or_sell_required' });
    expect(await auditCount()).toBe(n);
  });
});

describe('CA-6: stale edits', () => {
  test('an old stamp: 409 stale, nothing written', async () => {
    const p = await newPart({ name: 'Quemador' });
    const first = await updatePart(env, session, p.id, {
      expectedUpdatedAt: p.updatedAt,
      name: 'Quemador 6',
    });
    expect(first.kind).toBe('ok');
    const n = await auditCount();
    expect(
      await updatePart(env, session, p.id, { expectedUpdatedAt: p.updatedAt, name: 'Otro' }),
    ).toEqual({ kind: 'stale' });
    expect(await setPartActive(env, session, p.id, false, p.updatedAt)).toEqual({ kind: 'stale' });
    expect(await auditCount()).toBe(n);
    expect((await getPart(env, p.id))?.name).toBe('Quemador 6');
  });
  test('two racing edits with the same stamp: one wins, one stale, one audit entry', async () => {
    const p = await newPart({ name: 'Termopar' });
    const n = await auditCount();
    const now = new Date(Date.parse(p.updatedAt) + 60_000); // same "now" for both: same new stamp
    const [a, b] = await Promise.all([
      updatePart(env, session, p.id, { expectedUpdatedAt: p.updatedAt, name: 'Termopar A' }, now),
      updatePart(env, session, p.id, { expectedUpdatedAt: p.updatedAt, name: 'Termopar B' }, now),
    ]);
    expect([a.kind, b.kind].sort()).toEqual(['ok', 'stale']);
    expect(await auditCount()).toBe(n + 1);
    const final = await getPart(env, p.id);
    const rows = await audit(p.id);
    expect(JSON.parse(rows.at(-1)?.new_value as string).name).toBe(final?.name);
  });
});

describe('CA-7: deactivate and reactivate', () => {
  test('flip active with an entry each; already → 409 and nothing written', async () => {
    const p = await newPart({ name: 'Chumacera' });
    const off = await setPartActive(env, session, p.id, false, p.updatedAt);
    expect(off.kind === 'ok' && off.part.active).toBe(false);
    if (off.kind !== 'ok') return;
    const n = await auditCount();
    expect(await setPartActive(env, session, p.id, false, off.part.updatedAt)).toEqual({
      kind: 'already',
    });
    expect(await auditCount()).toBe(n);
    const on = await setPartActive(env, session, p.id, true, off.part.updatedAt);
    expect(on.kind === 'ok' && on.part.active).toBe(true);
    expect((await audit(p.id)).map((x) => x.kind)).toEqual(['create', 'deactivate', 'reactivate']);
  });
});

describe('spec 009 CA-8: the search key follows the name', () => {
  const key = async (id: string) =>
    (
      await env.DB.prepare('SELECT search_key FROM parts WHERE id = ?')
        .bind(id)
        .first<{ search_key: string }>()
    )?.search_key;

  test('create and rename write it; a price-only edit or deactivation keeps it', async () => {
    const r = await createPart(env, session, {
      name: '  Cámara   DE gas ',
      brandId: celorio,
      buyCents: 100_00,
      marginBp: 3500,
    });
    if (r.kind !== 'ok') throw new Error(r.kind);
    expect(await key(r.part.id)).toBe('camara de gas');

    const renamed = await updatePart(env, session, r.part.id, {
      expectedUpdatedAt: r.part.updatedAt,
      name: 'Émbolo de PIÑÓN',
    });
    if (renamed.kind !== 'ok') throw new Error(renamed.kind);
    expect(await key(r.part.id)).toBe('embolo de pinon');

    const priced = await updatePart(env, session, r.part.id, {
      expectedUpdatedAt: renamed.part.updatedAt,
      price: { buyCents: 120_00, marginBp: 3500 },
    });
    if (priced.kind !== 'ok') throw new Error(priced.kind);
    const off = await setPartActive(env, session, r.part.id, false, priced.part.updatedAt);
    expect(off.kind).toBe('ok');
    expect(await key(r.part.id)).toBe('embolo de pinon');
  });
});
