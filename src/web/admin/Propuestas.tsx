import { useEffect, useState } from 'react';
import type { SessionInfo } from '../../../shared/auth';
import { formatPercent, formatPesos, parsePesos } from '../../../shared/money';
import { priceFromInput } from '../../../shared/pricing';
import type { ReviewBatch, ReviewList, ReviewRow } from '../../../shared/proposals';
import { logout, me } from '../api/auth';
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

/** "Propuestas por revisar" screen (spec 014; decisions 011, 017, 018, 051). */

export const MSG_LOAD_ERROR = 'No se pudieron cargar las propuestas. Intenta de nuevo.';
export const MSG_ACTION_ERROR = 'No se pudo completar la acción. Intenta de nuevo.';
export const MSG_EMPTY = 'No hay propuestas por revisar.';
export const MSG_PRICE_UPDATED = 'Precio actualizado.';
export const MSG_UNCHANGED = 'Sin cambio: el precio ya era ese.';
export const MSG_REJECTED = 'Propuesta rechazada.';
export const MSG_STALE = 'La refacción cambió; revisa la propuesta de nuevo.';
export const MSG_INACTIVE = 'La refacción está inactiva.';
export const MSG_ALREADY = 'Esta propuesta ya fue decidida.';
export const MSG_BAD_NUMBER = 'Escribe un precio válido, por ejemplo 1,670.00.';

export const confirmQuestion = (n: number) => `¿Confirmar los ${n} precios de este lote?`;
export const rejectQuestion = (n: number) => `¿Rechazar las ${n} propuestas de este lote?`;

export const batchApprovedMessage = (approved: number, left: number) =>
  `Lote confirmado: ${approved} precios actualizados.${left > 0 ? ` ${left} se quedaron pendientes.` : ''}`;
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

export type Confirm = { batchId: string; kind: 'approve' | 'reject' } | null;

export type PropuestasViewProps = {
  list: ReviewList | null;
  loadError?: boolean;
  /** Typed sell prices by proposal id (only rows the admin touched). */
  edits?: Record<string, string>;
  confirm?: Confirm;
  notice?: string | null;
  error?: string | null;
  busy?: boolean;
  onEdit?: (id: string, text: string) => void;
  onApproveRow?: (row: ReviewRow) => void;
  onRejectRow?: (row: ReviewRow) => void;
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

function BatchCard({ batch, p }: { batch: ReviewBatch; p: PropuestasViewProps }) {
  const pendingRows = batch.rows.filter((r) => r.state === 'pending');
  const approvable = batch.rows.filter(canApprove);
  const anyInvalid = approvable.some((r) => sellEdit(r, p.edits?.[r.id]).error !== null);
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
        {pendingRows.length > 0 && asking === null ? (
          <div className="panel-row-actions">
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={busy || anyInvalid || approvable.length === 0}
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
                ? confirmQuestion(approvable.length)
                : rejectQuestion(pendingRows.length)}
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
      <ul className="panel-rows">
        {batch.rows.map((r) => (
          <Row key={r.id} row={r} p={p} />
        ))}
      </ul>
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
          <p className="panel-lead">Solo al confirmar cambia el precio.</p>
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
      setEdits((e) => Object.fromEntries(Object.entries(e).filter(([k]) => !clear.includes(k))));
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
          const ids = batch.rows.map((r) => r.id);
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
            () => approveBatch(batch.id, sell),
            (r) => batchApprovedMessage(r.approved, r.left),
            ids,
          );
        }}
        onCancel={() => setConfirm(null)}
      />
    </AdminShell>
  );
}
