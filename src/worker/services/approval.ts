/**
 * Approving and rejecting price proposals in the panel (spec 014; decisions 011, 012, 018, 032,
 * 051; S-08, S-12). The server re-reads every proposal and part, recalculates with the shared
 * price rules (A-2) and writes the part, its audit entry and the proposal state in one D1 batch
 * (A-4). Only admin routes call it; the MCP tools never reach it (A-3).
 */
import type { AuditValue } from '../../../shared/audit';
import { changePrice, type Price, type PriceError, priceFromInput } from '../../../shared/pricing';
import type {
  ApproveAnswer,
  BatchApproveAnswer,
  ProposalError,
  ReviewBatch,
  ReviewList,
  ReviewRow,
} from '../../../shared/proposals';
import {
  type Approval,
  type NoChangeApproval,
  writeApprovals,
  writeRejections,
} from '../db/approvals';
import {
  countPending,
  type ReviewRow as DbRow,
  pendingBatchRows,
  proposalStates,
  reviewRow,
  reviewRowsOfBatch,
} from '../db/proposals';
import type { Env } from '../env';
import { auditRow } from './audit';
import type { Session } from './auth';

const partPrice = (r: DbRow): Price => ({
  buyCents: r.part_buy_cents,
  marginBp: r.part_margin_bp,
  sellCents: r.part_sell_cents,
});

const samePrice = (a: Price, b: Price) =>
  a.buyCents === b.buyCents && a.marginBp === b.marginBp && a.sellCents === b.sellCents;

/** The proposal's change applied to the part's CURRENT price (S-08; decision 051). */
function recalculate(r: DbRow) {
  const field = r.field as 'buy' | 'sell';
  return changePrice(
    partPrice(r),
    r.change_percent_bp !== null
      ? { field, percentBp: r.change_percent_bp }
      : { field, valueCents: r.change_value_cents as number },
  );
}

function toReviewRow(r: DbRow): ReviewRow {
  const pending = r.state === 'pending';
  const next = pending ? recalculate(r) : null;
  return {
    id: r.id,
    partId: r.part_id,
    partName: r.part_name,
    brandName: r.brand_name,
    field: r.field as 'buy' | 'sell',
    changePercentBp: r.change_percent_bp,
    changeValueCents: r.change_value_cents,
    reason: r.reason,
    state: r.state as ReviewRow['state'],
    current: pending
      ? partPrice(r)
      : {
          buyCents: r.current_buy_cents,
          marginBp: r.current_margin_bp,
          sellCents: r.current_sell_cents,
        },
    proposed: pending
      ? next?.ok
        ? next.price
        : null
      : {
          buyCents: r.proposed_buy_cents,
          marginBp: r.proposed_margin_bp,
          sellCents: r.proposed_sell_cents,
        },
    outdated: pending && r.part_updated_at !== r.stored_part_updated_at,
    partActive: r.part_active,
  };
}

/** The review list: batches with a pending row, newest first, every row of each. */
export async function listReview(env: Env): Promise<ReviewList> {
  const rows = await pendingBatchRows(env.DB);
  const batches: ReviewBatch[] = [];
  const byId = new Map<string, ReviewBatch>();
  let pending = 0;
  for (const r of rows) {
    let b = byId.get(r.batch_id);
    if (!b) {
      b = {
        id: r.batch_id,
        origin: r.batch_origin,
        channel: r.batch_channel,
        adminEmail: r.admin_email,
        createdAt: r.batch_created_at,
        rows: [],
      };
      byId.set(r.batch_id, b);
      batches.push(b);
    }
    b.rows.push(toReviewRow(r));
    if (r.state === 'pending') pending++;
  }
  return { batches, pending };
}

export async function pendingCount(env: Env): Promise<number> {
  return countPending(env.DB);
}

/** Later than the previous stamp, so `updated_at` always moves (same rule as spec 008). */
function nextStamp(now: Date, previous: string): string {
  return new Date(Math.max(now.getTime(), Date.parse(previous) + 1)).toISOString();
}

const auditPrice = (p: Price): AuditValue => ({
  buy_cents: p.buyCents,
  margin_bp: p.marginBp,
  sell_cents: p.sellCents,
});

type Plan =
  | { kind: 'change'; approval: Approval }
  | { kind: 'same'; noChange: NoChangeApproval }
  | { kind: 'inactive' }
  | { kind: 'invalid_price'; reason: PriceError };

/** What approving one pending row would write. */
function plan(r: DbRow, session: Session, now: Date, sellCents?: number): Plan {
  if (!r.part_active) return { kind: 'inactive' };
  const next = recalculate(r);
  if (!next.ok) return { kind: 'invalid_price', reason: next.reason };
  let price = next.price;
  if (sellCents !== undefined) {
    // A sell price typed by the admin (decision 011): validated like a typed one, margin derived.
    const typed = priceFromInput({ buyCents: price.buyCents, sellCents });
    if (!typed.ok) return { kind: 'invalid_price', reason: typed.reason };
    price = typed.price;
  }
  const old = partPrice(r);
  if (samePrice(old, price)) return { kind: 'same', noChange: { proposalId: r.id } };
  const stamp = nextStamp(now, r.part_updated_at);
  const row = auditRow({
    at: stamp,
    adminId: session.adminId,
    adminEmail: session.email,
    kind: 'price',
    partId: r.part_id,
    partName: r.part_name,
    oldValue: auditPrice(old),
    newValue: auditPrice(price),
    origin: 'proposal',
    proposalId: r.id,
    originText: r.batch_origin,
  });
  return {
    kind: 'change',
    approval: {
      proposalId: r.id,
      partId: r.part_id,
      oldStamp: r.part_updated_at,
      newStamp: stamp,
      buy: price.buyCents,
      margin: price.marginBp,
      sell: price.sellCents,
      audit: {
        at: row.at,
        admin_id: row.admin_id,
        admin_email: row.admin_email,
        part_name: row.part_name,
        old_value: row.old_value as string,
        new_value: row.new_value,
        origin_text: row.origin_text ?? null,
      },
    },
  };
}

export type ApproveResult =
  | { kind: 'ok'; value: ApproveAnswer }
  | { kind: 'not_found' }
  | { kind: 'error'; error: ProposalError };

export async function approveProposal(
  env: Env,
  session: Session,
  id: string,
  sellCents?: number,
  now = new Date(),
): Promise<ApproveResult> {
  const r = await reviewRow(env.DB, id);
  if (!r) return { kind: 'not_found' };
  if (r.state !== 'pending') {
    return { kind: 'error', error: { error: 'already', state: r.state as ReviewRow['state'] } };
  }
  const p = plan(r, session, now, sellCents);
  if (p.kind === 'inactive') return { kind: 'error', error: { error: 'inactive' } };
  if (p.kind === 'invalid_price') {
    return { kind: 'error', error: { error: 'invalid_price', reason: p.reason } };
  }
  const at = now.toISOString();
  if (p.kind === 'same') await writeApprovals(env.DB, [], [p.noChange], session.adminId, at);
  else await writeApprovals(env.DB, [p.approval], [], session.adminId, at);
  const [state] = await proposalStates(env.DB, [id]);
  if (state?.state !== 'approved') return { kind: 'error', error: { error: 'stale' } };
  return { kind: 'ok', value: { state: 'approved', changed: p.kind === 'change' } };
}

export async function rejectProposal(
  env: Env,
  session: Session,
  id: string,
  now = new Date(),
): Promise<{ kind: 'ok' } | { kind: 'not_found' } | { kind: 'error'; error: ProposalError }> {
  const r = await reviewRow(env.DB, id);
  if (!r) return { kind: 'not_found' };
  if (r.state !== 'pending') {
    return { kind: 'error', error: { error: 'already', state: r.state as ReviewRow['state'] } };
  }
  await writeRejections(env.DB, [id], session.adminId, now.toISOString());
  const [state] = await proposalStates(env.DB, [id]);
  if (state?.state !== 'rejected') {
    return {
      kind: 'error',
      error: { error: 'already', state: state?.state as ReviewRow['state'] },
    };
  }
  return { kind: 'ok' };
}

/**
 * Every pending row of a batch (decision 051). Rows that can't be applied (inactive part,
 * invalid price, or their part changed in the same instant) stay pending and are reported.
 */
export async function approveBatch(
  env: Env,
  session: Session,
  batchId: string,
  sellCents: Record<string, number> = {},
  now = new Date(),
): Promise<BatchApproveAnswer | null> {
  const rows = await reviewRowsOfBatch(env.DB, batchId);
  if (rows.length === 0) return null;
  const changes: Approval[] = [];
  const same: NoChangeApproval[] = [];
  const left: BatchApproveAnswer['left'] = [];
  for (const r of rows) {
    if (r.state !== 'pending') continue;
    const p = plan(r, session, now, sellCents[r.id]);
    if (p.kind === 'change') changes.push(p.approval);
    else if (p.kind === 'same') same.push(p.noChange);
    else left.push({ id: r.id, reason: p.kind });
  }
  await writeApprovals(env.DB, changes, same, session.adminId, now.toISOString());
  const tried = [...changes.map((c) => c.proposalId), ...same.map((s) => s.proposalId)];
  const states = new Map(
    (tried.length > 0 ? await proposalStates(env.DB, tried) : []).map((s) => [s.id, s.state]),
  );
  let approved = 0;
  let unchanged = 0;
  for (const c of changes) {
    if (states.get(c.proposalId) === 'approved') approved++;
    else left.push({ id: c.proposalId, reason: 'stale' });
  }
  for (const s of same) {
    if (states.get(s.proposalId) === 'approved') unchanged++;
    else left.push({ id: s.proposalId, reason: 'stale' });
  }
  return { approved, unchanged, left };
}

export async function rejectBatch(
  env: Env,
  session: Session,
  batchId: string,
  now = new Date(),
): Promise<number | null> {
  const rows = await reviewRowsOfBatch(env.DB, batchId);
  if (rows.length === 0) return null;
  const ids = rows.filter((r) => r.state === 'pending').map((r) => r.id);
  if (ids.length === 0) return 0;
  await writeRejections(env.DB, ids, session.adminId, now.toISOString());
  const states = await proposalStates(env.DB, ids);
  return states.filter((s) => s.state === 'rejected').length;
}
