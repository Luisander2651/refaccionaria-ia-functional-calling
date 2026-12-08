/**
 * Part use cases for the panel (spec 008; decisions 004, 006, 012, 019, 029, 031, 032).
 * - Every price comes from `shared/pricing.ts`; values computed by the client are never used.
 * - Every change goes in ONE D1 batch with its audit entries (A-4, S-12). Edits carry the stamp
 *   the admin saw: the guarded audit inserts go first and the guarded update last, so a stale
 *   or racing edit writes nothing at all.
 */
import type { AuditValue, NewAuditEntry } from '../../../shared/audit';
import {
  type CreatePartBody,
  PART_PAGE_SIZE,
  type PanelPart,
  type PartList,
  type PartListQuery,
  PartName,
  type PriceInput,
} from '../../../shared/parts';
import { type Price, type PriceError, priceFromInput } from '../../../shared/pricing';
import { db } from '../db/client';
import {
  countPartRows,
  findPartRow,
  insertPartStatement,
  listPartRows,
  type PartRow,
  updatePartStatement,
} from '../db/parts';
import type { Env } from '../env';
import { auditStatement, auditStatementIfPartUnchanged } from './audit';
import type { Session } from './auth';
import { getBrand } from './brands';

export type PartResult =
  | { kind: 'ok'; part: PanelPart }
  | { kind: 'invalid' }
  | { kind: 'invalid_price'; reason: PriceError }
  | { kind: 'brand_not_found' }
  | { kind: 'not_found' }
  | { kind: 'stale' }
  | { kind: 'already' };

const toPart = (r: PartRow): PanelPart => ({
  id: r.id,
  name: r.name,
  brandId: r.brand_id,
  brandName: r.brand_name,
  buyCents: r.buy_cents,
  marginBp: r.margin_bp,
  sellCents: r.sell_cents,
  active: r.active,
  updatedAt: r.updated_at,
});

const priceOf = (r: PartRow): Price => ({
  buyCents: r.buy_cents,
  marginBp: r.margin_bp,
  sellCents: r.sell_cents,
});

const priceValue = (p: Price): AuditValue => ({
  buy_cents: p.buyCents,
  margin_bp: p.marginBp,
  sell_cents: p.sellCents,
});

/**
 * A new `updated_at`, strictly after the old one so it always changes (two saves in the same
 * millisecond would otherwise keep the stamp).
 */
function nextStamp(now: Date, previous: string): string {
  const t = Math.max(now.getTime(), Date.parse(previous) + 1);
  return new Date(t).toISOString();
}

export async function listParts(env: Env, query: PartListQuery): Promise<PartList> {
  const filter = {
    q: query.q,
    brandId: query.brandId,
    status: query.status ?? 'active',
    sort: query.sort ?? 'recent',
  } as const;
  const total = await countPartRows(env.DB, filter);
  const pages = Math.max(1, Math.ceil(total / PART_PAGE_SIZE));
  const page = Math.min(query.page ?? 1, pages);
  const rows = await listPartRows(env.DB, filter, PART_PAGE_SIZE, (page - 1) * PART_PAGE_SIZE);
  return { parts: rows.map(toPart), total, page, pages };
}

export async function getPart(env: Env, id: string): Promise<PanelPart | null> {
  const row = await findPartRow(env.DB, id);
  return row ? toPart(row) : null;
}

const entryBase = (session: Session, at: string) =>
  ({
    at,
    adminId: session.adminId,
    adminEmail: session.email,
    origin: 'manual',
    proposalId: null,
    originText: null,
  }) as const;

export async function createPart(
  env: Env,
  session: Session,
  body: CreatePartBody,
  now = new Date(),
): Promise<PartResult> {
  const name = PartName.safeParse(body.name);
  if (!name.success) return { kind: 'invalid' };
  const price = priceFromInput({
    buyCents: body.buyCents,
    marginBp: body.marginBp,
    sellCents: body.sellCents,
  });
  if (!price.ok) return { kind: 'invalid_price', reason: price.reason };
  const brand = await getBrand(env, body.brandId);
  if (!brand) return { kind: 'brand_not_found' };

  const id = crypto.randomUUID();
  const at = now.toISOString();
  const d = db(env.DB);
  const entry: NewAuditEntry = {
    ...entryBase(session, at),
    kind: 'create',
    partId: id,
    partName: name.data,
    oldValue: null,
    newValue: { name: name.data, brand: brand.name, ...priceValue(price.price) },
  };
  await d.batch([
    insertPartStatement(d, { id, name: name.data, brandId: brand.id, ...price.price, now: at }),
    auditStatement(d, entry),
  ]);
  const created = await getPart(env, id);
  return created ? { kind: 'ok', part: created } : { kind: 'not_found' };
}

export async function updatePart(
  env: Env,
  session: Session,
  id: string,
  body: { expectedUpdatedAt: string; name?: string; brandId?: string; price?: PriceInput },
  now = new Date(),
): Promise<PartResult> {
  const current = await findPartRow(env.DB, id);
  if (!current) return { kind: 'not_found' };
  if (current.updated_at !== body.expectedUpdatedAt) return { kind: 'stale' };

  let name = current.name;
  if (body.name !== undefined) {
    const parsed = PartName.safeParse(body.name);
    if (!parsed.success) return { kind: 'invalid' };
    name = parsed.data;
  }
  let brand = { id: current.brand_id, name: current.brand_name };
  if (body.brandId !== undefined && body.brandId !== current.brand_id) {
    const found = await getBrand(env, body.brandId);
    if (!found) return { kind: 'brand_not_found' };
    brand = found;
  }
  let price = priceOf(current);
  if (body.price !== undefined) {
    const p = priceFromInput(body.price);
    if (!p.ok) return { kind: 'invalid_price', reason: p.reason };
    price = p.price;
  }

  const old = priceOf(current);
  const nameChanged = name !== current.name;
  const brandChanged = brand.id !== current.brand_id;
  const priceChanged =
    price.buyCents !== old.buyCents ||
    price.marginBp !== old.marginBp ||
    price.sellCents !== old.sellCents;
  if (!nameChanged && !brandChanged && !priceChanged) return { kind: 'ok', part: toPart(current) };

  const stamp = nextStamp(now, current.updated_at);
  const base = { ...entryBase(session, stamp), partId: id, partName: name };
  const d = db(env.DB);
  const audits = [];
  if (nameChanged || brandChanged) {
    const oldValue: AuditValue = {};
    const newValue: AuditValue = {};
    if (nameChanged) {
      oldValue.name = current.name;
      newValue.name = name;
    }
    if (brandChanged) {
      oldValue.brand = current.brand_name;
      newValue.brand = brand.name;
    }
    audits.push(
      auditStatementIfPartUnchanged(
        d,
        { ...base, kind: 'edit', oldValue, newValue },
        current.updated_at,
      ),
    );
  }
  if (priceChanged) {
    audits.push(
      auditStatementIfPartUnchanged(
        d,
        { ...base, kind: 'price', oldValue: priceValue(old), newValue: priceValue(price) },
        current.updated_at,
      ),
    );
  }
  const update = updatePartStatement(d, id, current.updated_at, {
    name,
    brand_id: brand.id,
    buy_cents: price.buyCents,
    margin_bp: price.marginBp,
    sell_cents: price.sellCents,
    updated_at: stamp,
  });
  // Audit inserts first, guarded update last (decision 032).
  const results = await d.batch([...audits, update] as unknown as Parameters<typeof d.batch>[0]);
  if (!wasApplied(results.at(-1))) return { kind: 'stale' };
  const updated = await getPart(env, id);
  return updated ? { kind: 'ok', part: updated } : { kind: 'not_found' };
}

export async function setPartActive(
  env: Env,
  session: Session,
  id: string,
  active: boolean,
  expectedUpdatedAt: string,
  now = new Date(),
): Promise<PartResult> {
  const current = await findPartRow(env.DB, id);
  if (!current) return { kind: 'not_found' };
  if (current.updated_at !== expectedUpdatedAt) return { kind: 'stale' };
  if (current.active === active) return { kind: 'already' };

  const stamp = nextStamp(now, current.updated_at);
  const d = db(env.DB);
  const entry: NewAuditEntry = {
    ...entryBase(session, stamp),
    kind: active ? 'reactivate' : 'deactivate',
    partId: id,
    partName: current.name,
    oldValue: { active: current.active },
    newValue: { active },
  };
  const update = updatePartStatement(d, id, current.updated_at, { active, updated_at: stamp });
  const results = await d.batch([
    auditStatementIfPartUnchanged(d, entry, current.updated_at),
    update,
  ]);
  if (!wasApplied(results.at(-1))) return { kind: 'stale' };
  const updated = await getPart(env, id);
  return updated ? { kind: 'ok', part: updated } : { kind: 'not_found' };
}

/** Whether the guarded update of a batch changed a row (D1 reports it in `meta.changes`). */
function wasApplied(result: unknown): boolean {
  const meta = (result as { meta?: { changes?: number } } | undefined)?.meta;
  return (meta?.changes ?? 0) > 0;
}
