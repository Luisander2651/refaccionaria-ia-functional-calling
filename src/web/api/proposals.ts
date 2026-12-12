import {
  ApproveAnswer,
  type ApproveBody,
  BatchApproveAnswer,
  type BatchApproveBody,
  BatchRejectAnswer,
  PendingCount,
  ProposalError,
  RejectAnswer,
  ReviewList,
} from '../../../shared/proposals';

/** Fetch wrappers of the proposal review API (spec 014). Every call returns a result union. */

export type ListResult =
  | { kind: 'ok'; list: ReviewList }
  | { kind: 'unauthorized' }
  | { kind: 'error' };

export type CountResult = { kind: 'ok'; pending: number } | { kind: 'error' };

/** Why a decision was refused; `reason` is the server's price error code for `invalid_price`. */
export type DecideFailure =
  | { kind: 'unauthorized' }
  | { kind: 'not_found' }
  | { kind: 'already' }
  | { kind: 'stale' }
  | { kind: 'inactive' }
  | { kind: 'invalid_price'; reason?: string }
  // Spec 029: new products.
  | { kind: 'needs_margin' }
  | { kind: 'invalid_brand' }
  | { kind: 'brand_not_found' }
  | { kind: 'error' };

export type ApproveResult = { kind: 'ok'; changed: boolean; partId?: string } | DecideFailure;
export type RejectResult = { kind: 'ok' } | DecideFailure;
export type BatchApproveResult =
  | {
      kind: 'ok';
      approved: number;
      unchanged: number;
      /** Rows left pending, every reason. */
      left: number;
      /** Of those, new products still needing a margin (spec 029). */
      needsMargin: number;
    }
  | DecideFailure;
export type BatchRejectResult = { kind: 'ok'; rejected: number } | DecideFailure;

async function readJson(res: Response): Promise<unknown> {
  try {
    return await res.json();
  } catch {
    return null;
  }
}

/** Maps a non-success answer to a failure. */
async function failure(res: Response): Promise<DecideFailure> {
  if (res.status === 401) return { kind: 'unauthorized' };
  if (res.status === 404) return { kind: 'not_found' };
  if (res.status === 400 || res.status === 409) {
    const parsed = ProposalError.safeParse(await readJson(res));
    if (parsed.success) {
      const e = parsed.data;
      if (e.error === 'invalid_price') return { kind: 'invalid_price', reason: e.reason };
      return { kind: e.error };
    }
  }
  return { kind: 'error' };
}

async function post(path: string, body: unknown): Promise<Response | null> {
  try {
    return await fetch(path, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
  } catch {
    return null;
  }
}

/** GET /api/admin/proposals: batches with their rows, newest first. */
export async function listProposals(): Promise<ListResult> {
  try {
    const res = await fetch('/api/admin/proposals', { credentials: 'same-origin' });
    if (res.status === 401) return { kind: 'unauthorized' };
    if (res.status !== 200) return { kind: 'error' };
    const parsed = ReviewList.safeParse(await readJson(res));
    return parsed.success ? { kind: 'ok', list: parsed.data } : { kind: 'error' };
  } catch {
    return { kind: 'error' };
  }
}

/** GET /api/admin/proposals/count: for the navigation badge and the banner. */
export async function pendingCount(): Promise<CountResult> {
  try {
    const res = await fetch('/api/admin/proposals/count', { credentials: 'same-origin' });
    if (res.status !== 200) return { kind: 'error' };
    const parsed = PendingCount.safeParse(await readJson(res));
    return parsed.success ? { kind: 'ok', pending: parsed.data.pending } : { kind: 'error' };
  } catch {
    return { kind: 'error' };
  }
}

/**
 * Approves one proposal. A price proposal takes `sellCents` only when the admin changed it; a
 * new product takes a margin or a sell price plus a brand (spec 029). A bare number is the old
 * price-only form.
 */
export async function approve(id: string, body?: number | ApproveBody): Promise<ApproveResult> {
  const payload = body === undefined ? {} : typeof body === 'number' ? { sellCents: body } : body;
  const res = await post(`/api/admin/proposals/${encodeURIComponent(id)}/approve`, payload);
  if (!res) return { kind: 'error' };
  if (res.status !== 200) return failure(res);
  const parsed = ApproveAnswer.safeParse(await readJson(res));
  return parsed.success
    ? { kind: 'ok', changed: parsed.data.changed, partId: parsed.data.partId }
    : { kind: 'error' };
}

export async function reject(id: string): Promise<RejectResult> {
  const res = await post(`/api/admin/proposals/${encodeURIComponent(id)}/reject`, {});
  if (!res) return { kind: 'error' };
  if (res.status !== 200) return failure(res);
  return RejectAnswer.safeParse(await readJson(res)).success ? { kind: 'ok' } : { kind: 'error' };
}

/**
 * Approves a whole batch; `sellCents` maps proposal id to the edited sell price and `newProducts`
 * maps a new-product proposal id to its margin or sell price and brand (spec 029).
 */
export async function approveBatch(
  id: string,
  sellCents?: Record<string, number>,
  newProducts?: Record<string, ApproveBody>,
): Promise<BatchApproveResult> {
  const body: BatchApproveBody = {};
  if (sellCents && Object.keys(sellCents).length > 0) body.sellCents = sellCents;
  if (newProducts && Object.keys(newProducts).length > 0) body.newProducts = newProducts;
  const res = await post(`/api/admin/proposal-batches/${encodeURIComponent(id)}/approve`, body);
  if (!res) return { kind: 'error' };
  if (res.status !== 200) return failure(res);
  const parsed = BatchApproveAnswer.safeParse(await readJson(res));
  return parsed.success
    ? {
        kind: 'ok',
        approved: parsed.data.approved,
        unchanged: parsed.data.unchanged,
        left: parsed.data.left.length,
        needsMargin: parsed.data.left.filter((l) => l.reason === 'needs_margin').length,
      }
    : { kind: 'error' };
}

export async function rejectBatch(id: string): Promise<BatchRejectResult> {
  const res = await post(`/api/admin/proposal-batches/${encodeURIComponent(id)}/reject`, {});
  if (!res) return { kind: 'error' };
  if (res.status !== 200) return failure(res);
  const parsed = BatchRejectAnswer.safeParse(await readJson(res));
  return parsed.success ? { kind: 'ok', rejected: parsed.data.rejected } : { kind: 'error' };
}
