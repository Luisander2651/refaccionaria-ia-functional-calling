/**
 * Approving and rejecting price proposals in the panel (spec 014; decisions 011, 012, 018, 032,
 * 051; S-08, S-12). The server re-reads every proposal and part, recalculates with the shared
 * price rules (A-2) and writes the part, its audit entry and the proposal state in one D1 batch
 * (A-4). Only admin routes call it; the MCP tools never reach it (A-3).
 */
import type { AuditValue } from '../../../shared/audit';
import { BrandName, brandKey } from '../../../shared/brands';
import { searchKey } from '../../../shared/catalog';
import { changePrice, type Price, type PriceError, priceFromInput } from '../../../shared/pricing';
import type {
  ApproveAnswer,
  BatchApproveAnswer,
  DeactivationReviewRow,
  NewProductReviewRow,
  ProposalError,
  ReviewBatch,
  ReviewList,
  ReviewRow,
} from '../../../shared/proposals';
import {
  type Approval,
  type DeactivationApproval,
  type NewBrandEntry,
  type NoChangeApproval,
  otherStates,
  type ProductApproval,
  writeApprovals,
  writeOtherRejections,
  writeRejections,
} from '../db/approvals';
import {
  batchById,
  countPending,
  type ReviewRow as DbRow,
  type DeactivationReviewDbRow,
  deactivationRow,
  deactivationRowsOfBatches,
  findBrandsByIds,
  findBrandsByKeys,
  type NewProductReviewDbRow,
  newProductRow,
  newProductRowsOfBatches,
  pendingBatches,
  priceRowsOfBatches,
  proposalStates,
  reviewRow,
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

function toNewProductRow(r: NewProductReviewDbRow): NewProductReviewRow {
  return {
    id: r.id,
    name: r.name,
    buyCents: r.buy_cents,
    brandText: r.brand_text,
    brandId: r.brand_id,
    brandName: r.brand_name,
    duplicate:
      r.dup_id !== null
        ? { id: r.dup_id, name: r.dup_name ?? '', active: Boolean(r.dup_active) }
        : null,
    reason: r.reason,
    state: r.state as NewProductReviewRow['state'],
    createdPartId: r.created_part_id,
  };
}

function toDeactivationRow(r: DeactivationReviewDbRow): DeactivationReviewRow {
  return {
    id: r.id,
    partId: r.part_id,
    partName: r.part_name,
    brandName: r.brand_name,
    partActive: r.part_active,
    reason: r.reason,
    state: r.state as DeactivationReviewRow['state'],
  };
}

/**
 * The review list (specs 014, 029): batches with a pending proposal of any kind, newest first,
 * with every row of each kind.
 */
export async function listReview(env: Env): Promise<ReviewList> {
  const batchRows = await pendingBatches(env.DB);
  const ids = batchRows.map((b) => b.id);
  if (ids.length === 0) return { batches: [], pending: 0 };
  const [prices, products, deactivations] = await Promise.all([
    priceRowsOfBatches(env.DB, ids),
    newProductRowsOfBatches(env.DB, ids),
    deactivationRowsOfBatches(env.DB, ids),
  ]);
  const byId = new Map<string, ReviewBatch>(
    batchRows.map((b) => [
      b.id,
      {
        id: b.id,
        origin: b.origin,
        channel: b.channel,
        adminEmail: b.admin_email,
        createdAt: b.created_at,
        rows: [],
        newProducts: [],
        deactivations: [],
      },
    ]),
  );
  let pending = 0;
  for (const r of prices) {
    byId.get(r.batch_id)?.rows.push(toReviewRow(r));
    if (r.state === 'pending') pending++;
  }
  for (const r of products) {
    byId.get(r.batch_id)?.newProducts.push(toNewProductRow(r));
    if (r.state === 'pending') pending++;
  }
  for (const r of deactivations) {
    byId.get(r.batch_id)?.deactivations.push(toDeactivationRow(r));
    if (r.state === 'pending') pending++;
  }
  return { batches: [...byId.values()], pending };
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
  | { kind: 'invalid_request' }
  | { kind: 'error'; error: ProposalError };

/** What the admin decides for a new product (spec 029). */
export type ProductDecision = {
  sellCents?: number;
  marginBp?: number;
  brandId?: string;
  newBrand?: string;
};

type BrandBook = {
  byId: Map<string, { id: string; name: string; name_key: string }>;
  byKey: Map<string, { id: string; name: string; name_key: string }>;
};

/** Every brand the decisions name, read in two queries. */
async function brandBook(env: Env, decisions: ProductDecision[]): Promise<BrandBook> {
  const ids = [...new Set(decisions.flatMap((d) => (d.brandId ? [d.brandId] : [])))];
  const keys = [
    ...new Set(
      decisions.flatMap((d) => {
        if (d.newBrand === undefined) return [];
        const parsed = BrandName.safeParse(d.newBrand);
        return parsed.success ? [brandKey(parsed.data)] : [];
      }),
    ),
  ];
  const [a, b] = await Promise.all([
    ids.length > 0 ? findBrandsByIds(env.DB, ids) : [],
    keys.length > 0 ? findBrandsByKeys(env.DB, keys) : [],
  ]);
  return { byId: new Map(a.map((x) => [x.id, x])), byKey: new Map(b.map((x) => [x.name_key, x])) };
}

type ProductPlan =
  | { kind: 'ok'; approval: ProductApproval; brand: NewBrandEntry | null }
  | { kind: 'needs_margin' | 'invalid_request' | 'invalid_brand' | 'brand_not_found' }
  | { kind: 'invalid_price'; reason: PriceError };

/** What approving a new product would write (decisions 006, 012, 049, 054). */
function planProduct(
  r: NewProductReviewDbRow,
  d: ProductDecision,
  book: BrandBook,
  created: Map<string, NewBrandEntry>,
  session: Session,
  now: Date,
): ProductPlan {
  if (d.marginBp === undefined && d.sellCents === undefined) return { kind: 'needs_margin' };
  if (d.marginBp !== undefined && d.sellCents !== undefined) return { kind: 'invalid_request' };
  if (d.brandId !== undefined && d.newBrand !== undefined) return { kind: 'invalid_request' };
  const price = priceFromInput({
    buyCents: r.buy_cents,
    ...(d.marginBp !== undefined ? { marginBp: d.marginBp } : { sellCents: d.sellCents }),
  });
  if (!price.ok) return { kind: 'invalid_price', reason: price.reason };

  const stamp = now.toISOString();
  let brand: { id: string; name: string };
  let newBrand: NewBrandEntry | null = null;
  if (d.newBrand !== undefined) {
    const parsed = BrandName.safeParse(d.newBrand);
    if (!parsed.success) return { kind: 'invalid_brand' };
    const key = brandKey(parsed.data);
    const existing = book.byKey.get(key);
    const already = created.get(key);
    if (existing) brand = existing;
    else if (already) brand = { id: already.id, name: already.name };
    else {
      newBrand = { id: crypto.randomUUID(), name: parsed.data, nameKey: key, stamp };
      created.set(key, newBrand);
      brand = { id: newBrand.id, name: newBrand.name };
    }
  } else {
    const id = d.brandId ?? r.brand_id;
    if (!id) return { kind: 'invalid_brand' };
    const found = d.brandId ? book.byId.get(d.brandId) : { id, name: r.brand_name ?? '' };
    if (!found) return { kind: 'brand_not_found' };
    brand = found;
  }
  const partId = crypto.randomUUID();
  const row = auditRow({
    at: stamp,
    adminId: session.adminId,
    adminEmail: session.email,
    kind: 'create',
    partId,
    partName: r.name,
    oldValue: null,
    newValue: { name: r.name, brand: brand.name, ...auditPrice(price.price) },
    origin: 'proposal',
    proposalId: r.id,
    originText: r.batch_origin,
  });
  return {
    kind: 'ok',
    brand: newBrand,
    approval: {
      proposalId: r.id,
      partId,
      name: r.name,
      searchKey: searchKey(r.name),
      brandId: brand.id,
      buy: price.price.buyCents,
      margin: price.price.marginBp,
      sell: price.price.sellCents,
      stamp,
      audit: {
        at: row.at,
        admin_id: row.admin_id,
        admin_email: row.admin_email,
        part_name: row.part_name,
        old_value: null,
        new_value: row.new_value,
        origin_text: row.origin_text ?? null,
      },
    },
  };
}

/** What approving a deactivation would write (decision 054); null if the part is inactive. */
function planDeactivation(
  r: DeactivationReviewDbRow,
  session: Session,
  now: Date,
): DeactivationApproval | null {
  if (!r.part_active) return null;
  const stamp = nextStamp(now, r.part_updated_at);
  const row = auditRow({
    at: stamp,
    adminId: session.adminId,
    adminEmail: session.email,
    kind: 'deactivate',
    partId: r.part_id,
    partName: r.part_name,
    oldValue: { active: true },
    newValue: { active: false },
    origin: 'proposal',
    proposalId: r.id,
    originText: r.batch_origin,
  });
  return {
    proposalId: r.id,
    partId: r.part_id,
    stamp,
    audit: {
      at: row.at,
      admin_id: row.admin_id,
      admin_email: row.admin_email,
      part_name: row.part_name,
      old_value: row.old_value ?? null,
      new_value: row.new_value,
      origin_text: row.origin_text ?? null,
    },
  };
}

const already = (state: string): ApproveResult => ({
  kind: 'error',
  error: { error: 'already', state: state as ReviewRow['state'] },
});

/** Approve one proposal of any kind (specs 014, 029). */
export async function approveProposal(
  env: Env,
  session: Session,
  id: string,
  body: ProductDecision = {},
  now = new Date(),
): Promise<ApproveResult> {
  const at = now.toISOString();
  const r = await reviewRow(env.DB, id);
  if (r) {
    if (body.marginBp !== undefined || body.brandId !== undefined || body.newBrand !== undefined) {
      return { kind: 'invalid_request' };
    }
    if (r.state !== 'pending') return already(r.state);
    const p = plan(r, session, now, body.sellCents);
    if (p.kind === 'inactive') return { kind: 'error', error: { error: 'inactive' } };
    if (p.kind === 'invalid_price') {
      return { kind: 'error', error: { error: 'invalid_price', reason: p.reason } };
    }
    if (p.kind === 'same') await writeApprovals(env.DB, [], [p.noChange], session.adminId, at);
    else await writeApprovals(env.DB, [p.approval], [], session.adminId, at);
    const [state] = await proposalStates(env.DB, [id]);
    if (state?.state !== 'approved') return { kind: 'error', error: { error: 'stale' } };
    return { kind: 'ok', value: { state: 'approved', changed: p.kind === 'change' } };
  }

  const np = await newProductRow(env.DB, id);
  if (np) {
    if (np.state !== 'pending') return already(np.state);
    const book = await brandBook(env, [body]);
    const p = planProduct(np, body, book, new Map(), session, now);
    if (p.kind === 'invalid_request') return { kind: 'invalid_request' };
    if (p.kind === 'invalid_price') {
      return { kind: 'error', error: { error: 'invalid_price', reason: p.reason } };
    }
    if (p.kind !== 'ok') return { kind: 'error', error: { error: p.kind } };
    await writeApprovals(env.DB, [], [], session.adminId, at, {
      products: [p.approval],
      brands: p.brand ? [p.brand] : [],
    });
    const [state] = await otherStates(env.DB, [id]);
    if (state?.state !== 'approved') return { kind: 'error', error: { error: 'stale' } };
    return { kind: 'ok', value: { state: 'approved', changed: true, partId: p.approval.partId } };
  }

  const dr = await deactivationRow(env.DB, id);
  if (!dr) return { kind: 'not_found' };
  if (
    body.sellCents !== undefined ||
    body.marginBp !== undefined ||
    body.brandId !== undefined ||
    body.newBrand !== undefined
  ) {
    return { kind: 'invalid_request' };
  }
  if (dr.state !== 'pending') return already(dr.state);
  const p = planDeactivation(dr, session, now);
  if (!p) return { kind: 'error', error: { error: 'inactive' } };
  await writeApprovals(env.DB, [], [], session.adminId, at, { deactivations: [p] });
  const [state] = await otherStates(env.DB, [id]);
  if (state?.state !== 'approved') return { kind: 'error', error: { error: 'stale' } };
  return { kind: 'ok', value: { state: 'approved', changed: true } };
}

/** Reject one proposal of any kind: pending → rejected; nothing else changes. */
export async function rejectProposal(
  env: Env,
  session: Session,
  id: string,
  now = new Date(),
): Promise<{ kind: 'ok' } | { kind: 'not_found' } | { kind: 'error'; error: ProposalError }> {
  const at = now.toISOString();
  const price = await reviewRow(env.DB, id);
  const product = price ? null : await newProductRow(env.DB, id);
  const gone = price || product ? null : await deactivationRow(env.DB, id);
  const found = price ?? product ?? gone;
  if (!found) return { kind: 'not_found' };
  if (found.state !== 'pending') {
    return { kind: 'error', error: { error: 'already', state: found.state as ReviewRow['state'] } };
  }
  const kind = price ? ('price' as const) : product ? ('new' as const) : ('deactivation' as const);
  if (kind === 'price') await writeRejections(env.DB, [id], session.adminId, at);
  else await writeOtherRejections(env.DB, kind, [id], session.adminId, at);
  const [state] =
    kind === 'price' ? await proposalStates(env.DB, [id]) : await otherStates(env.DB, [id]);
  if (state?.state !== 'rejected') {
    return {
      kind: 'error',
      error: { error: 'already', state: state?.state as ReviewRow['state'] },
    };
  }
  return { kind: 'ok' };
}

/**
 * Every pending row of a batch, of every kind (decisions 051, 054). Rows that can't be applied
 * stay pending and are reported: inactive part, invalid price, a new product without its margin
 * or brand, or a part that changed in the same instant.
 */
export async function approveBatch(
  env: Env,
  session: Session,
  batchId: string,
  body: { sellCents?: Record<string, number>; newProducts?: Record<string, ProductDecision> } = {},
  now = new Date(),
): Promise<BatchApproveAnswer | null> {
  const batch = await batchById(env.DB, batchId);
  if (!batch) return null;
  const [rows, products, deactivations] = await Promise.all([
    priceRowsOfBatches(env.DB, [batchId]),
    newProductRowsOfBatches(env.DB, [batchId]),
    deactivationRowsOfBatches(env.DB, [batchId]),
  ]);
  const sell = body.sellCents ?? {};
  const decisions = body.newProducts ?? {};
  const changes: Approval[] = [];
  const same: NoChangeApproval[] = [];
  const left: BatchApproveAnswer['left'] = [];
  for (const r of rows) {
    if (r.state !== 'pending') continue;
    const p = plan(r, session, now, sell[r.id]);
    if (p.kind === 'change') changes.push(p.approval);
    else if (p.kind === 'same') same.push(p.noChange);
    else left.push({ id: r.id, reason: p.kind });
  }
  const book = await brandBook(env, Object.values(decisions));
  const created = new Map<string, NewBrandEntry>();
  const productApprovals: ProductApproval[] = [];
  for (const r of products) {
    if (r.state !== 'pending') continue;
    const p = planProduct(r, decisions[r.id] ?? {}, book, created, session, now);
    if (p.kind === 'ok') productApprovals.push(p.approval);
    else left.push({ id: r.id, reason: p.kind === 'invalid_request' ? 'needs_margin' : p.kind });
  }
  const deactivationApprovals: DeactivationApproval[] = [];
  for (const r of deactivations) {
    if (r.state !== 'pending') continue;
    const p = planDeactivation(r, session, now);
    if (p) deactivationApprovals.push(p);
    else left.push({ id: r.id, reason: 'inactive' });
  }
  await writeApprovals(env.DB, changes, same, session.adminId, now.toISOString(), {
    products: productApprovals,
    brands: [...created.values()].filter((b) => productApprovals.some((a) => a.brandId === b.id)),
    deactivations: deactivationApprovals,
  });
  const priceIds = [...changes.map((c) => c.proposalId), ...same.map((s) => s.proposalId)];
  const otherIds = [
    ...productApprovals.map((p) => p.proposalId),
    ...deactivationApprovals.map((d) => d.proposalId),
  ];
  const states = new Map(
    [
      ...(priceIds.length > 0 ? await proposalStates(env.DB, priceIds) : []),
      ...(otherIds.length > 0 ? await otherStates(env.DB, otherIds) : []),
    ].map((s) => [s.id, s.state]),
  );
  let approved = 0;
  let unchanged = 0;
  for (const id of [...changes.map((c) => c.proposalId), ...otherIds]) {
    if (states.get(id) === 'approved') approved++;
    else left.push({ id, reason: 'stale' });
  }
  for (const s of same) {
    if (states.get(s.proposalId) === 'approved') unchanged++;
    else left.push({ id: s.proposalId, reason: 'stale' });
  }
  return { approved, unchanged, left };
}

/** Rejects every pending row of a batch, of every kind. */
export async function rejectBatch(
  env: Env,
  session: Session,
  batchId: string,
  now = new Date(),
): Promise<number | null> {
  const batch = await batchById(env.DB, batchId);
  if (!batch) return null;
  const at = now.toISOString();
  const [rows, products, deactivations] = await Promise.all([
    priceRowsOfBatches(env.DB, [batchId]),
    newProductRowsOfBatches(env.DB, [batchId]),
    deactivationRowsOfBatches(env.DB, [batchId]),
  ]);
  const pending = <T extends { state: string; id: string }>(xs: T[]) =>
    xs.filter((x) => x.state === 'pending').map((x) => x.id);
  const priceIds = pending(rows);
  const productIds = pending(products);
  const deactivationIds = pending(deactivations);
  if (priceIds.length > 0) await writeRejections(env.DB, priceIds, session.adminId, at);
  if (productIds.length > 0) {
    await writeOtherRejections(env.DB, 'new', productIds, session.adminId, at);
  }
  if (deactivationIds.length > 0) {
    await writeOtherRejections(env.DB, 'deactivation', deactivationIds, session.adminId, at);
  }
  const all = [...priceIds, ...productIds, ...deactivationIds];
  if (all.length === 0) return 0;
  const states = [
    ...(priceIds.length > 0 ? await proposalStates(env.DB, priceIds) : []),
    ...(productIds.length + deactivationIds.length > 0
      ? await otherStates(env.DB, [...productIds, ...deactivationIds])
      : []),
  ];
  return states.filter((s) => s.state === 'rejected').length;
}
