import { z } from 'zod';
import { PriceErrorCode } from './parts';
import { MAX_MARGIN_BP, MAX_PRICE_CENTS } from './pricing';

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

/** Spec 029: a possible new product in the review (decisions 006, 049, 053). */
export const NewProductReviewRow = z.object({
  id: z.uuid(),
  name: z.string(),
  buyCents: z.number().int(),
  /** The brand as Claude sent it. */
  brandText: z.string(),
  /** The brand matched when the proposal was created, if any. */
  brandId: z.uuid().nullable(),
  brandName: z.string().nullable(),
  /** A part with the same name now (recomputed), if any. */
  duplicate: z.object({ id: z.uuid(), name: z.string(), active: z.boolean() }).nullable(),
  reason: z.string(),
  state: ProposalState,
  createdPartId: z.uuid().nullable(),
});
export type NewProductReviewRow = z.infer<typeof NewProductReviewRow>;

/** Spec 029: a proposed deactivation in the review. */
export const DeactivationReviewRow = z.object({
  id: z.uuid(),
  partId: z.uuid(),
  partName: z.string(),
  brandName: z.string(),
  partActive: z.boolean(),
  reason: z.string(),
  state: ProposalState,
});
export type DeactivationReviewRow = z.infer<typeof DeactivationReviewRow>;

export const ReviewBatch = z.object({
  id: z.uuid(),
  origin: z.string(),
  channel: z.string(),
  adminEmail: z.string(),
  createdAt: z.iso.datetime(),
  /** Price proposals (spec 014). */
  rows: z.array(ReviewRow),
  /** Spec 029. */
  newProducts: z.array(NewProductReviewRow),
  deactivations: z.array(DeactivationReviewRow),
});
export type ReviewBatch = z.infer<typeof ReviewBatch>;

export const ReviewList = z.object({ batches: z.array(ReviewBatch), pending: z.number().int() });
export type ReviewList = z.infer<typeof ReviewList>;

export const PendingCount = z.object({ pending: z.number().int() });
export type PendingCount = z.infer<typeof PendingCount>;

const SellCents = z.number().int().min(1).max(MAX_PRICE_CENTS);

/**
 * Price proposals: an optional sell price (spec 014). New products (spec 029): exactly one of
 * margin or sell price, and exactly one of an existing brand id or a new brand name. The name
 * and buy price always come from the proposal (S-08).
 */
const MarginBp = z.number().int().min(0).max(MAX_MARGIN_BP);
const NewBrand = z.string().max(1_000);
export const ApproveBody = z
  .object({
    sellCents: SellCents.optional(),
    marginBp: MarginBp.optional(),
    brandId: z.uuid().optional(),
    newBrand: NewBrand.optional(),
  })
  .strict();
export type ApproveBody = z.infer<typeof ApproveBody>;

export const BatchApproveBody = z
  .object({
    sellCents: z
      .record(z.uuid(), SellCents)
      .refine((r) => Object.keys(r).length <= 200, { message: 'too many' })
      .optional(),
    /** Spec 029: the decisions for new products, by proposal id. */
    newProducts: z
      .record(
        z.uuid(),
        z
          .object({
            sellCents: SellCents.optional(),
            marginBp: MarginBp.optional(),
            brandId: z.uuid().optional(),
            newBrand: NewBrand.optional(),
          })
          .strict(),
      )
      .refine((r) => Object.keys(r).length <= 200, { message: 'too many' })
      .optional(),
  })
  .strict();
export type BatchApproveBody = z.infer<typeof BatchApproveBody>;

export const EmptyBody = z.object({}).strict();

export const ApproveAnswer = z.object({
  state: z.literal('approved'),
  changed: z.boolean(),
  /** Spec 029: the part a new product created. */
  partId: z.uuid().optional(),
});
export type ApproveAnswer = z.infer<typeof ApproveAnswer>;

export const RejectAnswer = z.object({ state: z.literal('rejected') });
export type RejectAnswer = z.infer<typeof RejectAnswer>;

export const LeftReason = z.enum([
  'stale',
  'inactive',
  'invalid_price',
  'needs_margin',
  'invalid_brand',
  'brand_not_found',
]);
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
  z.object({
    error: z.enum(['stale', 'inactive', 'needs_margin', 'invalid_brand', 'brand_not_found']),
  }),
  z.object({ error: z.literal('invalid_price'), reason: PriceErrorCode }),
]);
export type ProposalError = z.infer<typeof ProposalError>;
