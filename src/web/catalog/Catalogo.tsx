import { type FormEvent, useEffect, useState, useSyncExternalStore } from 'react';
import { formatPesos } from '../../../shared/money';
import '../admin/admin.css';
import { Logo } from '../admin/Icons';
import './public.css';
import { type Catalog, type CatalogState, createCatalog } from './catalogState';

/** "Consulta de precios" (spec 009): the public price list. Names are text, never HTML (S-05). */

export const MSG_ERROR_TITLE = 'No se pudo cargar el catálogo.';
export const MSG_ERROR_BODY = 'Revisa tu conexión y vuelve a intentarlo.';
export const MSG_RATE_TITLE = 'Demasiadas búsquedas seguidas.';
export const MSG_RATE_BODY = 'Espera un minuto y vuelve a intentarlo.';

/** The product page of a part (spec 010). */
export const partHref = (id: string) => `/pieza/${encodeURIComponent(id)}`;

export const countLabel = (n: number) => (n === 1 ? '1 pieza' : `${n} piezas`);
export const headingFor = (q: string) => (q ? `Resultados para “${q}”` : 'Todas las piezas');

/** The "no results" texts: [bold line, hint or null]. */
export function emptyTexts(q: string, brandId: string | null): [string, string | null] {
  if (q) return [`No hay piezas con “${q}”.`, 'Prueba con otro nombre o quita el filtro de marca.'];
  if (brandId) return ['No hay piezas de esta marca.', null];
  return ['Todavía no hay piezas publicadas.', null];
}

const iconProps = {
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  viewBox: '0 0 24 24',
} as const;

function IconSearch() {
  return (
    <svg aria-hidden="true" {...iconProps} className="pub-search-icon" width="22" height="22">
      <circle cx="11" cy="11" r="7" />
      <path d="M20 20l-4-4" />
    </svg>
  );
}

function IconLock() {
  return (
    <svg aria-hidden="true" {...iconProps} className="panel-icon" width="18" height="18">
      <rect x="5" y="11" width="14" height="10" rx="2" />
      <path d="M8 11V8a4 4 0 018 0v3" />
    </svg>
  );
}

function IconWarn() {
  return (
    <svg aria-hidden="true" {...iconProps} className="panel-icon" width="20" height="20">
      <path d="M12 3l10 18H2z" />
      <path d="M12 10v5M12 18h.01" />
    </svg>
  );
}

export type CatalogoViewProps = {
  state: CatalogState;
  onText: (text: string) => void;
  onSubmit: () => void;
  onClear: () => void;
  onBrand: (brandId: string | null) => void;
  onMore: () => void;
  onRetry: () => void;
};

const noop = () => {};

/** Pure view of the state; `Catalogo` wires it to the live state. */
export function CatalogoView({
  state,
  onText = noop,
  onSubmit = noop,
  onClear = noop,
  onBrand = noop,
  onMore = noop,
  onRetry = noop,
}: Partial<CatalogoViewProps> & { state: CatalogState }) {
  const loading = state.status === 'loading';
  const failed = state.status === 'error' || state.status === 'rate_limited';
  const [emptyTitle, emptyHint] = emptyTexts(state.q, state.brandId);
  const empty = state.loaded && !failed && !loading && state.parts.length === 0;

  function submit(e: FormEvent) {
    e.preventDefault();
    onSubmit();
  }

  return (
    <div className="pub-page">
      <header className="pub-top">
        <div className="pub-wrap pub-top-inner">
          <div className="pub-bar">
            <Logo size={36} onLight />
            <span className="pub-brand-name">Gutiérrez</span>
            <span className="pub-brand-sub">Precios</span>
            <a className="btn btn-txt btn-sm pub-panel" href="/admin">
              <IconLock />
              Panel
            </a>
          </div>
          {/* biome-ignore lint/a11y/useSemanticElements: the search landmark on the form */}
          <form role="search" className="pub-search" onSubmit={submit}>
            <label htmlFor="pub-q" className="sr-only">
              Buscar pieza por nombre
            </label>
            <div className="pub-search-field">
              <IconSearch />
              <input
                id="pub-q"
                className="pub-input"
                type="search"
                autoComplete="off"
                maxLength={100}
                placeholder="Buscar pieza por nombre"
                value={state.text}
                onChange={(e) => onText(e.target.value)}
              />
            </div>
            {state.text !== '' && (
              <button type="button" className="btn btn-secondary pub-clear" onClick={onClear}>
                Borrar
              </button>
            )}
          </form>
          {/* biome-ignore lint/a11y/useSemanticElements: spec 009 asks for role=group, no legend */}
          <div role="group" aria-label="Marca" className="pub-chips">
            <button
              type="button"
              className="pub-chip"
              aria-pressed={state.brandId === null}
              onClick={() => onBrand(null)}
            >
              Todas
            </button>
            {state.brands.map((b) => (
              <button
                key={b.id}
                type="button"
                className="pub-chip"
                aria-pressed={state.brandId === b.id}
                onClick={() => onBrand(b.id)}
              >
                {b.name}
              </button>
            ))}
          </div>
        </div>
      </header>

      <main className="pub-wrap pub-main">
        <section aria-label="Resultados" className="pub-results">
          <div className="pub-head">
            <h1 className="pub-h1">{headingFor(state.q)}</h1>
            <span className="pub-count" aria-live="polite">
              {loading ? 'Buscando…' : state.loaded && !failed ? countLabel(state.total) : ''}
            </span>
          </div>

          {state.status === 'error' && (
            <div role="alert" className="panel-alert panel-alert-error">
              <IconWarn />
              <div className="pub-alert-body">
                <span>
                  <strong>{MSG_ERROR_TITLE}</strong> {MSG_ERROR_BODY}
                </span>
                <button type="button" className="btn btn-secondary btn-sm" onClick={onRetry}>
                  Reintentar
                </button>
              </div>
            </div>
          )}
          {state.status === 'rate_limited' && (
            <div role="alert" className="panel-alert panel-alert-warning">
              <IconWarn />
              <span>
                <strong>{MSG_RATE_TITLE}</strong> {MSG_RATE_BODY}
              </span>
            </div>
          )}

          {empty && (
            <div role="status" className="pub-box pub-empty">
              <strong>{emptyTitle}</strong>
              {emptyHint && <span className="pub-muted">{emptyHint}</span>}
            </div>
          )}

          {state.parts.length > 0 && (
            <ul className="pub-box pub-list">
              {state.parts.map((p) => (
                <li key={p.id} className="pub-row">
                  <a className="pub-row-link" href={partHref(p.id)}>
                    <span className="pub-row-main">
                      <span className="pub-row-name">{p.name}</span>
                      <span className="pub-row-brand pub-muted">{p.brandName}</span>
                    </span>
                    <span className="pub-price">{formatPesos(p.sellCents)}</span>
                  </a>
                </li>
              ))}
            </ul>
          )}

          {state.page < state.pages && !failed && (
            <button
              type="button"
              className="btn btn-secondary pub-more"
              disabled={loading}
              onClick={onMore}
            >
              Ver más
            </button>
          )}
        </section>
      </main>

      <div className="pub-cloth" aria-hidden="true" />
    </div>
  );
}

export function Catalogo() {
  const [catalog] = useState<Catalog>(() => createCatalog());
  const state = useSyncExternalStore(catalog.subscribe, catalog.getState);
  useEffect(() => {
    catalog.start();
    return catalog.stop;
  }, [catalog]);
  return (
    <CatalogoView
      state={state}
      onText={catalog.setText}
      onSubmit={catalog.submit}
      onClear={catalog.clear}
      onBrand={catalog.pickBrand}
      onMore={catalog.more}
      onRetry={catalog.retry}
    />
  );
}
