import { Hono } from 'hono';
import type { ApiError } from '../../../shared/errors';
import {
  ApproveBody,
  type BatchApproveAnswer,
  BatchApproveBody,
  type BatchRejectAnswer,
  EmptyBody,
  type PendingCount,
  type ProposalError,
  type RejectAnswer,
  type ReviewList,
} from '../../../shared/proposals';
import type { AppEnv } from '../env';
import {
  approveBatch,
  approveProposal,
  listReview,
  pendingCount,
  rejectBatch,
  rejectProposal,
} from '../services/approval';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function body<T>(
  req: { json: () => Promise<unknown> },
  schema: { safeParse: (v: unknown) => { success: true; data: T } | { success: false } },
): Promise<T | null> {
  const parsed = schema.safeParse(await req.json().catch(() => ({})));
  return parsed.success ? parsed.data : null;
}

function errorStatus(e: ProposalError): 400 | 404 | 409 {
  if (e.error === 'brand_not_found') return 404;
  return ['invalid_price', 'needs_margin', 'invalid_brand'].includes(e.error) ? 400 : 409;
}

/**
 * /api/admin/proposals and /api/admin/proposal-batches (spec 014). Under `adminRoutes`
 * (requireAdmin, S-01); POSTs already passed the Origin check (S-04) and the rate limit. The
 * admin is always the session's (R-1); the client sends at most a sell price (S-08).
 */
export const proposalRoutes = new Hono<AppEnv>()
  .get('/', async (c) => {
    c.header('Cache-Control', 'no-store');
    return c.json<ReviewList>(await listReview(c.env));
  })
  .get('/count', async (c) => {
    c.header('Cache-Control', 'no-store');
    return c.json<PendingCount>({ pending: await pendingCount(c.env) });
  })
  .post('/:id/approve', async (c) => {
    const id = c.req.param('id');
    const b = await body(c.req, ApproveBody);
    if (!UUID.test(id) || !b) return c.json<ApiError>({ error: 'invalid_request' }, 400);
    const r = await approveProposal(c.env, c.get('session'), id, b);
    if (r.kind === 'not_found') return c.json<ApiError>({ error: 'not_found' }, 404);
    if (r.kind === 'invalid_request') return c.json<ApiError>({ error: 'invalid_request' }, 400);
    if (r.kind === 'error') return c.json<ProposalError>(r.error, errorStatus(r.error));
    return c.json(r.value);
  })
  .post('/:id/reject', async (c) => {
    const id = c.req.param('id');
    const b = await body(c.req, EmptyBody);
    if (!UUID.test(id) || !b) return c.json<ApiError>({ error: 'invalid_request' }, 400);
    const r = await rejectProposal(c.env, c.get('session'), id);
    if (r.kind === 'not_found') return c.json<ApiError>({ error: 'not_found' }, 404);
    if (r.kind === 'error') return c.json<ProposalError>(r.error, errorStatus(r.error));
    return c.json<RejectAnswer>({ state: 'rejected' });
  });

export const proposalBatchRoutes = new Hono<AppEnv>()
  .post('/:id/approve', async (c) => {
    const id = c.req.param('id');
    const b = await body(c.req, BatchApproveBody);
    if (!UUID.test(id) || !b) return c.json<ApiError>({ error: 'invalid_request' }, 400);
    const r = await approveBatch(c.env, c.get('session'), id, b);
    if (!r) return c.json<ApiError>({ error: 'not_found' }, 404);
    return c.json<BatchApproveAnswer>(r);
  })
  .post('/:id/reject', async (c) => {
    const id = c.req.param('id');
    const b = await body(c.req, EmptyBody);
    if (!UUID.test(id) || !b) return c.json<ApiError>({ error: 'invalid_request' }, 400);
    const n = await rejectBatch(c.env, c.get('session'), id);
    if (n === null) return c.json<ApiError>({ error: 'not_found' }, 404);
    return c.json<BatchRejectAnswer>({ rejected: n });
  });
