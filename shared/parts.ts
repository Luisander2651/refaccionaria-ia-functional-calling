import { z } from 'zod';
import { AuditEntry } from './audit';
import { MAX_MARGIN_BP, MAX_PRICE_CENTS, MIN_PRICE_CENTS } from './pricing';

/** Parts (spec 006; decisions 010, 019 and 031). */

export const PART_NAME_MAX = 200;

/** Trims and collapses inner whitespace: the name as stored and shown. */
export function tidyPartName(name: string): string {
  return name.trim().replace(/\s+/g, ' ');
}

export const PartName = z
  .string()
  .transform(tidyPartName)
  .pipe(z.string().min(1).max(PART_NAME_MAX));

const cents = z.number().int().min(MIN_PRICE_CENTS).max(MAX_PRICE_CENTS);

/** Every field of a part: panel only (spec 008), never a public route. */
export const AdminPart = z.object({
  id: z.uuid(),
  name: z.string(),
  brandId: z.uuid(),
  brandName: z.string(),
  buyCents: cents,
  marginBp: z.number().int().min(0).max(MAX_MARGIN_BP),
  sellCents: cents,
  active: z.boolean(),
});
export type AdminPart = z.infer<typeof AdminPart>;

/**
 * What the public catalog may show of a part (S-13, A-5): an explicit allow-list. Parsing any
 * wider object (a row, an `AdminPart`) drops every other field; buy price and margin never
 * get through.
 */
export const PublicPart = z
  .object({
    id: z.uuid(),
    name: z.string(),
    brandName: z.string(),
    sellCents: cents,
  })
  .strip();
export type PublicPart = z.infer<typeof PublicPart>;

// ---- Spec 008: panel routes /api/admin/parts ----

/** Reasons a price is refused (`shared/pricing.ts` PriceError), for the 400 answer. */
export const PriceErrorCode = z.enum([
  'not_integer',
  'buy_out_of_range',
  'sell_out_of_range',
  'margin_out_of_range',
  'sell_below_buy',
  'percent_out_of_range',
  'margin_or_sell_required',
]);

const intField = z.number().int();

/** Buy price and margin OR sell price, as typed in the form (the server recalculates). */
export const PriceInput = z
  .object({ buyCents: intField, marginBp: intField.optional(), sellCents: intField.optional() })
  .strict();
export type PriceInput = z.infer<typeof PriceInput>;

export const CreatePartBody = z
  .object({
    name: z.string().max(1_000),
    brandId: z.uuid(),
    buyCents: intField,
    marginBp: intField.optional(),
    sellCents: intField.optional(),
  })
  .strict();
export type CreatePartBody = z.infer<typeof CreatePartBody>;

export const UpdatePartBody = z
  .object({
    expectedUpdatedAt: z.iso.datetime(),
    name: z.string().max(1_000).optional(),
    brandId: z.uuid().optional(),
    price: PriceInput.optional(),
  })
  .strict()
  .refine((b) => b.name !== undefined || b.brandId !== undefined || b.price !== undefined, {
    message: 'nothing to change',
  });
export type UpdatePartBody = z.infer<typeof UpdatePartBody>;

/** Body of deactivate and reactivate. */
export const PartStateBody = z.object({ expectedUpdatedAt: z.iso.datetime() }).strict();
export type PartStateBody = z.infer<typeof PartStateBody>;

export const PART_PAGE_SIZE = 25;

export const PartListQuery = z
  .object({
    q: z.string().trim().min(1).max(100).optional(),
    brandId: z.uuid().optional(),
    status: z.enum(['active', 'inactive', 'all']).optional(),
    sort: z.enum(['recent', 'name']).optional(),
    page: z.coerce.number().int().min(1).max(100_000).optional(),
  })
  .strict();
export type PartListQuery = z.infer<typeof PartListQuery>;

/** A part in the panel, with the stamp the admin sends back to edit it (decision 032). */
export const PanelPart = AdminPart.extend({ updatedAt: z.iso.datetime() });
export type PanelPart = z.infer<typeof PanelPart>;

export const PartList = z.object({
  parts: z.array(PanelPart).max(PART_PAGE_SIZE),
  total: z.number().int().min(0),
  page: z.number().int().min(1),
  pages: z.number().int().min(1),
});
export type PartList = z.infer<typeof PartList>;

export const PartAnswer = z.object({ part: PanelPart });
export type PartAnswer = z.infer<typeof PartAnswer>;

export const PartDetail = z.object({ part: PanelPart, history: z.array(AuditEntry).max(5) });
export type PartDetail = z.infer<typeof PartDetail>;

export const InvalidPrice = z.object({ error: z.literal('invalid_price'), reason: PriceErrorCode });
export type InvalidPrice = z.infer<typeof InvalidPrice>;

/** 404 / 409 bodies specific to parts. */
export const PartError = z.object({ error: z.enum(['brand_not_found', 'stale', 'already']) });
export type PartError = z.infer<typeof PartError>;
