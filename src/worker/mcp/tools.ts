import type { McpServer } from '@modelcontextprotocol/server';
import {
  DeactivationInput,
  DeactivationOutput,
  ListProposalsInput,
  ListProposalsOutput,
  NewProductInput,
  NewProductOutput,
  PartDetailInput,
  PartDetailOutput,
  PROPOSAL_LINES_MAX,
  PROPOSALS_PER_DAY,
  PriceProposalInput,
  PriceProposalOutput,
  SEARCH_LIMIT_DEFAULT,
  SearchPartsInput,
  SearchPartsOutput,
} from '../../../shared/mcp';
import type { Env } from '../env';
import { partDetailForAdmin, searchPartsForAdmin } from '../services/partLookup';
import {
  listProposals,
  proposeDeactivations,
  proposeNewProducts,
  proposePriceChanges,
} from '../services/proposals';

/**
 * The read tools (spec 018; `funcionamiento.md` §6.2; decision 047). Each one parses its
 * arguments with its strict schema (R-1), calls the read service and returns the service's
 * allow-listed answer as JSON text and as structured content (R-3). They only read (R-4, A-3).
 */

export const READ_TOOLS = ['buscar_refaccion', 'obtener_detalle'] as const;
export const PROPOSAL_TOOLS = [
  'proponer_cambio_precio',
  'proponer_alta',
  'proponer_baja',
  'listar_propuestas',
] as const;

type Result = {
  content: { type: 'text'; text: string }[];
  structuredContent?: Record<string, unknown>;
  isError?: boolean;
};

function ok(data: Record<string, unknown>): Result {
  return { content: [{ type: 'text', text: JSON.stringify(data) }], structuredContent: data };
}

function fail(text: string): Result {
  return { content: [{ type: 'text', text }], isError: true };
}

export const NEEDS_QUERY = 'Indica consulta o marca para buscar.';
export const NOT_FOUND = 'No existe una refacción con ese id.';

export function registerTools(server: McpServer, env: Env, adminId: string): void {
  server.registerTool(
    'buscar_refaccion',
    {
      title: 'Buscar refacción',
      description:
        'Busca refacciones del catálogo por nombre y/o marca. Tolera abreviaturas ("rod. sup."), ' +
        'errores de dedo y palabras de más. Incluye las inactivas (activa: false). Cada resultado ' +
        'trae precio de compra, margen y precio de venta (en texto y en centavos) y "coincidencia" ' +
        `de 0 a 1: 1 es exacta, debajo de 0.8 conviene confirmar con el admin. Devuelve hasta ${SEARCH_LIMIT_DEFAULT} ` +
        'resultados si no se indica limite; "total" cuenta todas las coincidencias. Solo lee.',
      inputSchema: SearchPartsInput,
      outputSchema: SearchPartsOutput,
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async (args) => {
      const out = await searchPartsForAdmin(env, args);
      return out ? ok(out) : fail(NEEDS_QUERY);
    },
  );

  server.registerTool(
    'obtener_detalle',
    {
      title: 'Detalle de refacción',
      description:
        'Una refacción por su id (de buscar_refaccion): nombre, marca, precio de compra, margen, ' +
        'precio de venta (en texto y en centavos), si está activa y cuándo se actualizó. Solo lee.',
      inputSchema: PartDetailInput,
      outputSchema: PartDetailOutput,
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async ({ id }) => {
      const out = await partDetailForAdmin(env, id);
      return out ? ok(out) : fail(NOT_FOUND);
    },
  );

  // ---- Spec 019: price proposals (decisions 018, 020, 050). They never touch the catalog. ----

  server.registerTool(
    'proponer_cambio_precio',
    {
      title: 'Proponer cambio de precio',
      description:
        'Propone cambiar el precio de una o varias refacciones (un lote). NO cambia el catálogo: ' +
        'el admin aprueba o rechaza en el panel. Cada línea dice qué precio cambia: "compra" (la ' +
        'venta se recalcula con el margen de la pieza, redondeada a $5) o "venta" (por porcentaje ' +
        'se redondea a $5; por valor se queda igual y el margen se calcula). Si la orden del admin ' +
        'no dice si es compra o venta, PREGÚNTALE antes de llamar. Manda porcentaje o valor, nunca ' +
        'un precio calculado por ti: el servidor hace las cuentas. Busca los ids con ' +
        `buscar_refaccion. Máximo ${PROPOSAL_LINES_MAX} líneas por llamada y ${PROPOSALS_PER_DAY} ` +
        'propuestas en 24 horas. Si una línea tiene error no se crea nada y la respuesta dice qué ' +
        'línea corregir. Una línea sin cambio de precio se reporta en "sinCambio". Una propuesta ' +
        'nueva reemplaza a la pendiente anterior de la misma pieza.',
      inputSchema: PriceProposalInput,
      outputSchema: PriceProposalOutput,
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
    },
    async (args) => {
      const out = await proposePriceChanges(env, adminId, args);
      if (out.kind === 'ok') return ok(out.value);
      if (out.kind === 'limit') {
        return fail(
          `Límite de ${PROPOSALS_PER_DAY} propuestas en 24 horas: quedan ${out.left}. No se creó nada.`,
        );
      }
      return fail(
        `No se creó nada. Corrige estas líneas: ${JSON.stringify({ lineas: out.errors })}`,
      );
    },
  );

  server.registerTool(
    'listar_propuestas',
    {
      title: 'Listar propuestas',
      description:
        'Lista las propuestas, las más nuevas primero. Filtra por tipo (precio, alta, baja), por ' +
        'estado (pendiente, aprobada, rechazada, reemplazada), por lote o por refacción (id; las ' +
        'altas no tienen refacción todavía). Cada una trae su tipo, motivo, origen y estado; las de ' +
        'precio, los precios actual y nuevo. Solo lee.',
      inputSchema: ListProposalsInput,
      outputSchema: ListProposalsOutput,
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async (args) => ok(await listProposals(env, args)),
  );

  // ---- Spec 027: new products and deactivations (decisions 006, 019, 049, 053) ----

  const refused = (out: { kind: 'lines'; errors: unknown } | { kind: 'limit'; left: number }) =>
    out.kind === 'limit'
      ? fail(
          `Límite de ${PROPOSALS_PER_DAY} propuestas en 24 horas: quedan ${out.left}. No se creó nada.`,
        )
      : fail(`No se creó nada. Corrige estas líneas: ${JSON.stringify({ lineas: out.errors })}`);

  server.registerTool(
    'proponer_alta',
    {
      title: 'Proponer producto nuevo',
      description:
        'Propone productos nuevos para el catálogo (por ejemplo, líneas de una nota que no ' +
        'encontraste con buscar_refaccion). NO crea nada: el admin aprueba o rechaza en el panel. ' +
        'Cada producto lleva nombre, precio de compra en pesos, marca y motivo. NO lleva margen ni ' +
        'precio de venta: el admin los pone al aprobar. Si la marca no existe se guarda como texto ' +
        '("marcaExiste": false). Si ya hay una refacción con ese nombre, la respuesta trae ' +
        '"posibleDuplicado": dile al admin, quizá conviene proponer un cambio de precio. Una ' +
        `propuesta nueva con el mismo nombre reemplaza a la pendiente. Máximo ${PROPOSAL_LINES_MAX} ` +
        `productos por llamada y ${PROPOSALS_PER_DAY} propuestas en 24 horas; si una línea tiene ` +
        'error no se crea nada.',
      inputSchema: NewProductInput,
      outputSchema: NewProductOutput,
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
    },
    async (args) => {
      const out = await proposeNewProducts(env, adminId, args);
      return out.kind === 'ok' ? ok(out.value) : refused(out);
    },
  );

  server.registerTool(
    'proponer_baja',
    {
      title: 'Proponer baja',
      description:
        'Propone desactivar refacciones del catálogo (ya no se venden). NO desactiva nada: el admin ' +
        'aprueba o rechaza en el panel, y una refacción desactivada se puede reactivar. Cada línea ' +
        'lleva el id (de buscar_refaccion) y el motivo. La refacción debe estar activa. Una baja ' +
        `nueva de la misma pieza reemplaza a la pendiente. Máximo ${PROPOSAL_LINES_MAX} por llamada ` +
        `y ${PROPOSALS_PER_DAY} propuestas en 24 horas; si una línea tiene error no se crea nada.`,
      inputSchema: DeactivationInput,
      outputSchema: DeactivationOutput,
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
    },
    async (args) => {
      const out = await proposeDeactivations(env, adminId, args);
      return out.kind === 'ok' ? ok(out.value) : refused(out);
    },
  );
}
