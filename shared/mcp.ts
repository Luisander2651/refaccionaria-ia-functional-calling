import { z } from 'zod';
import { searchKey } from './catalog';

/**
 * MCP tool contracts (spec 018; decisions 017, 047; A-6, S-07). Arguments are strict: an unknown
 * field is refused. Results are allow-lists: parsing a wider object drops every other field.
 * Field names are Spanish because Claude reads them in the admin's conversation.
 */

export const TOOL_TEXT_MAX = 100;
export const TOOL_MAX_WORDS = 8;
export const SEARCH_LIMIT_DEFAULT = 20;
export const SEARCH_LIMIT_MAX = 50;

/**
 * The words of a text as the tool search compares them (decision 047): the public search form
 * (no capitals, no accents) without punctuation. "Rod. SUP." → ["rod", "sup"].
 */
export function toolWords(text: string): string[] {
  const key = searchKey(text.replace(/[^\p{L}\p{N}\s]/gu, ' '));
  return key === '' ? [] : key.split(' ');
}

const ToolText = z
  .string()
  .max(TOOL_TEXT_MAX)
  .refine((t) => toolWords(t).length <= TOOL_MAX_WORDS, {
    message: `Máximo ${TOOL_MAX_WORDS} palabras.`,
  });

export const SearchPartsInput = z
  .object({
    consulta: ToolText.optional().describe(
      'Nombre de la refacción como viene en la nota: acepta abreviaturas ("rod. sup.") y errores de dedo.',
    ),
    marca: ToolText.optional().describe('Nombre de la marca (sin importar acentos ni mayúsculas).'),
    limite: z
      .number()
      .int()
      .min(1)
      .max(SEARCH_LIMIT_MAX)
      .optional()
      .describe(
        `Cuántos resultados devolver (1 a ${SEARCH_LIMIT_MAX}; ${SEARCH_LIMIT_DEFAULT} si no se indica).`,
      ),
  })
  .strict();
export type SearchPartsInput = z.infer<typeof SearchPartsInput>;

export const PartDetailInput = z
  .object({ id: z.uuid().describe('El id de la refacción, como lo da buscar_refaccion.') })
  .strict();
export type PartDetailInput = z.infer<typeof PartDetailInput>;

/** One part as the tools return it: prices in cents and as text, margin in basis points and as text. */
export const ToolPart = z
  .object({
    id: z.uuid(),
    nombre: z.string(),
    marca: z.string(),
    compra: z.string(),
    compraCents: z.number().int(),
    margen: z.string(),
    margenBp: z.number().int(),
    venta: z.string(),
    ventaCents: z.number().int(),
    activa: z.boolean(),
  })
  .strip();
export type ToolPart = z.infer<typeof ToolPart>;

export const SearchHit = ToolPart.extend({ coincidencia: z.number().min(0).max(1) }).strip();
export type SearchHit = z.infer<typeof SearchHit>;

export const SearchPartsOutput = z
  .object({
    resultados: z.array(SearchHit).max(SEARCH_LIMIT_MAX),
    total: z.number().int().min(0),
  })
  .strip();
export type SearchPartsOutput = z.infer<typeof SearchPartsOutput>;

export const PartDetailOutput = z
  .object({ refaccion: ToolPart.extend({ actualizada: z.iso.datetime() }).strip() })
  .strip();
export type PartDetailOutput = z.infer<typeof PartDetailOutput>;
