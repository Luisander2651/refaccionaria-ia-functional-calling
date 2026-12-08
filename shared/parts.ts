import { z } from 'zod';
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
