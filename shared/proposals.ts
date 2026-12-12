import { z } from 'zod';
import { PriceErrorCode } from './parts';
import { MAX_PRICE_CENTS } from './pricing';

/**
 * Review and approval of price proposals in the panel (spec 014; decisions 011, 018, 051).
 * The client sends at most a sell price; every other value is read and recalculated by the
 * server (S-08).
 */

export const ProposalState = z.enum(['pending', 'approved', 'rejected', 'superseded']);
export type ProposalState = z.infer<typeof ProposalState>;

export const ReviewPrice = z.object({
  buyCents: z.number().int(),
  marginBp: z.number().int(),
  sellCents: z.number().int(),
});
export type ReviewPrice = z.infer<typeof ReviewPrice>;

export const ReviewRow = z.object({
  id: z.uuid(),
  partId: z.uuid(),
  partName: z.string(),
  brandName: z.string(),
  field: z.enum(['buy', 'sell']),
  changePercentBp: z.number().int().nullable(),
  changeValueCents: z.number().int().nullable(),
  reason: z.string(),
  state: ProposalState,
  /** Pending rows: the part's prices now. Decided rows: the prices stored with the proposal. */
  current: ReviewPrice,
  /** Pending rows: recalculated from `current` (null if the change no longer gives a valid price). */
  proposed: ReviewPrice.nullable(),
  outdated: z.boolean(),
  partActive: z.boolean(),
});
export type ReviewRow = z.infer<typeof ReviewRow>;

export const ReviewBatch = z.object({
  id: z.uuid(),
  origin: z.string(),
  channel: z.string(),
  adminEmail: z.string(),
  createdAt: z.iso.datetime(),
  rows: z.array(ReviewRow),
});
export type ReviewBatch = z.infer<typeof ReviewBatch>;

export const ReviewList = z.object({ batches: z.array(ReviewBatch), pending: z.number().int() });
export type ReviewList = z.infer<typeof ReviewList>;

export const PendingCount = z.object({ pending: z.number().int() });
export type PendingCount = z.infer<typeof PendingCount>;

const SellCents = z.number().int().min(1).max(MAX_PRICE_CENTS);

export const ApproveBody = z.object({ sellCents: SellCents.optional() }).strict();
export type ApproveBody = z.infer<typeof ApproveBody>;

export const BatchApproveBody = z
  .object({
    sellCents: z
      .record(z.uuid(), SellCents)
      .refine((r) => Object.keys(r).length <= 200, { message: 'too many' })
      .optional(),
  })
  .strict();
export type BatchApproveBody = z.infer<typeof BatchApproveBody>;

export const EmptyBody = z.object({}).strict();

export const ApproveAnswer = z.object({ state: z.literal('approved'), changed: z.boolean() });
export type ApproveAnswer = z.infer<typeof ApproveAnswer>;

export const RejectAnswer = z.object({ state: z.literal('rejected') });
export type RejectAnswer = z.infer<typeof RejectAnswer>;

export const LeftReason = z.enum(['stale', 'inactive', 'invalid_price']);
export const BatchApproveAnswer = z.object({
  approved: z.number().int(),
  unchanged: z.number().int(),
  left: z.array(z.object({ id: z.uuid(), reason: LeftReason })),
});
export type BatchApproveAnswer = z.infer<typeof BatchApproveAnswer>;

export const BatchRejectAnswer = z.object({ rejected: z.number().int() });
export type BatchRejectAnswer = z.infer<typeof BatchRejectAnswer>;

export const ProposalError = z.union([
  z.object({ error: z.literal('already'), state: ProposalState }),
  z.object({ error: z.enum(['stale', 'inactive']) }),
  z.object({ error: z.literal('invalid_price'), reason: PriceErrorCode }),
]);
export type ProposalError = z.infer<typeof ProposalError>;
