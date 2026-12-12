import { useEffect, useState } from 'react';
import type { SessionInfo } from '../../../shared/auth';
import type { BrandWithCount } from '../../../shared/brands';
import { formatPercent, formatPesos, parsePercent, parsePesos } from '../../../shared/money';
import { marginFromSell, priceFromInput } from '../../../shared/pricing';
import type {
  ApproveBody,
  DeactivationReviewRow,
  NewProductReviewRow,
  ReviewBatch,
  ReviewList,
  ReviewRow,
} from '../../../shared/proposals';
import { logout, me } from '../api/auth';
import { fetchBrands } from '../api/brands';
import {
  approve,
  approveBatch,
  type DecideFailure,
  listProposals,
  reject,
  rejectBatch,
} from '../api/proposals';
import { AdminShell } from './AdminHome';
import './admin.css';
import { capitalizeFirst } from '../format';
import { formatDateTime } from './Bitacora';
import { navigate } from './navigate';
import { PRICE_REASONS } from './PriceFields';

/** "Propuestas por revisar" screen (spec 014; decisions 011, 017, 018, 051; spec 029, 054). */

export const MSG_LOAD_ERROR = 'No se pudieron cargar las propuestas. Intenta de nuevo.';
export const MSG_ACTION_ERROR = 'No se pudo completar la acción. Intenta de nuevo.';
export const MSG_EMPTY = 'No hay propuestas por revisar.';
export const MSG_PRICE_UPDATED = 'Precio actualizado.';
export const MSG_UNCHANGED = 'Sin cambio: el precio ya era ese.';
export const MSG_REJECTED = 'Propuesta rechazada.';
export const MSG_STALE = 'La refacción cambió; revisa la propuesta de nuevo.';
export const MSG_INACTIVE = 'La refacción está inactiva.';
export const MSG_ALREADY = 'Esta propuesta ya fue decidida.';
export const MSG_PRODUCT_CREATED = 'Producto creado.';
export const MSG_DEACTIVATED = 'Refacción desactivada.';
export const MSG_NEEDS_MARGIN = 'Escribe el margen o el precio de venta.';
export const MSG_INVALID_BRAND = 'Elige una marca válida.';
export const MSG_BRAND_NOT_FOUND = 'Esa marca ya no existe; elige otra.';
export const MSG_BAD_MARGIN = 'Escribe un margen válido, por ejemplo 40.';
export const MSG_BAD_NUMBER = 'Escribe un precio válido, por ejemplo 1,670.00.';

export const confirmQuestion = (n: number) => `¿Confirmar los ${n} cambios de este lote?`;
export const rejectQuestion = (n: number) => `¿Rechazar las ${n} propuestas de este lote?`;

/** `needsMargin` is the part of `left` that are new products still without a margin. */
export function batchApprovedMessage(approved: number, left: number, needsMargin = 0): string {
  const others = left - needsMargin;
  return (
    `Lote confirmado: ${approved} cambios aplicados.` +
    (needsMargin > 0 ? ` ${needsMargin} productos nuevos necesitan margen.` : '') +
    (others > 0 ? ` ${others} se quedaron pendientes.` : '')
  );
}
export const batchRejectedMessage = (n: number) => `Lote rechazado: ${n} propuestas.`;

/** Message for a refused decision; invalid_price falls back to a generic line for unknown codes. */
export function failureMessage(f: DecideFailure): string {
  switch (f.kind) {
    case 'stale':
      return MSG_STALE;
    case 'inactive':
      return MSG_INACTIVE;
    case 'already':
      return MSG_ALREADY;
    case 'invalid_price': {
      const known = f.reason ? (PRICE_REASONS as Record<string, string>)[f.reason] : undefined;
      return known ?? 'El precio de venta no es válido.';
    }
    case 'needs_margin':
      return MSG_NEEDS_MARGIN;
    case 'invalid_brand':
      return MSG_INVALID_BRAND;
    case 'brand_not_found':
      return MSG_BRAND_NOT_FOUND;
    default:
      return MSG_ACTION_ERROR;
  }
}

/** Cents as the field shows them: "1,670.00". */
export const sellText = (cents: number) => formatPesos(cents).slice(1);

/** Signed percent of the sell price, "+3.5 %" / "-2 %" (the sign survives |change| < 1 %). */
export function changeText(currentCents: number, proposedCents: number): string {
  if (currentCents <= 0) return '';
  const bp = Math.round(((proposedCents - currentCents) * 10_000) / currentCents);
  if (bp === 0) return '0 %';
  return `${bp > 0 ? '+' : '-'}${formatPercent(Math.abs(bp))}`;
}

export type SellEdit = {
  /** True when the admin typed something other than the proposed price. */
  edited: boolean;
  /** The price to send (only meaningful when `edited`); null when invalid. */
  sellCents: number | null;
  marginBp: number | null;
  error: string | null;
};

/**
 * What the "Precio de venta" field holds for a pending row: the margin that would result and
 * whether the value is usable. `text` undefined means untouched (the proposed price). The server
 * recalculates everything; this is only a preview (decision 051).
 */
export function sellEdit(row: ReviewRow, text: string | undefined): SellEdit {
  const proposed = row.proposed;
  if (!proposed) return { edited: false, sellCents: null, marginBp: null, error: null };
  if (text === undefined || text === sellText(proposed.sellCents)) {
    return {
      edited: false,
      sellCents: proposed.sellCents,
      marginBp: proposed.marginBp,
      error: null,
    };
  }
  const cents = parsePesos(text);
  if (cents === null) {
    return { edited: true, sellCents: null, marginBp: null, error: MSG_BAD_NUMBER };
  }
  const r = priceFromInput({ buyCents: proposed.buyCents, sellCents: cents });
  if (!r.ok)
    return { edited: true, sellCents: null, marginBp: null, error: PRICE_REASONS[r.reason] };
  return { edited: true, sellCents: cents, marginBp: r.price.marginBp, error: null };
}

/** A pending row the admin can still approve. */
export const canApprove = (r: ReviewRow) => r.state === 'pending' && r.partActive && !!r.proposed;

/** The "Marca" option that creates the brand Claude named (spec 029). */
export const NEW_BRAND = '__new';

/** What the admin typed in a new-product row: the field typed last, and the brand picked. */
export type NewEdit = { field?: 'margin' | 'sell'; text?: string; brand?: string };

export type NewDecision = {
  /** What each field shows: the typed one as typed, the other as a preview. */
  marginText: string;
  sellText: string;
  /** Message under the typed field (it is not a usable value); null when fine or empty. */
  error: string | null;
  priceOk: boolean;
  /** The select value: an existing brand id or NEW_BRAND. */
  brand: string;
  brandOk: boolean;
  /** The body to send, only when both the price and the brand are usable. */
  body: ApproveBody | null;
};

const marginField = (bp: number) => formatPercent(bp).replace(/ %$/, '');

/**
 * The state of a new-product row's fields. The server recalculates everything (S-08); the
 * preview only helps the admin. Only the field typed last is sent (decision 054).
 */
export function newProductDecision(row: NewProductReviewRow, edit?: NewEdit): NewDecision {
  const brand = edit?.brand ?? row.brandId ?? NEW_BRAND;
  const brandOk = brand !== NEW_BRAND || row.brandText.trim() !== '';
  const text = edit?.text ?? '';
  let marginText = '';
  let sell = '';
  let error: string | null = null;
  let priceBody: { marginBp: number } | { sellCents: number } | null = null;
  if (edit?.field && text.trim() !== '') {
    if (edit.field === 'margin') {
      marginText = text;
      const bp = parsePercent(text);
      if (bp === null) error = MSG_BAD_MARGIN;
      else {
        const r = priceFromInput({ buyCents: row.buyCents, marginBp: bp });
        if (r.ok) {
          sell = sellText(r.price.sellCents);
          priceBody = { marginBp: bp };
        } else error = PRICE_REASONS[r.reason];
      }
    } else {
      sell = text;
      const cents = parsePesos(text);
      if (cents === null) error = MSG_BAD_NUMBER;
      else {
        const r = priceFromInput({ buyCents: row.buyCents, sellCents: cents });
        if (r.ok) {
          marginText = marginField(marginFromSell(row.buyCents, cents));
          priceBody = { sellCents: cents };
        } else error = PRICE_REASONS[r.reason];
      }
    }
  } else if (edit?.field) {
    // Cleared: show the typed field empty.
    if (edit.field === 'margin') marginText = text;
    else sell = text;
  }
  const idOrName = brand === NEW_BRAND ? { newBrand: row.brandText } : { brandId: brand };
  return {
    marginText,
    sellText: sell,
    error,
    priceOk: priceBody !== null,
    brand,
    brandOk,
    body: priceBody && brandOk ? { ...priceBody, ...idOrName } : null,
  };
}

/** A pending deactivation the admin can still apply. */
export const canDeactivate = (r: DeactivationReviewRow) => r.state === 'pending' && r.partActive;

/** The decisions of the new-product rows that are ready, by proposal id. */
export function readyNewProducts(
  batch: ReviewBatch,
  newEdits: Record<string, NewEdit> | undefined,
): Record<string, ApproveBody> {
  const out: Record<string, ApproveBody> = {};
  for (const r of batch.newProducts) {
    if (r.state !== 'pending') continue;
    const body = newProductDecision(r, newEdits?.[r.id]).body;
    if (body) out[r.id] = body;
  }
  return out;
}

/** Rows "Confirmar lote" would apply: price rows, deactivations of active parts, ready products. */
export function approvableCount(
  batch: ReviewBatch,
  newEdits: Record<string, NewEdit> | undefined,
): number {
  return (
    batch.rows.filter(canApprove).length +
    batch.deactivations.filter(canDeactivate).length +
    Object.keys(readyNewProducts(batch, newEdits)).length
  );
}

/** Every pending row of every kind (what "Rechazar lote" rejects). */
export const pendingCount = (batch: ReviewBatch) =>
  [...batch.rows, ...batch.newProducts, ...batch.deactivations].filter((r) => r.state === 'pending')
    .length;

export type Confirm = { batchId: string; kind: 'approve' | 'reject' } | null;

export type PropuestasViewProps = {
  list: ReviewList | null;
  loadError?: boolean;
  /** Typed sell prices by proposal id (only rows the admin touched). */
  edits?: Record<string, string>;
  /** Brands for the "Marca" select of new products (spec 029). */
  brands?: Pick<BrandWithCount, 'id' | 'name'>[];
  newEdits?: Record<string, NewEdit>;
  confirm?: Confirm;
  notice?: string | null;
  error?: string | null;
  busy?: boolean;
  onEdit?: (id: string, text: string) => void;
  onApproveRow?: (row: ReviewRow) => void;
  onRejectRow?: (row: ReviewRow) => void;
  onNewEdit?: (id: string, patch: NewEdit) => void;
  onApproveNew?: (row: NewProductReviewRow) => void;
  onApproveDeactivation?: (row: DeactivationReviewRow) => void;
  /** Rejects a new-product or deactivation proposal. */
  onRejectOther?: (id: string) => void;
  onAskBatch?: (batch: ReviewBatch, kind: 'approve' | 'reject') => void;
  onConfirmBatch?: (batch: ReviewBatch) => void;
  onCancel?: () => void;
};

const STATE_BADGE: Record<string, { text: string; cls: string }> = {
  approved: { text: 'Confirmada', cls: 'badge badge-success' },
  rejected: { text: 'Rechazada', cls: 'badge badge-danger' },
  superseded: { text: 'Reemplazada', cls: 'badge' },
};

function Arrow({ from, to }: { from: string; to: string | null }) {
  return (
    <span className="prop-num">
      {from} <span aria-hidden="true">→</span>
      <span className="sr-only"> a </span> {to ?? 'Sin precio válido'}
    </span>
  );
}

function Row({ row, p }: { row: ReviewRow; p: PropuestasViewProps }) {
  const { proposed, current } = row;
  const pending = row.state === 'pending';
  const edit = sellEdit(row, p.edits?.[row.id]);
  const inputId = `prop-sell-${row.id}`;
  const errId = `${inputId}-err`;
  const canEdit = canApprove(row);
  const decided = STATE_BADGE[row.state];
  const busy = p.busy ?? false;
  return (
    <li className="panel-row prop-row">
      <div className="panel-row-main">
        <span className="panel-row-title">{row.partName}</span>
        <span className="prop-badges">
          <span className="badge">{row.brandName}</span>
          <span className="badge badge-info">{row.field === 'buy' ? 'Compra' : 'Venta'}</span>
          {pending && row.outdated ? (
            <span className="badge badge-warning">Desactualizada</span>
          ) : null}
          {pending && !row.partActive ? (
            <span className="badge badge-danger">Refacción inactiva</span>
          ) : null}
          {decided ? <span className={decided.cls}>{decided.text}</span> : null}
        </span>
        {/* Written by Claude: always text, never HTML. */}
        <span className="panel-row-sub">{capitalizeFirst(row.reason)}</span>
      </div>
      <dl className="prop-prices">
        <div>
          <dt>Compra</dt>
          <dd>
            <Arrow
              from={formatPesos(current.buyCents)}
              to={proposed ? formatPesos(proposed.buyCents) : null}
            />
          </dd>
        </div>
        <div>
          <dt>Margen</dt>
          <dd>
            <Arrow
              from={formatPercent(current.marginBp)}
              to={proposed ? formatPercent(edit.marginBp ?? proposed.marginBp) : null}
            />
          </dd>
        </div>
        <div>
          <dt>Venta</dt>
          <dd>
            <Arrow
              from={formatPesos(current.sellCents)}
              to={proposed ? formatPesos(edit.sellCents ?? proposed.sellCents) : null}
            />
            {proposed ? (
              <span className="prop-change">
                {' '}
                ({changeText(current.sellCents, edit.sellCents ?? proposed.sellCents)})
              </span>
            ) : null}
          </dd>
        </div>
      </dl>
      {canEdit ? (
        <div className="panel-field prop-field">
          <label htmlFor={inputId}>Precio de venta</label>
          <input
            id={inputId}
            type="text"
            inputMode="decimal"
            autoComplete="off"
            className="prop-num"
            value={
              p.edits?.[row.id] ?? sellText((proposed as NonNullable<typeof proposed>).sellCents)
            }
            aria-invalid={edit.error ? true : undefined}
            aria-describedby={edit.error ? errId : undefined}
            onChange={(e) => p.onEdit?.(row.id, e.target.value)}
          />
          {edit.error ? (
            <p id={errId} role="alert" className="panel-error">
              {edit.error}
            </p>
          ) : null}
        </div>
      ) : null}
      {pending ? (
        <div className="panel-row-actions">
          {canEdit ? (
            <button
              type="button"
              className="btn btn-ok btn-sm"
              aria-label={`Confirmar ${row.partName}`}
              disabled={busy || edit.error !== null}
              onClick={() => p.onApproveRow?.(row)}
            >
              Confirmar
            </button>
          ) : null}
          <button
            type="button"
            className="btn btn-danger btn-sm"
            aria-label={`Rechazar ${row.partName}`}
            disabled={busy}
            onClick={() => p.onRejectRow?.(row)}
          >
            Rechazar
          </button>
        </div>
      ) : null}
    </li>
  );
}

function NewProductRow({ row, p }: { row: NewProductReviewRow; p: PropuestasViewProps }) {
  const pending = row.state === 'pending';
  const edit = p.newEdits?.[row.id];
  const d = newProductDecision(row, edit);
  const decided = STATE_BADGE[row.state];
  const busy = p.busy ?? false;
  const key = `prop-new-${row.id}`;
  const brands = p.brands ?? [];
  // The matched brand must be an option even before the list loads.
  const extra = row.brandId && !brands.some((b) => b.id === row.brandId);
  const dup = row.duplicate;
  return (
    <li className="panel-row prop-row">
      <div className="panel-row-main">
        <span className="panel-row-title">{row.name}</span>
        <span className="prop-badges">
          {pending && !d.priceOk ? (
            <span className="badge badge-warning">Necesita margen</span>
          ) : null}
          {pending && dup ? (
            <a href={`/admin/refacciones/${dup.id}`} className="badge badge-warning">
              Posible duplicado: {dup.name}
              {dup.active ? '' : ' (inactiva)'}
            </a>
          ) : null}
          {decided ? <span className={decided.cls}>{decided.text}</span> : null}
        </span>
        <span className="panel-row-sub">{capitalizeFirst(row.reason)}</span>
      </div>
      <dl className="prop-prices">
        <div>
          <dt>Compra</dt>
          <dd className="prop-num">{formatPesos(row.buyCents)}</dd>
        </div>
      </dl>
      {pending ? (
        <>
          <div className="panel-field prop-field prop-brand">
            <label htmlFor={`${key}-brand`}>Marca</label>
            <select
              id={`${key}-brand`}
              value={d.brand}
              onChange={(e) => p.onNewEdit?.(row.id, { brand: e.target.value })}
            >
              {row.brandId === null ? (
                <option value={NEW_BRAND}>{`Crear marca «${row.brandText}»`}</option>
              ) : null}
              {extra ? <option value={row.brandId ?? ''}>{row.brandName}</option> : null}
              {brands.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </div>
          <div className="panel-field prop-field">
            <label htmlFor={`${key}-margin`}>Margen %</label>
            <input
              id={`${key}-margin`}
              type="text"
              inputMode="decimal"
              autoComplete="off"
              className="prop-num"
              value={d.marginText}
              aria-invalid={d.error && edit?.field === 'margin' ? true : undefined}
              aria-describedby={d.error ? `${key}-err` : undefined}
              onChange={(e) => p.onNewEdit?.(row.id, { field: 'margin', text: e.target.value })}
            />
          </div>
          <div className="panel-field prop-field">
            <label htmlFor={`${key}-sell`}>Precio de venta</label>
            <input
              id={`${key}-sell`}
              type="text"
              inputMode="decimal"
              autoComplete="off"
              className="prop-num"
              value={d.sellText}
              aria-invalid={d.error && edit?.field === 'sell' ? true : undefined}
              aria-describedby={d.error ? `${key}-err` : undefined}
              onChange={(e) => p.onNewEdit?.(row.id, { field: 'sell', text: e.target.value })}
            />
          </div>
          {d.error ? (
            <p id={`${key}-err`} role="alert" className="panel-error prop-new-error">
              {d.error}
            </p>
          ) : null}
          <div className="panel-row-actions">
            <button
              type="button"
              className="btn btn-ok btn-sm"
              aria-label={`Crear producto ${row.name}`}
              disabled={busy || d.body === null}
              onClick={() => p.onApproveNew?.(row)}
            >
              Crear producto
            </button>
            <button
              type="button"
              className="btn btn-danger btn-sm"
              aria-label={`Rechazar ${row.name}`}
              disabled={busy}
              onClick={() => p.onRejectOther?.(row.id)}
            >
              Rechazar
            </button>
          </div>
        </>
      ) : null}
    </li>
  );
}

function DeactivationRow({ row, p }: { row: DeactivationReviewRow; p: PropuestasViewProps }) {
  const pending = row.state === 'pending';
  const decided = STATE_BADGE[row.state];
  const busy = p.busy ?? false;
  return (
    <li className="panel-row prop-row">
      <div className="panel-row-main">
        <span className="panel-row-title">{row.partName}</span>
        <span className="prop-badges">
          <span className="badge">{row.brandName}</span>
          {pending && !row.partActive ? <span className="badge">Ya está inactiva</span> : null}
          {decided ? <span className={decided.cls}>{decided.text}</span> : null}
        </span>
        <span className="panel-row-sub">{capitalizeFirst(row.reason)}</span>
      </div>
      {pending ? (
        <div className="panel-row-actions">
          {canDeactivate(row) ? (
            <button
              type="button"
              className="btn btn-ok btn-sm"
              aria-label={`Desactivar ${row.partName}`}
              disabled={busy}
              onClick={() => p.onApproveDeactivation?.(row)}
            >
              Desactivar
            </button>
          ) : null}
          <button
            type="button"
            className="btn btn-danger btn-sm"
            aria-label={`Rechazar ${row.partName}`}
            disabled={busy}
            onClick={() => p.onRejectOther?.(row.id)}
          >
            Rechazar
          </button>
        </div>
      ) : null}
    </li>
  );
}

/** Fix 003: the heading of each kind of proposal in a batch, with its row count (design). */
function KindHeading({ title, count }: { title: string; count: number }) {
  return (
    <h3 className="prop-kind">
      {title} <span className="badge">{count}</span>
    </h3>
  );
}

function BatchCard({ batch, p }: { batch: ReviewBatch; p: PropuestasViewProps }) {
  const pendingTotal = pendingCount(batch);
  const approvableTotal = approvableCount(batch, p.newEdits);
  const anyInvalid = batch.rows
    .filter(canApprove)
    .some((r) => sellEdit(r, p.edits?.[r.id]).error !== null);
  const asking = p.confirm?.batchId === batch.id ? p.confirm.kind : null;
  const busy = p.busy ?? false;
  const titleId = `prop-batch-${batch.id}`;
  return (
    <section className="panel-list prop-batch" aria-labelledby={titleId}>
      <div className="panel-list-bar prop-batch-head">
        <div className="panel-row-main">
          {/* Origin is what Claude said the proposals come from: text only. */}
          <h2 id={titleId} className="prop-origin">
            {capitalizeFirst(batch.origin)}
          </h2>
          <span className="panel-row-sub">
            Claude · {batch.adminEmail} · {formatDateTime(batch.createdAt)}
          </span>
        </div>
        {pendingTotal > 0 && asking === null ? (
          <div className="panel-row-actions">
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={busy || anyInvalid || approvableTotal === 0}
              onClick={() => p.onAskBatch?.(batch, 'approve')}
            >
              Confirmar lote
            </button>
            <button
              type="button"
              className="btn btn-danger btn-sm"
              disabled={busy}
              onClick={() => p.onAskBatch?.(batch, 'reject')}
            >
              Rechazar lote
            </button>
          </div>
        ) : null}
        {asking ? (
          <div className="panel-row-actions">
            <span className="panel-note">
              {asking === 'approve'
                ? confirmQuestion(approvableTotal)
                : rejectQuestion(pendingTotal)}
            </span>
            <button
              type="button"
              className={asking === 'approve' ? 'btn btn-primary btn-sm' : 'btn btn-danger btn-sm'}
              disabled={busy}
              onClick={() => p.onConfirmBatch?.(batch)}
            >
              {asking === 'approve' ? 'Sí, confirmar' : 'Sí, rechazar'}
            </button>
            <button type="button" className="btn btn-secondary btn-sm" onClick={p.onCancel}>
              Cancelar
            </button>
          </div>
        ) : null}
      </div>
      {batch.rows.length > 0 ? (
        <>
          <KindHeading title="Cambios de precio" count={batch.rows.length} />
          <ul className="panel-rows">
            {batch.rows.map((r) => (
              <Row key={r.id} row={r} p={p} />
            ))}
          </ul>
        </>
      ) : null}
      {batch.newProducts.length > 0 ? (
        <>
          <KindHeading title="Productos nuevos" count={batch.newProducts.length} />
          <ul className="panel-rows">
            {batch.newProducts.map((r) => (
              <NewProductRow key={r.id} row={r} p={p} />
            ))}
          </ul>
        </>
      ) : null}
      {batch.deactivations.length > 0 ? (
        <>
          <KindHeading title="Bajas" count={batch.deactivations.length} />
          <ul className="panel-rows">
            {batch.deactivations.map((r) => (
              <DeactivationRow key={r.id} row={r} p={p} />
            ))}
          </ul>
        </>
      ) : null}
    </section>
  );
}

/** The content of the screen, without data fetching (tested with renderToStaticMarkup). */
export function PropuestasView(props: PropuestasViewProps) {
  const { list, loadError = false, notice = null, error = null } = props;
  return (
    <>
      <div className="panel-head">
        <div className="panel-head-text">
          <h1>Propuestas por revisar</h1>
          <p className="panel-lead">
            Solo al confirmar cambia el precio, se crea el producto o se desactiva la pieza.
          </p>
        </div>
      </div>
      {loadError ? (
        <div role="alert" className="panel-alert panel-alert-error">
          <p>{MSG_LOAD_ERROR}</p>
        </div>
      ) : null}
      {error ? (
        <div role="alert" className="panel-alert panel-alert-error">
          <p>{error}</p>
        </div>
      ) : null}
      {notice ? (
        <p role="status" className="panel-note">
          {notice}
        </p>
      ) : null}
      {list === null && !loadError ? (
        <p role="status" className="panel-note">
          Cargando…
        </p>
      ) : null}
      {list && list.batches.length === 0 ? <p className="panel-empty">{MSG_EMPTY}</p> : null}
      {list?.batches.map((b) => (
        <BatchCard key={b.id} batch={b} p={props} />
      ))}
    </>
  );
}

export function Propuestas() {
  const [session, setSession] = useState<SessionInfo | null>(null);
  const [list, setList] = useState<ReviewList | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [brands, setBrands] = useState<Pick<BrandWithCount, 'id' | 'name'>[]>([]);
  const [newEdits, setNewEdits] = useState<Record<string, NewEdit>>({});
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [confirm, setConfirm] = useState<Confirm>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    me().then((s) => {
      if (!alive) return;
      if (s) setSession(s);
      else navigate('/admin/login');
    });
    return () => {
      alive = false;
    };
  }, []);

  async function load() {
    const r = await listProposals();
    if (r.kind === 'unauthorized') return navigate('/admin/login');
    setLoadError(r.kind === 'error');
    if (r.kind === 'ok') setList(r.list);
  }

  // biome-ignore lint/correctness/useExhaustiveDependencies: load once the session is known
  useEffect(() => {
    if (session) load();
  }, [session]);

  // Brands load once for the "Marca" select; without them the matched brand still shows.
  useEffect(() => {
    if (!session) return;
    fetchBrands().then((r) => {
      if (r.kind === 'ok') setBrands(r.brands);
    });
  }, [session]);

  /** Runs a decision, then reloads from the server and shows the outcome. */
  async function run<T extends { kind: string }>(
    call: () => Promise<T | DecideFailure>,
    ok: (r: T) => string,
    clear: string[],
  ) {
    if (busy) return;
    setBusy(true);
    setNotice(null);
    setError(null);
    const r = await call();
    if (r.kind === 'unauthorized') return navigate('/admin/login');
    if (r.kind === 'ok') {
      setNotice(ok(r as T));
    } else {
      setError(failureMessage(r as DecideFailure));
    }
    setConfirm(null);
    if (r.kind === 'ok') {
      const keep = <V,>(e: Record<string, V>) =>
        Object.fromEntries(Object.entries(e).filter(([k]) => !clear.includes(k)));
      setEdits(keep);
      setNewEdits(keep);
    }
    await load();
    setBusy(false);
  }

  const editedCents = (row: ReviewRow) => {
    const e = sellEdit(row, edits[row.id]);
    return e.edited && e.sellCents !== null ? e.sellCents : undefined;
  };

  async function onLogout() {
    await logout();
    navigate('/admin/login');
  }

  if (!session) return <p className="admin-loading">Cargando…</p>;
  const pending = list?.pending;
  return (
    <AdminShell email={session.email} onLogout={onLogout} current="propuestas" pending={pending}>
      <PropuestasView
        list={list}
        loadError={loadError}
        edits={edits}
        brands={brands}
        newEdits={newEdits}
        confirm={confirm}
        notice={notice}
        error={error}
        busy={busy}
        onEdit={(id, text) => setEdits((e) => ({ ...e, [id]: text }))}
        onApproveRow={(row) =>
          run(
            () => approve(row.id, editedCents(row)),
            (r) => (r.changed ? MSG_PRICE_UPDATED : MSG_UNCHANGED),
            [row.id],
          )
        }
        onNewEdit={(id, patch) =>
          setNewEdits((e) => {
            const prev = e[id] ?? {};
            // Typing in the other field starts over; picking a brand keeps what was typed.
            return { ...e, [id]: { ...prev, ...patch } };
          })
        }
        onApproveNew={(row) => {
          const body = newProductDecision(row, newEdits[row.id]).body;
          if (!body) return;
          return run(
            () => approve(row.id, body),
            () => MSG_PRODUCT_CREATED,
            [row.id],
          );
        }}
        onApproveDeactivation={(row) =>
          run(
            () => approve(row.id),
            () => MSG_DEACTIVATED,
            [row.id],
          )
        }
        onRejectOther={(id) =>
          run(
            () => reject(id),
            () => MSG_REJECTED,
            [id],
          )
        }
        onRejectRow={(row) =>
          run(
            () => reject(row.id),
            () => MSG_REJECTED,
            [row.id],
          )
        }
        onAskBatch={(batch, kind) => {
          setConfirm({ batchId: batch.id, kind });
          setError(null);
          setNotice(null);
        }}
        onConfirmBatch={(batch) => {
          const kind = confirm?.kind;
          const ids = [...batch.rows, ...batch.newProducts, ...batch.deactivations].map(
            (r) => r.id,
          );
          if (kind === 'reject') {
            return run(
              () => rejectBatch(batch.id),
              (r) => batchRejectedMessage(r.rejected),
              ids,
            );
          }
          const sell: Record<string, number> = {};
          for (const r of batch.rows) {
            const cents = canApprove(r) ? editedCents(r) : undefined;
            if (cents !== undefined) sell[r.id] = cents;
          }
          return run(
            () => approveBatch(batch.id, sell, readyNewProducts(batch, newEdits)),
            (r) => batchApprovedMessage(r.approved, r.left, r.needsMargin),
            ids,
          );
        }}
        onCancel={() => setConfirm(null)}
      />
    </AdminShell>
  );
}
