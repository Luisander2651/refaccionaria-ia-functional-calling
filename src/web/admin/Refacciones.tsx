import { useEffect, useRef, useState } from 'react';
import type { SessionInfo } from '../../../shared/auth';
import type { BrandWithCount } from '../../../shared/brands';
import { formatPercent, formatPesos } from '../../../shared/money';
import { PART_PAGE_SIZE, type PanelPart, type PartListQuery } from '../../../shared/parts';
import { logout, me } from '../api/auth';
import { fetchBrands } from '../api/brands';
import { fetchParts, type PartSaveResult, setPartActive, updatePart } from '../api/parts';
import { AdminShell } from './AdminHome';
import { MONTHS } from './Bitacora';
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

function Pagination({
  page,
  pages,
  total,
  shown,
  onPage,
}: {
  page: number;
  pages: number;
  total: number;
  shown: number;
  onPage?: (page: number) => void;
}) {
  const from = (page - 1) * PART_PAGE_SIZE + 1;
  return (
    <nav className="parts-pages" aria-label="Páginas">
      <span>
        Mostrando {from}–{from + shown - 1} de {total}
      </span>
      <span>
        Página {page} de {pages}
      </span>
      <button
        type="button"
        className="marcas-button"
        disabled={page <= 1}
        onClick={() => onPage?.(page - 1)}
      >
        Anterior
      </button>
      <button
        type="button"
        className="marcas-button"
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
  return (
    <>
      <div className="parts-head">
        <div>
          <h1>Refacciones</h1>
          {loaded && !loadError ? (
            <p className="bitacora-lead">{countLine(total, filters.status)}</p>
          ) : null}
        </div>
        <a href="/admin/refacciones/nueva" className="marcas-button marcas-primary parts-add">
          Agregar refacción
        </a>
      </div>

      <div className="bitacora-filters">
        <div className="bitacora-field">
          <label htmlFor="parts-q">Buscar</label>
          <input
            id="parts-q"
            type="search"
            maxLength={100}
            value={filters.q}
            onChange={(e) => set({ q: e.target.value })}
          />
        </div>
        <div className="bitacora-field">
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
        <div className="bitacora-field">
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
        <div className="bitacora-field">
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

      {notice ? (
        <p role="alert" className="bitacora-error">
          {notice}
        </p>
      ) : null}
      {loadError ? (
        <p role="alert" className="bitacora-error">
          {MSG_LOAD_ERROR}
        </p>
      ) : null}
      {loaded && !loadError && parts.length === 0 ? (
        <p className="bitacora-empty">
          {filtered
            ? 'No hay refacciones con estos filtros.'
            : 'Todavía no hay refacciones. Agrega la primera.'}
        </p>
      ) : null}

      {parts.length > 0 ? (
        <ul className="parts-list">
          {parts.map((p) => {
            const mode = row?.id === p.id ? row.mode : null;
            const view = mode === 'price' ? priceView(price) : null;
            return (
              <li key={p.id} className="parts-row">
                <div className="parts-main">
                  <span className="parts-name">{p.name}</span>
                  <span className="parts-brand">{p.brandName}</span>
                  {p.active ? null : <span className="parts-tag">Desactivada</span>}
                </div>
                <dl className="parts-prices">
                  <div>
                    <dt>Compra</dt>
                    <dd>{formatPesos(p.buyCents)}</dd>
                  </div>
                  <div>
                    <dt>Margen</dt>
                    <dd>{formatPercent(p.marginBp)}</dd>
                  </div>
                  <div>
                    <dt>Venta</dt>
                    <dd className="parts-sell">{formatPesos(p.sellCents)}</dd>
                  </div>
                </dl>
                <span className="parts-updated">{formatUpdated(p.updatedAt)}</span>
                {mode === 'confirm' ? (
                  <span className="marcas-actions">
                    <span className="marcas-question">{deactivateQuestion(p.name)}</span>
                    <button
                      type="button"
                      className="marcas-button marcas-danger"
                      disabled={busy}
                      onClick={() => onConfirmDeactivate?.(p)}
                    >
                      Sí, desactivar
                    </button>
                    <button type="button" className="marcas-button" onClick={onCancel}>
                      Cancelar
                    </button>
                  </span>
                ) : (
                  <span className="marcas-actions">
                    <button
                      type="button"
                      className="marcas-button"
                      aria-label={`Editar precio de ${p.name}`}
                      onClick={() => onStartPrice?.(p)}
                    >
                      Editar precio
                    </button>
                    <a
                      href={`/admin/refacciones/${p.id}`}
                      className="marcas-button parts-link"
                      aria-label={`Editar ${p.name}`}
                    >
                      Editar
                    </a>
                    {p.active ? (
                      <button
                        type="button"
                        className="marcas-button"
                        aria-label={`Desactivar ${p.name}`}
                        disabled={busy}
                        onClick={() => onAskDeactivate?.(p)}
                      >
                        Desactivar
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="marcas-button"
                        aria-label={`Reactivar ${p.name}`}
                        disabled={busy}
                        onClick={() => onReactivate?.(p)}
                      >
                        Reactivar
                      </button>
                    )}
                  </span>
                )}
                {mode === 'price' ? (
                  <section className="parts-quick" aria-label="Editando precio">
                    <h2>Editando precio</h2>
                    <p className="parts-quick-name">{p.name}</p>
                    <p>Precio actual {formatPesos(p.sellCents)}. El cambio queda en la bitácora.</p>
                    <PriceFields
                      idPrefix={`quick-${p.id}`}
                      state={price}
                      onChange={onPriceChange}
                      buyLabel="Precio de compra"
                      sellLabel="Precio de venta"
                    />
                    <div className="marcas-actions">
                      <button type="button" className="marcas-button" onClick={onCancel}>
                        Cancelar
                      </button>
                      <button
                        type="button"
                        className="marcas-button marcas-primary"
                        disabled={busy || view?.payload == null}
                        onClick={() => onSavePrice?.(p)}
                      >
                        Guardar precio
                      </button>
                    </div>
                  </section>
                ) : null}
                {mode && rowMessage ? (
                  <p role="alert" className="bitacora-error marcas-row-message">
                    {rowMessage}
                  </p>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : null}

      {parts.length > 0 ? (
        <Pagination
          page={page}
          pages={pages}
          total={total}
          shown={parts.length}
          onPage={(n) => onFiltersChange?.({ ...filters, page: n })}
        />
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
