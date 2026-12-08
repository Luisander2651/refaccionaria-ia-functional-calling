import { z } from 'zod';

/** Brands (spec 005, decisions 005 and 030). A brand is also the category of its parts. */

export const BRAND_NAME_MAX = 60;

/** Trims and collapses inner whitespace: the name as it is stored and shown. */
export function tidyBrandName(name: string): string {
  return name.trim().replace(/\s+/g, ' ');
}

/**
 * The comparison key: two names are the same brand when their keys are equal, that is when they
 * only differ in capitals, accents or spaces (decision 030). "  LENÍN " → "lenin".
 */
export function brandKey(name: string): string {
  return tidyBrandName(name).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

/** A brand name as typed: tidied, 1–60 characters. */
export const BrandName = z
  .string()
  .transform(tidyBrandName)
  .pipe(z.string().min(1).max(BRAND_NAME_MAX));
export type BrandName = z.infer<typeof BrandName>;

export const Brand = z.object({
  id: z.uuid(),
  name: z.string(),
});
export type Brand = z.infer<typeof Brand>;
