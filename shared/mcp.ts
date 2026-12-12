import { z } from 'zod';
import { BRAND_NAME_MAX } from './brands';
import { searchKey } from './catalog';
import { PART_NAME_MAX } from './parts';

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

export const ToolProposalKind = z.enum(['precio', 'alta', 'baja']);
export type ToolProposalKind = z.infer<typeof ToolProposalKind>;

export const ListProposalsInput = z
  .object({
    tipo: ToolProposalKind.optional().describe(
      'Tipo: precio (cambio de precio), alta (producto nuevo) o baja (desactivar).',
    ),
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

export const ToolPriceProposal = z
  .object({
    tipo: z.literal('precio'),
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
export type ToolPriceProposal = z.infer<typeof ToolPriceProposal>;

/** Spec 027: a possible new product, as listed. */
export const ToolNewProductProposal = z
  .object({
    tipo: z.literal('alta'),
    propuesta: z.uuid(),
    lote: z.uuid(),
    nombre: z.string(),
    compra: z.string(),
    compraCents: z.number().int(),
    marca: z.string(),
    marcaExiste: z.boolean(),
    posibleDuplicado: z.uuid().nullable(),
    motivo: z.string(),
    origen: z.string(),
    canal: z.string(),
    creada: z.iso.datetime(),
    estado: ToolProposalState,
    decidida: z.iso.datetime().nullable(),
  })
  .strip();

/** Spec 027: a proposed deactivation, as listed. */
export const ToolDeactivationProposal = z
  .object({
    tipo: z.literal('baja'),
    propuesta: z.uuid(),
    lote: z.uuid(),
    id: z.uuid(),
    nombre: z.string(),
    marca: z.string(),
    motivo: z.string(),
    origen: z.string(),
    canal: z.string(),
    creada: z.iso.datetime(),
    estado: ToolProposalState,
    decidida: z.iso.datetime().nullable(),
  })
  .strip();

export const ToolProposal = z.discriminatedUnion('tipo', [
  ToolPriceProposal,
  ToolNewProductProposal,
  ToolDeactivationProposal,
]);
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
      // Spec 027: the part's pending deactivation, if any.
      bajaPendiente: z
        .object({ propuesta: z.uuid(), motivo: z.string(), creada: z.iso.datetime() })
        .strip()
        .nullable(),
    }).strip(),
  })
  .strip();
export type PartDetailOutput = z.infer<typeof PartDetailOutput>;

// ---- Spec 027: new-product and deactivation proposals (decisions 006, 019, 049, 053) ----

const Origin = z
  .string()
  .trim()
  .min(1)
  .max(ORIGIN_MAX)
  .describe('De dónde viene: "Nota Proveedor X 2026-12-01", "orden del admin en el chat".');
const Reason = z.string().trim().min(1).max(REASON_MAX);

export const NewProductLine = z
  .object({
    nombre: z
      .string()
      .max(PART_NAME_MAX)
      .describe('Nombre de la refacción como irá en el catálogo.'),
    compra: ToolNumber.describe(
      'Precio de compra en pesos, por ejemplo 350.50 (hasta dos decimales).',
    ),
    marca: z
      .string()
      .max(BRAND_NAME_MAX)
      .describe(
        'Marca. Si no existe en el catálogo se guarda como texto y el admin la elige al aprobar.',
      ),
    motivo: Reason.describe('Por qué, por ejemplo "viene en la nota y no está en el catálogo".'),
  })
  .strict();

export const NewProductInput = z
  .object({ origen: Origin, productos: z.array(NewProductLine).min(1).max(PROPOSAL_LINES_MAX) })
  .strict();
export type NewProductInput = z.infer<typeof NewProductInput>;

export const NewProductOutput = z
  .object({
    lote: z.uuid(),
    creadas: z.array(
      z
        .object({
          linea: z.number().int(),
          propuesta: z.uuid(),
          nombre: z.string(),
          compra: z.string(),
          compraCents: z.number().int(),
          marca: z.string(),
          marcaExiste: z.boolean(),
          posibleDuplicado: z
            .object({ id: z.uuid(), nombre: z.string(), activa: z.boolean() })
            .strip()
            .nullable(),
          reemplazo: z.array(z.uuid()),
        })
        .strip(),
    ),
  })
  .strip();
export type NewProductOutput = z.infer<typeof NewProductOutput>;

export const DeactivationLine = z
  .object({
    id: z.uuid().describe('El id de la refacción (de buscar_refaccion).'),
    motivo: Reason.describe('Por qué se da de baja, por ejemplo "el proveedor ya no la surte".'),
  })
  .strict();

export const DeactivationInput = z
  .object({ origen: Origin, refacciones: z.array(DeactivationLine).min(1).max(PROPOSAL_LINES_MAX) })
  .strict();
export type DeactivationInput = z.infer<typeof DeactivationInput>;

export const DeactivationOutput = z
  .object({
    lote: z.uuid(),
    creadas: z.array(
      z
        .object({
          linea: z.number().int(),
          propuesta: z.uuid(),
          id: z.uuid(),
          nombre: z.string(),
          marca: z.string(),
          reemplazo: z.array(z.uuid()),
        })
        .strip(),
    ),
  })
  .strip();
export type DeactivationOutput = z.infer<typeof DeactivationOutput>;
