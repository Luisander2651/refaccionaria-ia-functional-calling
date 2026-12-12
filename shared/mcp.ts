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

// ---- Spec 019: price proposals (decisions 018, 020, 050) ----

export const PROPOSAL_LINES_MAX = 200;
export const PROPOSALS_PER_DAY = 1_000;
export const ORIGIN_MAX = 200;
export const REASON_MAX = 500;
export const LIST_LIMIT_DEFAULT = 50;
export const LIST_LIMIT_MAX = 100;
export const PENDING_IN_DETAIL_MAX = 20;

/** A number Claude sends for pesos or a percentage: finite and bounded; decimals checked per line. */
const ToolNumber = z.number().finite().min(-1_000_000_000).max(1_000_000_000);

export const PriceProposalLine = z
  .object({
    id: z.uuid().describe('El id de la refacción (de buscar_refaccion).'),
    precio: z
      .enum(['compra', 'venta'])
      .describe('Qué precio cambia. Si la orden del admin no lo dice, pregúntale antes.'),
    porcentaje: ToolNumber.optional().describe(
      'Cambio en porcentaje sobre el precio actual, por ejemplo 10 o -5 (hasta dos decimales). El servidor hace la cuenta.',
    ),
    valor: ToolNumber.optional().describe(
      'Precio nuevo en pesos, por ejemplo 1250.50 (hasta dos decimales). Usa porcentaje o valor, no los dos.',
    ),
    motivo: z
      .string()
      .trim()
      .min(1)
      .max(REASON_MAX)
      .describe('Por qué cambia, por ejemplo "la nota del proveedor subió el precio".'),
  })
  .strict();
export type PriceProposalLine = z.infer<typeof PriceProposalLine>;

export const PriceProposalInput = z
  .object({
    origen: z
      .string()
      .trim()
      .min(1)
      .max(ORIGIN_MAX)
      .describe('De dónde viene: "Nota Proveedor X 2026-12-01", "orden del admin en el chat".'),
    lineas: z.array(PriceProposalLine).min(1).max(PROPOSAL_LINES_MAX),
  })
  .strict();
export type PriceProposalInput = z.infer<typeof PriceProposalInput>;

/** A price as the tools show it: text and cents, margin as text and basis points. */
export const ToolPrice = z
  .object({
    compra: z.string(),
    compraCents: z.number().int(),
    margen: z.string(),
    margenBp: z.number().int(),
    venta: z.string(),
    ventaCents: z.number().int(),
  })
  .strip();
export type ToolPrice = z.infer<typeof ToolPrice>;

export const ToolPriceField = z.enum(['compra', 'venta']);

export const PriceProposalOutput = z
  .object({
    lote: z.uuid().nullable(),
    creadas: z.array(
      z
        .object({
          linea: z.number().int(),
          propuesta: z.uuid(),
          id: z.uuid(),
          nombre: z.string(),
          precio: ToolPriceField,
          actual: ToolPrice,
          nuevo: ToolPrice,
          reemplazo: z.array(z.uuid()),
        })
        .strip(),
    ),
    sinCambio: z.array(
      z.object({ linea: z.number().int(), id: z.uuid(), nombre: z.string() }).strip(),
    ),
  })
  .strip();
export type PriceProposalOutput = z.infer<typeof PriceProposalOutput>;

export const ToolProposalState = z.enum(['pendiente', 'aprobada', 'rechazada', 'reemplazada']);
export type ToolProposalState = z.infer<typeof ToolProposalState>;

export const ListProposalsInput = z
  .object({
    estado: ToolProposalState.optional(),
    lote: z.uuid().optional().describe('El id del lote (de proponer_cambio_precio).'),
    id: z.uuid().optional().describe('El id de una refacción.'),
    limite: z
      .number()
      .int()
      .min(1)
      .max(LIST_LIMIT_MAX)
      .optional()
      .describe(`Cuántas devolver (1 a ${LIST_LIMIT_MAX}; ${LIST_LIMIT_DEFAULT} si no se indica).`),
  })
  .strict();
export type ListProposalsInput = z.infer<typeof ListProposalsInput>;

export const ToolProposal = z
  .object({
    propuesta: z.uuid(),
    lote: z.uuid(),
    id: z.uuid(),
    nombre: z.string(),
    marca: z.string(),
    precio: ToolPriceField,
    actual: ToolPrice,
    nuevo: ToolPrice,
    motivo: z.string(),
    origen: z.string(),
    canal: z.string(),
    creada: z.iso.datetime(),
    estado: ToolProposalState,
    decidida: z.iso.datetime().nullable(),
  })
  .strip();
export type ToolProposal = z.infer<typeof ToolProposal>;

export const ListProposalsOutput = z
  .object({
    propuestas: z.array(ToolProposal).max(LIST_LIMIT_MAX),
    total: z.number().int().min(0),
  })
  .strip();
export type ListProposalsOutput = z.infer<typeof ListProposalsOutput>;

export const PendingInDetail = z
  .object({
    propuesta: z.uuid(),
    precio: ToolPriceField,
    nuevo: ToolPrice,
    creada: z.iso.datetime(),
  })
  .strip();

/** `obtener_detalle` (spec 018; spec 019 adds the pending proposals). */
export const PartDetailOutput = z
  .object({
    refaccion: ToolPart.extend({
      actualizada: z.iso.datetime(),
      propuestasPendientes: z.array(PendingInDetail).max(PENDING_IN_DETAIL_MAX),
    }).strip(),
  })
  .strip();
export type PartDetailOutput = z.infer<typeof PartDetailOutput>;
