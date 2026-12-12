import type { McpServer } from '@modelcontextprotocol/server';
import {
  PartDetailInput,
  PartDetailOutput,
  SEARCH_LIMIT_DEFAULT,
  SearchPartsInput,
  SearchPartsOutput,
} from '../../../shared/mcp';
import type { Env } from '../env';
import { partDetailForAdmin, searchPartsForAdmin } from '../services/partLookup';

/**
 * The read tools (spec 018; `funcionamiento.md` §6.2; decision 047). Each one parses its
 * arguments with its strict schema (R-1), calls the read service and returns the service's
 * allow-listed answer as JSON text and as structured content (R-3). They only read (R-4, A-3).
 */

export const READ_TOOLS = ['buscar_refaccion', 'obtener_detalle'] as const;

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

export function registerReadTools(server: McpServer, env: Env): void {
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
}
