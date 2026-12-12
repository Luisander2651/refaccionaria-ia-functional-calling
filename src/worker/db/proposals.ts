/**
 * Data access for proposals (spec 019; decisions 018, 020, 050), through Drizzle (decision 024).
 * Proposals live apart from the catalog: nothing here writes `parts`, `brands` or `audit_log`.
 *
 * D1 on the free plan allows 50 queries per request and 100 bound values per statement, so a
 * 200-line call never goes row by row: the lines travel as ONE bound JSON value and SQLite
 * unpacks them with `json_each` (Drizzle's `sql` tag; the JSON paths are constants).
 */
import { and, asc, type Column, count, desc, eq, gt, type SQL, sql } from 'drizzle-orm';
import { db } from './client';
import {
  admins,
  brands,
  deactivation_proposals,
  new_product_proposals,
  parts,
  price_proposals,
  proposal_batches,
} from './schema';

/** `<column> IN (the values of a JSON array)`, one bound value whatever the length. */
function inJson(column: Column, ids: string[]): SQL {
  return sql`${column} IN (SELECT value FROM json_each(${JSON.stringify(ids)}))`;
}

/** The parts named by a call, active or not, with their brand and current prices. */
export async function findPartsByIds(binding: D1Database, ids: string[]) {
  return db(binding)
    .select({
      id: parts.id,
      name: parts.name,
      brand_name: brands.name,
      buy_cents: parts.buy_cents,
      margin_bp: parts.margin_bp,
      sell_cents: parts.sell_cents,
      active: parts.active,
      updated_at: parts.updated_at,
    })
    .from(parts)
    .innerJoin(brands, eq(brands.id, parts.brand_id))
    .where(inJson(parts.id, ids));
}
export type ProposalPartRow = Awaited<ReturnType<typeof findPartsByIds>>[number];

/** The pending price proposals of these parts (the ones a new call supersedes). */
export async function findPendingPriceProposals(binding: D1Database, partIds: string[]) {
  return db(binding)
    .select({ id: price_proposals.id, part_id: price_proposals.part_id })
    .from(price_proposals)
    .where(and(eq(price_proposals.state, 'pending'), inJson(price_proposals.part_id, partIds)));
}

/** How many proposals an admin created after `since` (the 24-hour limit, decision 050). */
/**
 * How many proposals of every kind an admin created after `since` (the 24-hour limit, decisions
 * 050 and 053): one query, three counts through the admin's batches.
 */
export async function countProposalsSince(
  binding: D1Database,
  adminId: string,
  since: string,
): Promise<number> {
  const batches = sql`(SELECT ${proposal_batches.id} FROM ${proposal_batches} WHERE ${proposal_batches.admin_id} = ${adminId} AND ${proposal_batches.created_at} > ${since})`;
  const row = await db(binding)
    .select({
      n: sql<number>`(SELECT count(*) FROM ${price_proposals} WHERE ${price_proposals.batch_id} IN ${batches} AND ${price_proposals.created_at} > ${since})
        + (SELECT count(*) FROM ${new_product_proposals} WHERE ${new_product_proposals.batch_id} IN ${batches})
        + (SELECT count(*) FROM ${deactivation_proposals} WHERE ${deactivation_proposals.batch_id} IN ${batches})`,
    })
    .from(sql`(SELECT 1)`)
    .get();
  return Number(row?.n ?? 0);
}

export type NewBatch = { id: string; admin_id: string; origin: string; created_at: string };

/** One proposed line as it travels in the JSON value. */
export type NewPriceProposal = {
  id: string;
  partId: string;
  field: 'buy' | 'sell';
  percentBp: number | null;
  valueCents: number | null;
  currentBuy: number;
  currentMargin: number;
  currentSell: number;
  currentStamp: string;
  proposedBuy: number;
  proposedMargin: number;
  proposedSell: number;
  reason: string;
};

/**
 * Writes one call in ONE D1 batch (all or nothing): the batch row, the superseding of the
 * parts' pending price proposals (before the insert, so the new ones stay pending) and the new
 * proposals. Three statements whatever the number of lines.
 */
export async function writePriceProposals(
  binding: D1Database,
  batch: NewBatch,
  rows: NewPriceProposal[],
): Promise<void> {
  const d = db(binding);
  const json = JSON.stringify(rows);
  // The JSON path is a constant of this file, bound as a value like the rest.
  const field = (path: keyof NewPriceProposal, alias: string) =>
    sql`json_extract(value, ${`$.${path}`})`.as(alias);
  await d.batch([
    d.insert(proposal_batches).values({ ...batch, channel: 'mcp' }),
    d
      .update(price_proposals)
      .set({ state: 'superseded' })
      .where(
        and(
          eq(price_proposals.state, 'pending'),
          inJson(
            price_proposals.part_id,
            rows.map((r) => r.partId),
          ),
        ),
      ),
    d.insert(price_proposals).select(
      d
        .select({
          id: field('id', 'id'),
          batch_id: sql`${batch.id}`.as('batch_id'),
          part_id: field('partId', 'part_id'),
          field: field('field', 'field'),
          change_percent_bp: field('percentBp', 'change_percent_bp'),
          change_value_cents: field('valueCents', 'change_value_cents'),
          current_buy_cents: field('currentBuy', 'current_buy_cents'),
          current_margin_bp: field('currentMargin', 'current_margin_bp'),
          current_sell_cents: field('currentSell', 'current_sell_cents'),
          current_part_updated_at: field('currentStamp', 'current_part_updated_at'),
          proposed_buy_cents: field('proposedBuy', 'proposed_buy_cents'),
          proposed_margin_bp: field('proposedMargin', 'proposed_margin_bp'),
          proposed_sell_cents: field('proposedSell', 'proposed_sell_cents'),
          reason: field('reason', 'reason'),
          state: sql`'pending'`.as('state'),
          decided_by: sql`NULL`.as('decided_by'),
          decided_at: sql`NULL`.as('decided_at'),
          created_at: sql`${batch.created_at}`.as('created_at'),
        })
        .from(sql`json_each(${json})`),
    ),
  ]);
}

export type ProposalFilter = {
  state?: 'pending' | 'approved' | 'rejected' | 'superseded';
  batchId?: string;
  partId?: string;
};

function where(f: ProposalFilter): SQL | undefined {
  return and(
    f.state ? eq(price_proposals.state, f.state) : undefined,
    f.batchId ? eq(price_proposals.batch_id, f.batchId) : undefined,
    f.partId ? eq(price_proposals.part_id, f.partId) : undefined,
  );
}

/** Price proposals with their part, brand and batch, newest first. */
export async function listPriceProposalRows(binding: D1Database, f: ProposalFilter, limit: number) {
  return db(binding)
    .select({
      id: price_proposals.id,
      batch_id: price_proposals.batch_id,
      part_id: price_proposals.part_id,
      part_name: parts.name,
      brand_name: brands.name,
      field: price_proposals.field,
      current_buy_cents: price_proposals.current_buy_cents,
      current_margin_bp: price_proposals.current_margin_bp,
      current_sell_cents: price_proposals.current_sell_cents,
      proposed_buy_cents: price_proposals.proposed_buy_cents,
      proposed_margin_bp: price_proposals.proposed_margin_bp,
      proposed_sell_cents: price_proposals.proposed_sell_cents,
      reason: price_proposals.reason,
      origin: proposal_batches.origin,
      channel: proposal_batches.channel,
      state: price_proposals.state,
      created_at: price_proposals.created_at,
      decided_at: price_proposals.decided_at,
    })
    .from(price_proposals)
    .innerJoin(proposal_batches, eq(proposal_batches.id, price_proposals.batch_id))
    .innerJoin(parts, eq(parts.id, price_proposals.part_id))
    .innerJoin(brands, eq(brands.id, parts.brand_id))
    .where(where(f))
    .orderBy(desc(price_proposals.created_at), desc(price_proposals.id))
    .limit(limit);
}
export type PriceProposalRow = Awaited<ReturnType<typeof listPriceProposalRows>>[number];

export async function countPriceProposalRows(
  binding: D1Database,
  f: ProposalFilter,
): Promise<number> {
  const row = await db(binding).select({ n: count() }).from(price_proposals).where(where(f)).get();
  return row?.n ?? 0;
}

// ---- Spec 014: review and approval (decisions 032, 051) ----

/** A price proposal with its batch, the batch's admin and the part's CURRENT values. */
function reviewQuery(binding: D1Database, where: SQL) {
  return db(binding)
    .select({
      id: price_proposals.id,
      batch_id: price_proposals.batch_id,
      batch_origin: proposal_batches.origin,
      batch_channel: proposal_batches.channel,
      batch_created_at: proposal_batches.created_at,
      admin_email: admins.email,
      part_id: price_proposals.part_id,
      part_name: parts.name,
      brand_name: brands.name,
      field: price_proposals.field,
      change_percent_bp: price_proposals.change_percent_bp,
      change_value_cents: price_proposals.change_value_cents,
      stored_part_updated_at: price_proposals.current_part_updated_at,
      current_buy_cents: price_proposals.current_buy_cents,
      current_margin_bp: price_proposals.current_margin_bp,
      current_sell_cents: price_proposals.current_sell_cents,
      proposed_buy_cents: price_proposals.proposed_buy_cents,
      proposed_margin_bp: price_proposals.proposed_margin_bp,
      proposed_sell_cents: price_proposals.proposed_sell_cents,
      reason: price_proposals.reason,
      state: price_proposals.state,
      created_at: price_proposals.created_at,
      part_buy_cents: parts.buy_cents,
      part_margin_bp: parts.margin_bp,
      part_sell_cents: parts.sell_cents,
      part_active: parts.active,
      part_updated_at: parts.updated_at,
    })
    .from(price_proposals)
    .innerJoin(proposal_batches, eq(proposal_batches.id, price_proposals.batch_id))
    .innerJoin(admins, eq(admins.id, proposal_batches.admin_id))
    .innerJoin(parts, eq(parts.id, price_proposals.part_id))
    .innerJoin(brands, eq(brands.id, parts.brand_id))
    .where(where)
    .orderBy(
      desc(proposal_batches.created_at),
      asc(proposal_batches.id),
      asc(price_proposals.created_at),
      asc(price_proposals.id),
    );
}
export type ReviewRow = Awaited<ReturnType<typeof reviewQuery>>[number];

/** The batches with a pending proposal of any kind (specs 014, 029). */
const PENDING_BATCHES = sql`(SELECT ${price_proposals.batch_id} FROM ${price_proposals} WHERE ${price_proposals.state} = 'pending'
  UNION SELECT ${new_product_proposals.batch_id} FROM ${new_product_proposals} WHERE ${new_product_proposals.state} = 'pending'
  UNION SELECT ${deactivation_proposals.batch_id} FROM ${deactivation_proposals} WHERE ${deactivation_proposals.state} = 'pending')`;

/** Every price row of the batches that still have a pending proposal, newest batch first. */
export async function pendingBatchRows(binding: D1Database): Promise<ReviewRow[]> {
  return reviewQuery(binding, sql`${price_proposals.batch_id} IN ${PENDING_BATCHES}`);
}

/** The batches with a pending proposal of any kind, with their admin, newest first (spec 029). */
export async function pendingBatches(binding: D1Database) {
  return batchesWhere(binding, sql`${proposal_batches.id} IN ${PENDING_BATCHES}`);
}

export async function batchById(binding: D1Database, id: string) {
  return (await batchesWhere(binding, eq(proposal_batches.id, id)))[0] ?? null;
}

function batchesWhere(binding: D1Database, where: SQL) {
  return db(binding)
    .select({
      id: proposal_batches.id,
      origin: proposal_batches.origin,
      channel: proposal_batches.channel,
      created_at: proposal_batches.created_at,
      admin_email: admins.email,
    })
    .from(proposal_batches)
    .innerJoin(admins, eq(admins.id, proposal_batches.admin_id))
    .where(where)
    .orderBy(desc(proposal_batches.created_at), asc(proposal_batches.id));
}

/** New-product proposals with their matched brand and a possible duplicate (spec 029). */
function newProductQuery(binding: D1Database, where: SQL) {
  // A part with the proposal's name key now (decision 053): one, active ones first.
  const dupWhere = sql`FROM parts p WHERE p.search_key = ${new_product_proposals.name_key} ORDER BY p.active DESC, p.id LIMIT 1`;
  return db(binding)
    .select({
      id: new_product_proposals.id,
      batch_id: new_product_proposals.batch_id,
      name: new_product_proposals.name,
      buy_cents: new_product_proposals.buy_cents,
      brand_text: new_product_proposals.brand_text,
      brand_id: new_product_proposals.brand_id,
      brand_name: brands.name,
      dup_id: sql<string | null>`(SELECT p.id ${dupWhere})`,
      dup_name: sql<string | null>`(SELECT p.name ${dupWhere})`,
      dup_active: sql<number | null>`(SELECT p.active ${dupWhere})`,
      reason: new_product_proposals.reason,
      state: new_product_proposals.state,
      created_part_id: new_product_proposals.created_part_id,
      batch_origin: proposal_batches.origin,
    })
    .from(new_product_proposals)
    .innerJoin(proposal_batches, eq(proposal_batches.id, new_product_proposals.batch_id))
    .leftJoin(brands, eq(brands.id, new_product_proposals.brand_id))
    .where(where)
    .orderBy(asc(new_product_proposals.created_at), asc(new_product_proposals.id));
}
export type NewProductReviewDbRow = Awaited<ReturnType<typeof newProductQuery>>[number];

export function newProductRowsOfBatches(binding: D1Database, batchIds: string[]) {
  return newProductQuery(binding, inJson(new_product_proposals.batch_id, batchIds));
}

export async function newProductRow(binding: D1Database, id: string) {
  return (await newProductQuery(binding, eq(new_product_proposals.id, id)))[0] ?? null;
}

/** Deactivation proposals with their part's current state (spec 029). */
function deactivationQuery(binding: D1Database, where: SQL) {
  return db(binding)
    .select({
      id: deactivation_proposals.id,
      batch_id: deactivation_proposals.batch_id,
      part_id: deactivation_proposals.part_id,
      part_name: parts.name,
      brand_name: brands.name,
      part_active: parts.active,
      part_updated_at: parts.updated_at,
      reason: deactivation_proposals.reason,
      state: deactivation_proposals.state,
      batch_origin: proposal_batches.origin,
    })
    .from(deactivation_proposals)
    .innerJoin(proposal_batches, eq(proposal_batches.id, deactivation_proposals.batch_id))
    .innerJoin(parts, eq(parts.id, deactivation_proposals.part_id))
    .innerJoin(brands, eq(brands.id, parts.brand_id))
    .where(where)
    .orderBy(asc(deactivation_proposals.created_at), asc(deactivation_proposals.id));
}
export type DeactivationReviewDbRow = Awaited<ReturnType<typeof deactivationQuery>>[number];

export function deactivationRowsOfBatches(binding: D1Database, batchIds: string[]) {
  return deactivationQuery(binding, inJson(deactivation_proposals.batch_id, batchIds));
}

export async function deactivationRow(binding: D1Database, id: string) {
  return (await deactivationQuery(binding, eq(deactivation_proposals.id, id)))[0] ?? null;
}

export function priceRowsOfBatches(binding: D1Database, batchIds: string[]) {
  return reviewQuery(binding, inJson(price_proposals.batch_id, batchIds));
}

export async function reviewRowsOfBatch(binding: D1Database, batchId: string) {
  return reviewQuery(binding, eq(price_proposals.batch_id, batchId));
}

export async function reviewRow(binding: D1Database, id: string): Promise<ReviewRow | null> {
  return (await reviewQuery(binding, eq(price_proposals.id, id)))[0] ?? null;
}

/** Pending proposals of every kind (specs 014, 029). */
export async function countPending(binding: D1Database): Promise<number> {
  const row = await db(binding)
    .select({
      n: sql<number>`(SELECT count(*) FROM ${price_proposals} WHERE ${price_proposals.state} = 'pending')
        + (SELECT count(*) FROM ${new_product_proposals} WHERE ${new_product_proposals.state} = 'pending')
        + (SELECT count(*) FROM ${deactivation_proposals} WHERE ${deactivation_proposals.state} = 'pending')`,
    })
    .from(sql`(SELECT 1)`)
    .get();
  return Number(row?.n ?? 0);
}

export async function proposalStates(binding: D1Database, ids: string[]) {
  return db(binding)
    .select({ id: price_proposals.id, state: price_proposals.state })
    .from(price_proposals)
    .where(inJson(price_proposals.id, ids));
}

// ---- Spec 027: new-product and deactivation proposals ----

/** Brands whose key (decision 030) is one of these. */
export async function findBrandsByKeys(binding: D1Database, keys: string[]) {
  return db(binding)
    .select({ id: brands.id, name: brands.name, name_key: brands.name_key })
    .from(brands)
    .where(inJson(brands.name_key, keys));
}

/** Parts, active or not, whose search key is one of these (possible duplicates, decision 053). */
export async function findPartsBySearchKeys(binding: D1Database, keys: string[]) {
  return db(binding)
    .select({ id: parts.id, name: parts.name, active: parts.active, search_key: parts.search_key })
    .from(parts)
    .where(inJson(parts.search_key, keys))
    .orderBy(desc(parts.active), asc(parts.id));
}

export async function findPendingNewProducts(binding: D1Database, keys: string[]) {
  return db(binding)
    .select({ id: new_product_proposals.id, name_key: new_product_proposals.name_key })
    .from(new_product_proposals)
    .where(
      and(eq(new_product_proposals.state, 'pending'), inJson(new_product_proposals.name_key, keys)),
    );
}

export async function findPendingDeactivations(binding: D1Database, partIds: string[]) {
  return db(binding)
    .select({ id: deactivation_proposals.id, part_id: deactivation_proposals.part_id })
    .from(deactivation_proposals)
    .where(
      and(
        eq(deactivation_proposals.state, 'pending'),
        inJson(deactivation_proposals.part_id, partIds),
      ),
    );
}

export type NewProductEntry = {
  id: string;
  name: string;
  nameKey: string;
  buyCents: number;
  brandText: string;
  brandId: string | null;
  duplicatePartId: string | null;
  reason: string;
};

/** One call of `proponer_alta` in ONE D1 batch: batch row, superseding, inserts (3 statements). */
export async function writeNewProductProposals(
  binding: D1Database,
  batch: NewBatch,
  rows: NewProductEntry[],
): Promise<void> {
  const d = db(binding);
  const json = JSON.stringify(rows);
  const field = (path: keyof NewProductEntry, alias: string) =>
    sql`json_extract(value, ${`$.${path}`})`.as(alias);
  await d.batch([
    d.insert(proposal_batches).values({ ...batch, channel: 'mcp' }),
    d
      .update(new_product_proposals)
      .set({ state: 'superseded' })
      .where(
        and(
          eq(new_product_proposals.state, 'pending'),
          inJson(
            new_product_proposals.name_key,
            rows.map((r) => r.nameKey),
          ),
        ),
      ),
    d.insert(new_product_proposals).select(
      d
        .select({
          id: field('id', 'id'),
          batch_id: sql`${batch.id}`.as('batch_id'),
          name: field('name', 'name'),
          name_key: field('nameKey', 'name_key'),
          buy_cents: field('buyCents', 'buy_cents'),
          brand_text: field('brandText', 'brand_text'),
          brand_id: field('brandId', 'brand_id'),
          duplicate_part_id: field('duplicatePartId', 'duplicate_part_id'),
          reason: field('reason', 'reason'),
          state: sql`'pending'`.as('state'),
          decided_by: sql`NULL`.as('decided_by'),
          decided_at: sql`NULL`.as('decided_at'),
          created_part_id: sql`NULL`.as('created_part_id'),
          created_at: sql`${batch.created_at}`.as('created_at'),
        })
        .from(sql`json_each(${json})`),
    ),
  ]);
}

export type DeactivationEntry = { id: string; partId: string; stamp: string; reason: string };

/** One call of `proponer_baja` in ONE D1 batch: batch row, superseding, inserts. */
export async function writeDeactivationProposals(
  binding: D1Database,
  batch: NewBatch,
  rows: DeactivationEntry[],
): Promise<void> {
  const d = db(binding);
  const json = JSON.stringify(rows);
  const field = (path: keyof DeactivationEntry, alias: string) =>
    sql`json_extract(value, ${`$.${path}`})`.as(alias);
  await d.batch([
    d.insert(proposal_batches).values({ ...batch, channel: 'mcp' }),
    d
      .update(deactivation_proposals)
      .set({ state: 'superseded' })
      .where(
        and(
          eq(deactivation_proposals.state, 'pending'),
          inJson(
            deactivation_proposals.part_id,
            rows.map((r) => r.partId),
          ),
        ),
      ),
    d.insert(deactivation_proposals).select(
      d
        .select({
          id: field('id', 'id'),
          batch_id: sql`${batch.id}`.as('batch_id'),
          part_id: field('partId', 'part_id'),
          current_part_updated_at: field('stamp', 'current_part_updated_at'),
          reason: field('reason', 'reason'),
          state: sql`'pending'`.as('state'),
          decided_by: sql`NULL`.as('decided_by'),
          decided_at: sql`NULL`.as('decided_at'),
          created_at: sql`${batch.created_at}`.as('created_at'),
        })
        .from(sql`json_each(${json})`),
    ),
  ]);
}

/** New-product proposals with their batch, brand name if matched, newest first. */
export async function listNewProductRows(
  binding: D1Database,
  f: { state?: ProposalFilter['state']; batchId?: string },
  limit: number,
) {
  const where = and(
    f.state ? eq(new_product_proposals.state, f.state) : undefined,
    f.batchId ? eq(new_product_proposals.batch_id, f.batchId) : undefined,
  );
  const [rows, total] = await Promise.all([
    db(binding)
      .select({
        id: new_product_proposals.id,
        batch_id: new_product_proposals.batch_id,
        name: new_product_proposals.name,
        buy_cents: new_product_proposals.buy_cents,
        brand_text: new_product_proposals.brand_text,
        brand_name: brands.name,
        duplicate_part_id: new_product_proposals.duplicate_part_id,
        reason: new_product_proposals.reason,
        origin: proposal_batches.origin,
        channel: proposal_batches.channel,
        state: new_product_proposals.state,
        created_at: new_product_proposals.created_at,
        decided_at: new_product_proposals.decided_at,
      })
      .from(new_product_proposals)
      .innerJoin(proposal_batches, eq(proposal_batches.id, new_product_proposals.batch_id))
      .leftJoin(brands, eq(brands.id, new_product_proposals.brand_id))
      .where(where)
      .orderBy(desc(new_product_proposals.created_at), desc(new_product_proposals.id))
      .limit(limit),
    db(binding).select({ n: count() }).from(new_product_proposals).where(where).get(),
  ]);
  return { rows, total: total?.n ?? 0 };
}

/** Deactivation proposals with their part, brand and batch, newest first. */
export async function listDeactivationRows(binding: D1Database, f: ProposalFilter, limit: number) {
  const where = and(
    f.state ? eq(deactivation_proposals.state, f.state) : undefined,
    f.batchId ? eq(deactivation_proposals.batch_id, f.batchId) : undefined,
    f.partId ? eq(deactivation_proposals.part_id, f.partId) : undefined,
  );
  const [rows, total] = await Promise.all([
    db(binding)
      .select({
        id: deactivation_proposals.id,
        batch_id: deactivation_proposals.batch_id,
        part_id: deactivation_proposals.part_id,
        part_name: parts.name,
        brand_name: brands.name,
        reason: deactivation_proposals.reason,
        origin: proposal_batches.origin,
        channel: proposal_batches.channel,
        state: deactivation_proposals.state,
        created_at: deactivation_proposals.created_at,
        decided_at: deactivation_proposals.decided_at,
      })
      .from(deactivation_proposals)
      .innerJoin(proposal_batches, eq(proposal_batches.id, deactivation_proposals.batch_id))
      .innerJoin(parts, eq(parts.id, deactivation_proposals.part_id))
      .innerJoin(brands, eq(brands.id, parts.brand_id))
      .where(where)
      .orderBy(desc(deactivation_proposals.created_at), desc(deactivation_proposals.id))
      .limit(limit),
    db(binding).select({ n: count() }).from(deactivation_proposals).where(where).get(),
  ]);
  return { rows, total: total?.n ?? 0 };
}

/** Brands by id (spec 029: the brand the admin picked for new products). */
export async function findBrandsByIds(binding: D1Database, ids: string[]) {
  return db(binding)
    .select({ id: brands.id, name: brands.name, name_key: brands.name_key })
    .from(brands)
    .where(inJson(brands.id, ids));
}
