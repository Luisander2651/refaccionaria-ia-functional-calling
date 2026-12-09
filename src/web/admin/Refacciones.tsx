import { useEffect, useRef, useState } from 'react';
import type { SessionInfo } from '../../../shared/auth';
import type { BrandWithCount } from '../../../shared/brands';
import { formatPercent, formatPesos } from '../../../shared/money';
import { PART_PAGE_SIZE, type PanelPart, type PartListQuery } from '../../../shared/parts';
import { logout, me } from '../api/auth';
import { fetchBrands } from '../api/brands';
import { fetchParts, type PartSaveResult, setPartActive, updatePart } from '../api/parts';
import './parts.css';
import { AdminShell } from './AdminHome';
import { MONTHS } from './Bitacora';
import { IconCheck, IconEyeOff, IconPencil, IconPlus, IconTag, IconUndo } from './Icons';
import { navigate } from './navigate';
import {
  EMPTY_PRICE,
  MSG_SAVE_ERROR,
  MSG_STALE,
  PRICE_REASONS,
  PriceFields,
  type PriceState,
  priceStateOf,
  priceView,
} from './PriceFields';

/** "Refacciones" list screen (spec 008; design "Refacciones"; decisions 004, 012, 019, 032). */

export type Status = 'active' | 'inactive' | 'all';
export type Sort = 'recent' | 'name';

export type Filters = { q: string; brandId: string; status: Status; sort: Sort; page: number };
export const DEFAULT_FILTERS: Filters = {
  q: '',
  brandId: '',
  status: 'active',
  sort: 'recent',
  page: 1,
};

export const MSG_LOAD_ERROR = 'No se pudieron cargar las refacciones. Intenta de nuevo.';

export function queryFor(f: Filters): PartListQuery {
  const q = f.q.trim();
  return {
    ...(q ? { q } : {}),
    ...(f.brandId ? { brandId: f.brandId } : {}),
    status: f.status,
    sort: f.sort,
    ...(f.page > 1 ? { page: f.page } : {}),
  };
}

/** "N refacciones activas en el catálogo." (or "N refacciones." when the filter is not Activas). */
export function countLine(total: number, status: Status): string {
  const noun = total === 1 ? 'refacción' : 'refacciones';
  if (status !== 'active') return `${total} ${noun}.`;
  return `${total} ${total === 1 ? 'refacción activa' : 'refacciones activas'} en el catálogo.`;
}

/** ISO instant -> "Act. 21 nov" in the browser's local time. */
export function formatUpdated(iso: string): string {
  const d = new Date(iso);
  return `Act. ${d.getDate()} ${MONTHS[d.getMonth()]}`;
}

export const deactivateQuestion = (name: string) =>
  `¿Desactivar «${name}»? Sale del catálogo público; puedes reactivarla después.`;

/** Spanish message for a failed save, or null when it went through. */
export function saveMessage(r: PartSaveResult): string | null {
  switch (r.kind) {
    case 'ok':
    case 'unauthorized':
      return null;
    case 'invalid_price':
      return PRICE_REASONS[r.reason];
    case 'stale':
      return MSG_STALE;
    default:
      return MSG_SAVE_ERROR;
  }
}

/** What a row is doing: editing its price or asking to confirm a deactivation. */
export type RowMode = { id: string; mode: 'price' | 'confirm' | 'reactivate' } | null;

export type RefaccionesViewProps = {
  parts: PanelPart[];
  total: number;
  page: number;
  pages: number;
  loaded: boolean;
  loadError?: boolean;
  brands: BrandWithCount[];
  filters: Filters;
  onFiltersChange?: (next: Filters) => void;
  row?: RowMode;
  price?: PriceState;
  onPriceChange?: (next: PriceState) => void;
  onStartPrice?: (p: PanelPart) => void;
  onSavePrice?: (p: PanelPart) => void;
  onAskDeactivate?: (p: PanelPart) => void;
  onConfirmDeactivate?: (p: PanelPart) => void;
  onReactivate?: (p: PanelPart) => void;
  onCancel?: () => void;
  rowMessage?: string | null;
  notice?: string | null;
  busy?: boolean;
};

/** "Anterior" and "Siguiente" at the foot of the list card. */
function Pager({
  page,
  pages,
  onPage,
}: {
  page: number;
  pages: number;
  onPage?: (page: number) => void;
}) {
  return (
    <nav className="panel-list-foot" aria-label="Páginas">
      <button
        type="button"
        className="btn btn-secondary"
        disabled={page <= 1}
        onClick={() => onPage?.(page - 1)}
      >
        Anterior
      </button>
      <button
        type="button"
        className="btn btn-secondary"
        disabled={page >= pages}
        onClick={() => onPage?.(page + 1)}
      >
        Siguiente
      </button>
    </nav>
  );
}

/** The content of the screen, without data fetching (tested with renderToStaticMarkup). */
export function RefaccionesView({
  parts,
  total,
  page,
  pages,
  loaded,
  loadError = false,
  brands,
  filters,
  onFiltersChange,
  row = null,
  price = EMPTY_PRICE,
  onPriceChange,
  onStartPrice,
  onSavePrice,
  onAskDeactivate,
  onConfirmDeactivate,
  onReactivate,
  onCancel,
  rowMessage = null,
  notice = null,
  busy = false,
}: RefaccionesViewProps) {
  const set = (patch: Partial<Filters>) => onFiltersChange?.({ ...filters, page: 1, ...patch });
  const filtered = filters.q.trim() !== '' || filters.brandId !== '' || filters.status !== 'active';
  const from = (page - 1) * PART_PAGE_SIZE + 1;
  return (
    <>
      <div className="panel-head">
        <div className="panel-head-text">
          <h1>Refacciones</h1>
          {loaded && !loadError ? (
            <p className="panel-lead">{countLine(total, filters.status)}</p>
          ) : null}
        </div>
        <div className="panel-head-actions">
          <a href="/admin/refacciones/nueva" className="btn btn-primary">
            <IconPlus size={18} />
            Agregar refacción
          </a>
        </div>
      </div>

      <section className="panel-card" aria-label="Filtros">
        <div className="panel-fields">
          <div className="panel-field panel-field-wide">
            <label htmlFor="parts-q">Buscar</label>
            <input
              id="parts-q"
              type="search"
              maxLength={100}
              placeholder="Nombre de la refacción"
              value={filters.q}
              onChange={(e) => set({ q: e.target.value })}
            />
          </div>
          <div className="panel-field">
            <label htmlFor="parts-brand">Marca</label>
            <select
              id="parts-brand"
              value={filters.brandId}
              onChange={(e) => set({ brandId: e.target.value })}
            >
              <option value="">Todas</option>
              {brands.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </div>
          <div className="panel-field">
            <label htmlFor="parts-status">Estado</label>
            <select
              id="parts-status"
              value={filters.status}
              onChange={(e) => set({ status: e.target.value as Status })}
            >
              <option value="active">Activas</option>
              <option value="inactive">Desactivadas</option>
              <option value="all">Todas</option>
            </select>
          </div>
          <div className="panel-field panel-field-sort">
            <label htmlFor="parts-sort">Ordenar</label>
            <select
              id="parts-sort"
              value={filters.sort}
              onChange={(e) => set({ sort: e.target.value as Sort })}
            >
              <option value="recent">Actualizado recientemente</option>
              <option value="name">Nombre A–Z</option>
            </select>
          </div>
        </div>
      </section>

      {notice ? (
        <p role="alert" className="panel-error">
          {notice}
        </p>
      ) : null}
      {loadError ? (
        <p role="alert" className="panel-error">
          {MSG_LOAD_ERROR}
        </p>
      ) : null}
      {loaded && !loadError && parts.length === 0 ? (
        <p className="panel-list panel-empty">
          {filtered
            ? 'No hay refacciones con estos filtros.'
            : 'Todavía no hay refacciones. Agrega la primera.'}
        </p>
      ) : null}

      {parts.length > 0 ? (
        <section className="panel-list" aria-label="Lista de refacciones">
          <div className="panel-list-bar">
            <span>
              Mostrando {from}–{from + parts.length - 1} de {total}
            </span>
            <span>
              Página {page} de {pages}
            </span>
          </div>
          <ul className="panel-rows">
            {parts.map((p) => {
              const mode = row?.id === p.id ? row.mode : null;
              if (mode === 'price') {
                const view = priceView(price);
                return (
                  <li key={p.id} className="panel-row parts-editing">
                    <section className="parts-quick" aria-label="Editando precio">
                      <div className="parts-quick-head">
                        <h2 className="parts-quick-label">Editando precio</h2>
                        <span className="panel-row-title">{p.name}</span>
                        <span className="panel-row-sub">
                          Precio actual {formatPesos(p.sellCents)}. El cambio queda en la bitácora.
                        </span>
                      </div>
                      <PriceFields
                        idPrefix={`quick-${p.id}`}
                        state={price}
                        onChange={onPriceChange}
                        buyLabel="Precio de compra"
                        sellLabel="Precio de venta"
                      />
                      <div className="panel-row-actions">
                        <button type="button" className="btn btn-secondary" onClick={onCancel}>
                          Cancelar
                        </button>
                        <button
                          type="button"
                          className="btn btn-primary"
                          disabled={busy || view.payload == null}
                          onClick={() => onSavePrice?.(p)}
                        >
                          <IconCheck size={18} />
                          Guardar precio
                        </button>
                      </div>
                    </section>
                    {rowMessage ? (
                      <p role="alert" className="panel-error panel-row-message">
                        {rowMessage}
                      </p>
                    ) : null}
                  </li>
                );
              }
              return (
                <li key={p.id} className="panel-row">
                  <div className="panel-row-main parts-main">
                    <a href={`/admin/refacciones/${p.id}`} className="parts-name">
                      {p.name}
                    </a>
                    <span className="panel-row-sub">
                      Compra {formatPesos(p.buyCents)} · Margen {formatPercent(p.marginBp)}
                    </span>
                  </div>
                  <div className="parts-badges">
                    <span className="badge badge-warning">{p.brandName}</span>
                    {p.active ? null : <span className="badge badge-danger">Desactivada</span>}
                  </div>
                  <div className="parts-price">
                    <span className="parts-sell">{formatPesos(p.sellCents)}</span>
                    <span className="parts-updated">{formatUpdated(p.updatedAt)}</span>
                  </div>
                  {mode === 'confirm' ? (
                    <div className="panel-row-actions parts-confirm">
                      <span className="panel-note">{deactivateQuestion(p.name)}</span>
                      <button type="button" className="btn btn-secondary" onClick={onCancel}>
                        Cancelar
                      </button>
                      <button
                        type="button"
                        className="btn btn-danger"
                        disabled={busy}
                        onClick={() => onConfirmDeactivate?.(p)}
                      >
                        Sí, desactivar
                      </button>
                    </div>
                  ) : (
                    <div className="panel-row-actions">
                      <button
                        type="button"
                        className="icon-btn"
                        aria-label={`Editar precio de ${p.name}`}
                        title="Editar precio"
                        onClick={() => onStartPrice?.(p)}
                      >
                        <IconTag />
                      </button>
                      <a
                        href={`/admin/refacciones/${p.id}`}
                        className="icon-btn"
                        aria-label={`Editar ${p.name}`}
                        title="Editar"
                      >
                        <IconPencil />
                      </a>
                      {p.active ? (
                        <button
                          type="button"
                          className="icon-btn icon-btn-danger"
                          aria-label={`Desactivar ${p.name}`}
                          title="Desactivar"
                          disabled={busy}
                          onClick={() => onAskDeactivate?.(p)}
                        >
                          <IconEyeOff />
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="icon-btn"
                          aria-label={`Reactivar ${p.name}`}
                          title="Reactivar"
                          disabled={busy}
                          onClick={() => onReactivate?.(p)}
                        >
                          <IconUndo />
                        </button>
                      )}
                    </div>
                  )}
                  {mode && rowMessage ? (
                    <p role="alert" className="panel-error panel-row-message">
                      {rowMessage}
                    </p>
                  ) : null}
                </li>
              );
            })}
          </ul>
          {pages > 1 ? (
            <Pager
              page={page}
              pages={pages}
              onPage={(n) => onFiltersChange?.({ ...filters, page: n })}
            />
          ) : null}
        </section>
      ) : null}
    </>
  );
}

export function Refacciones() {
  const [session, setSession] = useState<SessionInfo | null>(null);
  const [filters, setFilters] = useState<Filters>(DEFAULT_FILTERS);
  const [applied, setApplied] = useState<Filters>(DEFAULT_FILTERS);
  const [brands, setBrands] = useState<BrandWithCount[]>([]);
  const [parts, setParts] = useState<PanelPart[]>([]);
  const [total, setTotal] = useState(0);
  const [pages, setPages] = useState(1);
  const [page, setPage] = useState(1);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [row, setRow] = useState<RowMode>(null);
  const [price, setPrice] = useState<PriceState>(EMPTY_PRICE);
  const [rowMessage, setRowMessage] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const request = useRef(0);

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

  // The search text waits a moment so each keystroke is not a request.
  useEffect(() => {
    const t = setTimeout(() => setApplied(filters), 300);
    return () => clearTimeout(t);
  }, [filters]);

  async function load(f: Filters = applied) {
    const id = ++request.current;
    const r = await fetchParts(queryFor(f));
    if (id !== request.current) return; // a newer request replaced this one
    if (r.kind === 'unauthorized') return navigate('/admin/login');
    setLoaded(true);
    setLoadError(r.kind === 'error');
    if (r.kind === 'ok') {
      setParts(r.list.parts);
      setTotal(r.list.total);
      setPages(r.list.pages);
      setPage(r.list.page);
    }
  }

  // biome-ignore lint/correctness/useExhaustiveDependencies: reload only when the session or the applied filters change
  useEffect(() => {
    if (!session) return;
    load();
  }, [session, applied]);

  useEffect(() => {
    if (!session) return;
    fetchBrands().then((r) => {
      if (r.kind === 'ok') setBrands(r.brands);
    });
  }, [session]);

  function cancel() {
    setRow(null);
    setRowMessage(null);
  }

  /** Common outcome of a row action: true when it went through. */
  async function finish(r: PartSaveResult): Promise<boolean> {
    if (r.kind === 'unauthorized') {
      navigate('/admin/login');
      return false;
    }
    if (r.kind === 'ok') {
      cancel();
      setNotice(null);
      await load();
      return true;
    }
    if (r.kind === 'stale') {
      cancel();
      setNotice(MSG_STALE);
      await load();
      return false;
    }
    if (r.kind === 'already') {
      cancel();
      await load();
      return false;
    }
    setRowMessage(saveMessage(r));
    return false;
  }

  async function onSavePrice(p: PanelPart) {
    const payload = priceView(price).payload;
    if (busy || !payload) return;
    setBusy(true);
    const r = await updatePart(p.id, { expectedUpdatedAt: p.updatedAt, price: payload });
    setBusy(false);
    await finish(r);
  }

  async function setActive(p: PanelPart, active: boolean) {
    if (busy) return;
    setBusy(true);
    const r = await setPartActive(p.id, active, p.updatedAt);
    setBusy(false);
    await finish(r);
  }

  async function onLogout() {
    await logout();
    navigate('/admin/login');
  }

  if (!session) return <p className="admin-loading">Cargando…</p>;
  return (
    <AdminShell email={session.email} onLogout={onLogout} current="refacciones">
      <RefaccionesView
        parts={parts}
        total={total}
        page={page}
        pages={pages}
        loaded={loaded}
        loadError={loadError}
        brands={brands}
        filters={filters}
        onFiltersChange={(next) => {
          setFilters(next);
          cancel();
        }}
        row={row}
        price={price}
        onPriceChange={setPrice}
        onStartPrice={(p) => {
          setRow({ id: p.id, mode: 'price' });
          setPrice(priceStateOf(p));
          setRowMessage(null);
          setNotice(null);
        }}
        onSavePrice={onSavePrice}
        onAskDeactivate={(p) => {
          setRow({ id: p.id, mode: 'confirm' });
          setRowMessage(null);
          setNotice(null);
        }}
        onConfirmDeactivate={(p) => setActive(p, false)}
        onReactivate={(p) => {
          setRow({ id: p.id, mode: 'reactivate' });
          setRowMessage(null);
          setActive(p, true);
        }}
        onCancel={cancel}
        rowMessage={rowMessage}
        notice={notice}
        busy={busy}
      />
    </AdminShell>
  );
}
