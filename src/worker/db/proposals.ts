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
import { admins, brands, parts, price_proposals, proposal_batches } from './schema';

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
export async function countProposalsSince(
  binding: D1Database,
  adminId: string,
  since: string,
): Promise<number> {
  const row = await db(binding)
    .select({ n: count() })
    .from(price_proposals)
    .innerJoin(proposal_batches, eq(proposal_batches.id, price_proposals.batch_id))
    .where(and(eq(proposal_batches.admin_id, adminId), gt(price_proposals.created_at, since)))
    .get();
  return row?.n ?? 0;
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

/** Every row of the batches that still have a pending row, newest batch first. */
export async function pendingBatchRows(binding: D1Database): Promise<ReviewRow[]> {
  return reviewQuery(
    binding,
    sql`${price_proposals.batch_id} IN (SELECT ${price_proposals.batch_id} FROM ${price_proposals} WHERE ${price_proposals.state} = 'pending')`,
  );
}

export async function reviewRowsOfBatch(binding: D1Database, batchId: string) {
  return reviewQuery(binding, eq(price_proposals.batch_id, batchId));
}

export async function reviewRow(binding: D1Database, id: string): Promise<ReviewRow | null> {
  return (await reviewQuery(binding, eq(price_proposals.id, id)))[0] ?? null;
}

export async function countPending(binding: D1Database): Promise<number> {
  const row = await db(binding)
    .select({ n: count() })
    .from(price_proposals)
    .where(eq(price_proposals.state, 'pending'))
    .get();
  return row?.n ?? 0;
}

export async function proposalStates(binding: D1Database, ids: string[]) {
  return db(binding)
    .select({ id: price_proposals.id, state: price_proposals.state })
    .from(price_proposals)
    .where(inJson(price_proposals.id, ids));
}
