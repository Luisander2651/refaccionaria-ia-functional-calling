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

/** A brand with how many parts it has, for the "Marcas" screen (spec 007). */
export const BrandWithCount = Brand.extend({ parts: z.number().int().min(0) });
export type BrandWithCount = z.infer<typeof BrandWithCount>;

/** 200 of `GET /api/admin/brands`. */
export const BrandList = z.object({ brands: z.array(BrandWithCount) });
export type BrandList = z.infer<typeof BrandList>;

/** Body of `POST /api/admin/brands` and `PATCH /api/admin/brands/:id`. */
export const BrandBody = z.object({ name: z.string().max(1_000) }).strict();
export type BrandBody = z.infer<typeof BrandBody>;

/** 409 when the name is the same brand as an existing one (decision 030). */
export const BrandDuplicate = z.object({ error: z.literal('duplicate'), brand: Brand });
export type BrandDuplicate = z.infer<typeof BrandDuplicate>;

/** 409 when deleting a brand that still has parts. */
export const BrandInUse = z.object({
  error: z.literal('brand_in_use'),
  parts: z.number().int().positive(),
});
export type BrandInUse = z.infer<typeof BrandInUse>;
