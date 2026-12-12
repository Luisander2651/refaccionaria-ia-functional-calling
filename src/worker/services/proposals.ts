/**
 * Proposals from Claude (spec 019; decisions 011, 012, 018, 020, 050). Only proposal tables are
 * written: never `parts`, `brands` or `audit_log` (A-3, A-4). Every price is computed here with
 * the shared price rules (`changePrice`, A-2); Claude only sends a percentage or a value.
 *
 * A call costs at most 4 D1 calls whatever its size (P-07): the parts, the 24-hour count, the
 * pending proposals it supersedes, and one write batch.
 */

import { brandKey, tidyBrandName } from '../../../shared/brands';
import { searchKey } from '../../../shared/catalog';
import {
  type DeactivationInput,
  DeactivationOutput,
  LIST_LIMIT_DEFAULT,
  ListProposalsOutput,
  type NewProductInput,
  NewProductOutput,
  PENDING_IN_DETAIL_MAX,
  PROPOSALS_PER_DAY,
  type PriceProposalInput,
  PriceProposalOutput,
  type ToolPrice,
  type ToolProposalKind,
  type ToolProposalState,
} from '../../../shared/mcp';
import { formatPercent, formatPesos } from '../../../shared/money';
import { tidyPartName } from '../../../shared/parts';
import {
  changePrice,
  MAX_PRICE_CENTS,
  MIN_PRICE_CENTS,
  type Price,
  type PriceError,
} from '../../../shared/pricing';
import {
  countPriceProposalRows,
  countProposalsSince,
  findBrandsByKeys,
  findPartsByIds,
  findPartsBySearchKeys,
  findPendingDeactivations,
  findPendingNewProducts,
  findPendingPriceProposals,
  listDeactivationRows,
  listNewProductRows,
  listPriceProposalRows,
  type NewPriceProposal,
  type PriceProposalRow,
  type ProposalFilter,
  type ProposalPartRow,
  writeDeactivationProposals,
  writeNewProductProposals,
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
    tipo: 'precio' as const,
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
/**
 * `listar_propuestas`: every admin's proposals of every kind (or one `tipo`), newest first
 * (decisions 050, 053). Each kind is read with the limit and merged; `total` adds the counts.
 */
export async function listProposals(
  env: Env,
  input: {
    tipo?: ToolProposalKind;
    estado?: ToolProposalState;
    lote?: string;
    id?: string;
    limite?: number;
  },
): Promise<ListProposalsOutput> {
  const limit = input.limite ?? LIST_LIMIT_DEFAULT;
  const filter: ProposalFilter = {
    state: input.estado ? TO_DB_STATE[input.estado] : undefined,
    batchId: input.lote,
    partId: input.id,
  };
  const want = (k: ToolProposalKind) => !input.tipo || input.tipo === k;
  const none = { rows: [], total: 0 };
  const [price, fresh, gone] = await Promise.all([
    want('precio')
      ? Promise.all([
          listPriceProposalRows(env.DB, filter, limit),
          countPriceProposalRows(env.DB, filter),
        ]).then(([rows, total]) => ({ rows: rows.map(toToolProposal), total }))
      : none,
    // A new product has no part yet: an `id` filter leaves them out.
    want('alta') && !input.id
      ? listNewProductRows(env.DB, filter, limit).then(({ rows, total }) => ({
          rows: rows.map((r) => ({
            tipo: 'alta' as const,
            propuesta: r.id,
            lote: r.batch_id,
            nombre: r.name,
            compra: formatPesos(r.buy_cents),
            compraCents: r.buy_cents,
            marca: r.brand_name ?? r.brand_text,
            marcaExiste: r.brand_name !== null,
            posibleDuplicado: r.duplicate_part_id,
            motivo: r.reason,
            origen: r.origin,
            canal: r.channel,
            creada: r.created_at,
            estado: TO_TOOL_STATE[r.state],
            decidida: r.decided_at,
          })),
          total,
        }))
      : none,
    want('baja')
      ? listDeactivationRows(env.DB, filter, limit).then(({ rows, total }) => ({
          rows: rows.map((r) => ({
            tipo: 'baja' as const,
            propuesta: r.id,
            lote: r.batch_id,
            id: r.part_id,
            nombre: r.part_name,
            marca: r.brand_name,
            motivo: r.reason,
            origen: r.origin,
            canal: r.channel,
            creada: r.created_at,
            estado: TO_TOOL_STATE[r.state],
            decidida: r.decided_at,
          })),
          total,
        }))
      : none,
  ]);
  const merged = [...price.rows, ...fresh.rows, ...gone.rows]
    .sort((a, b) =>
      a.creada === b.creada ? (a.propuesta < b.propuesta ? 1 : -1) : a.creada < b.creada ? 1 : -1,
    )
    .slice(0, limit);
  return ListProposalsOutput.parse({
    propuestas: merged,
    total: price.total + fresh.total + gone.total,
  });
}

/** The part's pending deactivation, for `obtener_detalle` (spec 027). */
export async function pendingDeactivationOfPart(env: Env, partId: string) {
  const { rows } = await listDeactivationRows(env.DB, { state: 'pending', partId }, 1);
  const r = rows[0];
  return r ? { propuesta: r.id, motivo: r.reason, creada: r.created_at } : null;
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

// ---- Spec 027: new products and deactivations (decisions 006, 019, 049, 050, 053) ----

export type NewProductResult =
  | { kind: 'ok'; value: NewProductOutput }
  | { kind: 'lines'; errors: LineError[] }
  | { kind: 'limit'; left: number };

async function withinLimit(env: Env, adminId: string, n: number, now: Date) {
  const since = new Date(now.getTime() - DAY_MS).toISOString();
  const used = await countProposalsSince(env.DB, adminId, since);
  return used + n > PROPOSALS_PER_DAY ? Math.max(0, PROPOSALS_PER_DAY - used) : null;
}

/** `proponer_alta`: possible new products, all or nothing. No margin, no sell price (006). */
export async function proposeNewProducts(
  env: Env,
  adminId: string,
  input: NewProductInput,
  now = new Date(),
): Promise<NewProductResult> {
  const errors: LineError[] = [];
  const seen = new Set<string>();
  type Line = {
    linea: number;
    name: string;
    key: string;
    buy: number;
    brand: string;
    reason: string;
  };
  const lines: Line[] = [];
  for (const [i, p] of input.productos.entries()) {
    const linea = i + 1;
    const name = tidyPartName(p.nombre);
    const brand = tidyBrandName(p.marca);
    const buy = hundredths(p.compra);
    if (name === '') errors.push({ linea, motivo: 'falta el nombre' });
    else if (brand === '') errors.push({ linea, motivo: 'falta la marca' });
    else if (buy === null) errors.push({ linea, motivo: PRICE_ERRORS.not_integer });
    else if (buy < MIN_PRICE_CENTS || buy > MAX_PRICE_CENTS) {
      errors.push({ linea, motivo: PRICE_ERRORS.buy_out_of_range });
    } else {
      const key = searchKey(name);
      if (seen.has(key)) errors.push({ linea, motivo: 'ese nombre ya está en otra línea' });
      else lines.push({ linea, name, key, buy, brand, reason: p.motivo });
      seen.add(key);
    }
  }
  if (errors.length > 0) return { kind: 'lines', errors };

  const left = await withinLimit(env, adminId, lines.length, now);
  if (left !== null) return { kind: 'limit', left };

  const keys = lines.map((l) => l.key);
  const [brandRows, dupRows, pending] = await Promise.all([
    findBrandsByKeys(env.DB, [...new Set(lines.map((l) => brandKey(l.brand)))]),
    findPartsBySearchKeys(env.DB, keys),
    findPendingNewProducts(env.DB, keys),
  ]);
  const brandOf = new Map(brandRows.map((b) => [b.name_key, b]));
  const dupOf = new Map<string, (typeof dupRows)[number]>();
  for (const d of dupRows) if (!dupOf.has(d.search_key)) dupOf.set(d.search_key, d);
  const replaced = new Map<string, string[]>();
  for (const p of pending) replaced.set(p.name_key, [...(replaced.get(p.name_key) ?? []), p.id]);

  const rows = lines.map((l) => {
    const brand = brandOf.get(brandKey(l.brand));
    const dup = dupOf.get(l.key);
    return {
      line: l,
      brand,
      dup,
      row: {
        id: crypto.randomUUID(),
        name: l.name,
        nameKey: l.key,
        buyCents: l.buy,
        brandText: l.brand,
        brandId: brand?.id ?? null,
        duplicatePartId: dup?.id ?? null,
        reason: l.reason,
      },
    };
  });
  const batchId = crypto.randomUUID();
  await writeNewProductProposals(
    env.DB,
    { id: batchId, admin_id: adminId, origin: input.origen, created_at: now.toISOString() },
    rows.map((r) => r.row),
  );
  return {
    kind: 'ok',
    value: NewProductOutput.parse({
      lote: batchId,
      creadas: rows.map(({ line, brand, dup, row }) => ({
        linea: line.linea,
        propuesta: row.id,
        nombre: row.name,
        compra: formatPesos(row.buyCents),
        compraCents: row.buyCents,
        marca: brand?.name ?? row.brandText,
        marcaExiste: brand !== undefined,
        posibleDuplicado: dup ? { id: dup.id, nombre: dup.name, activa: dup.active } : null,
        reemplazo: replaced.get(row.nameKey) ?? [],
      })),
    }),
  };
}

export type DeactivationResult =
  | { kind: 'ok'; value: DeactivationOutput }
  | { kind: 'lines'; errors: LineError[] }
  | { kind: 'limit'; left: number };

/** `proponer_baja`: deactivations of active parts, all or nothing (decisions 019, 050). */
export async function proposeDeactivations(
  env: Env,
  adminId: string,
  input: DeactivationInput,
  now = new Date(),
): Promise<DeactivationResult> {
  const errors: LineError[] = [];
  const seen = new Set<string>();
  for (const [i, r] of input.refacciones.entries()) {
    if (seen.has(r.id)) errors.push({ linea: i + 1, motivo: 'la refacción ya está en otra línea' });
    seen.add(r.id);
  }
  if (errors.length > 0) return { kind: 'lines', errors };
  const found = new Map((await findPartsByIds(env.DB, [...seen])).map((p) => [p.id, p]));
  for (const [i, r] of input.refacciones.entries()) {
    const part = found.get(r.id);
    if (!part) errors.push({ linea: i + 1, motivo: 'no existe una refacción con ese id' });
    else if (!part.active) errors.push({ linea: i + 1, motivo: 'la refacción ya está inactiva' });
  }
  if (errors.length > 0) return { kind: 'lines', errors };

  const left = await withinLimit(env, adminId, input.refacciones.length, now);
  if (left !== null) return { kind: 'limit', left };

  const replaced = new Map<string, string[]>();
  for (const p of await findPendingDeactivations(env.DB, [...seen])) {
    replaced.set(p.part_id, [...(replaced.get(p.part_id) ?? []), p.id]);
  }
  const rows = input.refacciones.map((r) => ({
    id: crypto.randomUUID(),
    partId: r.id,
    stamp: (found.get(r.id) as ProposalPartRow).updated_at,
    reason: r.motivo,
  }));
  const batchId = crypto.randomUUID();
  await writeDeactivationProposals(
    env.DB,
    { id: batchId, admin_id: adminId, origin: input.origen, created_at: now.toISOString() },
    rows,
  );
  return {
    kind: 'ok',
    value: DeactivationOutput.parse({
      lote: batchId,
      creadas: rows.map((row, i) => {
        const part = found.get(row.partId) as ProposalPartRow;
        return {
          linea: i + 1,
          propuesta: row.id,
          id: row.partId,
          nombre: part.name,
          marca: part.brand_name,
          reemplazo: replaced.get(row.partId) ?? [],
        };
      }),
    }),
  };
}
