/**
 * Proposals from Claude (spec 019; decisions 011, 012, 018, 020, 050). Only proposal tables are
 * written: never `parts`, `brands` or `audit_log` (A-3, A-4). Every price is computed here with
 * the shared price rules (`changePrice`, A-2); Claude only sends a percentage or a value.
 *
 * A call costs at most 4 D1 calls whatever its size (P-07): the parts, the 24-hour count, the
 * pending proposals it supersedes, and one write batch.
 */
import {
  LIST_LIMIT_DEFAULT,
  ListProposalsOutput,
  PENDING_IN_DETAIL_MAX,
  PROPOSALS_PER_DAY,
  type PriceProposalInput,
  PriceProposalOutput,
  type ToolPrice,
  type ToolProposalState,
} from '../../../shared/mcp';
import { formatPercent, formatPesos } from '../../../shared/money';
import { changePrice, type Price, type PriceError } from '../../../shared/pricing';
import {
  countPriceProposalRows,
  countProposalsSince,
  findPartsByIds,
  findPendingPriceProposals,
  listPriceProposalRows,
  type NewPriceProposal,
  type PriceProposalRow,
  type ProposalFilter,
  writePriceProposals,
} from '../db/proposals';
import type { Env } from '../env';

const DAY_MS = 24 * 60 * 60 * 1000;

export function toolPrice(p: Price): ToolPrice {
  return {
    compra: formatPesos(p.buyCents),
    compraCents: p.buyCents,
    margen: formatPercent(p.marginBp),
    margenBp: p.marginBp,
    venta: formatPesos(p.sellCents),
    ventaCents: p.sellCents,
  };
}

const PRICE_ERRORS: Record<PriceError, string> = {
  not_integer: 'el número tiene más de dos decimales',
  buy_out_of_range: 'el precio de compra quedaría fuera de rango ($0.01 a $1,000,000.00)',
  sell_out_of_range: 'el precio de venta quedaría fuera de rango ($0.01 a $1,000,000.00)',
  margin_out_of_range: 'el margen quedaría fuera de rango (0 a 1,000 %)',
  sell_below_buy: 'el precio de venta quedaría abajo del precio de compra',
  percent_out_of_range: 'el porcentaje debe estar entre -90 y 1,000',
  margin_or_sell_required: 'falta el margen o el precio de venta',
};

/** Pesos or a percentage with at most two decimals, as an integer of hundredths; else null. */
export function hundredths(n: number): number | null {
  const v = Math.round(n * 100);
  return Math.abs(n * 100 - v) < 1e-6 && Number.isSafeInteger(v) ? v : null;
}

export type LineError = { linea: number; motivo: string };

export type ProposeResult =
  | { kind: 'ok'; value: PriceProposalOutput }
  | { kind: 'lines'; errors: LineError[] }
  | { kind: 'limit'; left: number };

/**
 * `proponer_cambio_precio`: all or nothing (decision 050). Lines are numbered from 1 as Claude
 * sent them. The admin comes from the token, never from an argument (A-7).
 */
export async function proposePriceChanges(
  env: Env,
  adminId: string,
  input: PriceProposalInput,
  now = new Date(),
): Promise<ProposeResult> {
  const errors: LineError[] = [];
  const seen = new Set<string>();
  for (const [i, line] of input.lineas.entries()) {
    const linea = i + 1;
    if ((line.porcentaje === undefined) === (line.valor === undefined)) {
      errors.push({ linea, motivo: 'indica porcentaje o valor (uno de los dos)' });
    }
    if (seen.has(line.id)) errors.push({ linea, motivo: 'la refacción ya está en otra línea' });
    seen.add(line.id);
  }
  if (errors.length > 0) return { kind: 'lines', errors };

  const ids = [...seen];
  const found = new Map((await findPartsByIds(env.DB, ids)).map((p) => [p.id, p]));

  type Planned = { linea: number; row: NewPriceProposal; name: string };
  const planned: Planned[] = [];
  const unchanged: PriceProposalOutput['sinCambio'] = [];
  for (const [i, line] of input.lineas.entries()) {
    const linea = i + 1;
    const part = found.get(line.id);
    if (!part) {
      errors.push({ linea, motivo: 'no existe una refacción con ese id' });
      continue;
    }
    if (!part.active) {
      errors.push({ linea, motivo: 'la refacción está inactiva; reactívala en el panel primero' });
      continue;
    }
    const amount = hundredths((line.porcentaje ?? line.valor) as number);
    if (amount === null) {
      errors.push({ linea, motivo: PRICE_ERRORS.not_integer });
      continue;
    }
    const field = line.precio === 'compra' ? 'buy' : 'sell';
    const current: Price = {
      buyCents: part.buy_cents,
      marginBp: part.margin_bp,
      sellCents: part.sell_cents,
    };
    const result = changePrice(
      current,
      line.porcentaje !== undefined ? { field, percentBp: amount } : { field, valueCents: amount },
    );
    if (!result.ok) {
      errors.push({ linea, motivo: PRICE_ERRORS[result.reason] });
      continue;
    }
    const next = result.price;
    if (
      next.buyCents === current.buyCents &&
      next.marginBp === current.marginBp &&
      next.sellCents === current.sellCents
    ) {
      unchanged.push({ linea, id: part.id, nombre: part.name });
      continue;
    }
    planned.push({
      linea,
      name: part.name,
      row: {
        id: crypto.randomUUID(),
        partId: part.id,
        field,
        percentBp: line.porcentaje !== undefined ? amount : null,
        valueCents: line.valor !== undefined ? amount : null,
        currentBuy: current.buyCents,
        currentMargin: current.marginBp,
        currentSell: current.sellCents,
        currentStamp: part.updated_at,
        proposedBuy: next.buyCents,
        proposedMargin: next.marginBp,
        proposedSell: next.sellCents,
        reason: line.motivo,
      },
    });
  }
  if (errors.length > 0) return { kind: 'lines', errors };
  if (planned.length === 0) {
    return {
      kind: 'ok',
      value: PriceProposalOutput.parse({ lote: null, creadas: [], sinCambio: unchanged }),
    };
  }

  const since = new Date(now.getTime() - DAY_MS).toISOString();
  const used = await countProposalsSince(env.DB, adminId, since);
  if (used + planned.length > PROPOSALS_PER_DAY) {
    return { kind: 'limit', left: Math.max(0, PROPOSALS_PER_DAY - used) };
  }

  const superseded = new Map<string, string[]>();
  for (const p of await findPendingPriceProposals(
    env.DB,
    planned.map((p) => p.row.partId),
  )) {
    superseded.set(p.part_id, [...(superseded.get(p.part_id) ?? []), p.id]);
  }

  const batchId = crypto.randomUUID();
  await writePriceProposals(
    env.DB,
    { id: batchId, admin_id: adminId, origin: input.origen, created_at: now.toISOString() },
    planned.map((p) => p.row),
  );

  return {
    kind: 'ok',
    value: PriceProposalOutput.parse({
      lote: batchId,
      creadas: planned.map(({ linea, name, row }) => ({
        linea,
        propuesta: row.id,
        id: row.partId,
        nombre: name,
        precio: row.field === 'buy' ? 'compra' : 'venta',
        actual: toolPrice({
          buyCents: row.currentBuy,
          marginBp: row.currentMargin,
          sellCents: row.currentSell,
        }),
        nuevo: toolPrice({
          buyCents: row.proposedBuy,
          marginBp: row.proposedMargin,
          sellCents: row.proposedSell,
        }),
        reemplazo: superseded.get(row.partId) ?? [],
      })),
      sinCambio: unchanged,
    }),
  };
}

// ---- Listing ----

const TO_DB_STATE = {
  pendiente: 'pending',
  aprobada: 'approved',
  rechazada: 'rejected',
  reemplazada: 'superseded',
} as const satisfies Record<ToolProposalState, ProposalFilter['state']>;

const TO_TOOL_STATE: Record<string, ToolProposalState> = {
  pending: 'pendiente',
  approved: 'aprobada',
  rejected: 'rechazada',
  superseded: 'reemplazada',
};

function toToolProposal(r: PriceProposalRow) {
  return {
    propuesta: r.id,
    lote: r.batch_id,
    id: r.part_id,
    nombre: r.part_name,
    marca: r.brand_name,
    precio: r.field === 'buy' ? 'compra' : 'venta',
    actual: toolPrice({
      buyCents: r.current_buy_cents,
      marginBp: r.current_margin_bp,
      sellCents: r.current_sell_cents,
    }),
    nuevo: toolPrice({
      buyCents: r.proposed_buy_cents,
      marginBp: r.proposed_margin_bp,
      sellCents: r.proposed_sell_cents,
    }),
    motivo: r.reason,
    origen: r.origin,
    canal: r.channel,
    creada: r.created_at,
    estado: TO_TOOL_STATE[r.state],
    decidida: r.decided_at,
  };
}

/** `listar_propuestas`: every admin's price proposals, newest first (decision 050). */
export async function listProposals(
  env: Env,
  input: { estado?: ToolProposalState; lote?: string; id?: string; limite?: number },
): Promise<ListProposalsOutput> {
  const filter: ProposalFilter = {
    state: input.estado ? TO_DB_STATE[input.estado] : undefined,
    batchId: input.lote,
    partId: input.id,
  };
  const [rows, total] = await Promise.all([
    listPriceProposalRows(env.DB, filter, input.limite ?? LIST_LIMIT_DEFAULT),
    countPriceProposalRows(env.DB, filter),
  ]);
  return ListProposalsOutput.parse({ propuestas: rows.map(toToolProposal), total });
}

/** The pending price proposals of one part, for `obtener_detalle`. */
export async function pendingProposalsOfPart(env: Env, partId: string) {
  const rows = await listPriceProposalRows(
    env.DB,
    { state: 'pending', partId },
    PENDING_IN_DETAIL_MAX,
  );
  return rows.map((r) => {
    const t = toToolProposal(r);
    return { propuesta: t.propuesta, precio: t.precio, nuevo: t.nuevo, creada: t.creada };
  });
}
