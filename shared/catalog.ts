import { z } from 'zod';
import { PublicPart } from './parts';

/** Public catalog (spec 009; decisions 005, 019, 037). Shapes of the public, GET-only routes. */

export const CATALOG_PAGE_SIZE = 24;
export const CATALOG_QUERY_MAX = 100;
export const CATALOG_MAX_WORDS = 8;

/**
 * The search form of a text: no capitals, no accents, single spaces (decision 037). Parts store
 * it as `search_key`; the typed words go through the same function. "  Cámara  DE gas" →
 * "camara de gas". Same normalisation as `brandKey` (decision 030).
 */
export function searchKey(text: string): string {
  return text.trim().replace(/\s+/g, ' ').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

/** The typed search split into words, each in its search form. Empty text → no words. */
export function searchWords(q: string): string[] {
  const key = searchKey(q);
  return key === '' ? [] : key.split(' ');
}

export const CatalogQuery = z
  .object({
    q: z
      .string()
      .trim()
      .min(1)
      .max(CATALOG_QUERY_MAX)
      .refine((q) => searchWords(q).length <= CATALOG_MAX_WORDS, { message: 'too many words' })
      .optional(),
    brandId: z.uuid().optional(),
    page: z.coerce.number().int().min(1).max(10_000).optional(),
  })
  .strict();
export type CatalogQuery = z.infer<typeof CatalogQuery>;

export const CatalogPartList = z.object({
  parts: z.array(PublicPart).max(CATALOG_PAGE_SIZE),
  total: z.number().int().min(0),
  page: z.number().int().min(1),
  pages: z.number().int().min(1),
});
export type CatalogPartList = z.infer<typeof CatalogPartList>;

/** A brand as the public sees it: only brands with active parts (R-1). */
export const PublicBrand = z.object({ id: z.uuid(), name: z.string() }).strip();
export type PublicBrand = z.infer<typeof PublicBrand>;

export const CatalogBrandList = z.object({ brands: z.array(PublicBrand) });
export type CatalogBrandList = z.infer<typeof CatalogBrandList>;

/** One part of the public catalog, for the product page (spec 010). */
export const CatalogPartAnswer = z.object({ part: PublicPart });
export type CatalogPartAnswer = z.infer<typeof CatalogPartAnswer>;
