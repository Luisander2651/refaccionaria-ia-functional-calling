import { type MouseEvent, useCallback, useEffect, useState } from 'react';
import { formatPesos } from '../../../shared/money';
import type { PublicPart } from '../../../shared/parts';
import '../admin/admin.css';
import { Logo } from '../admin/Icons';
import { type CatalogPartResult, fetchCatalogPart } from '../api/catalog';
import './public.css';

/** "Ficha de pieza" (spec 010, decision 039): brand, name and sell price. Names are text (S-05). */

export type FichaState = { kind: 'loading' } | CatalogPartResult;

export const MSG_NOT_FOUND_TITLE = 'Esta pieza no está en el catálogo.';
export const MSG_NOT_FOUND_BODY = 'Puede que ya no se venda o que el enlace esté mal.';
export const MSG_ERROR_TITLE = 'No se pudo cargar la pieza.';
export const MSG_ERROR_BODY = 'Revisa tu conexión y vuelve a intentarlo.';
export const MSG_RATE_TITLE = 'Demasiadas búsquedas seguidas.';
export const MSG_RATE_BODY = 'Espera un minuto y vuelve a intentarlo.';

export const pageTitle = (part: PublicPart) => `${part.name} · Gutiérrez`;

/**
 * "Buscar otra pieza" goes back in history when the visitor came from the catalog (so the
 * previous search and its URL come back); opened directly or from elsewhere, it goes to `/`.
 */
export function cameFromCatalog(referrer: string, origin: string): boolean {
  if (!referrer) return false;
  try {
    const url = new URL(referrer);
    return url.origin === origin && url.pathname === '/';
  } catch {
    return false;
  }
}

function IconBack() {
  return (
    <svg
      aria-hidden="true"
      className="panel-icon"
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M15 6l-6 6 6 6" />
    </svg>
  );
}

function IconWarn() {
  return (
    <svg
      aria-hidden="true"
      className="panel-icon"
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M12 3l10 18H2z" />
      <path d="M12 10v5M12 18h.01" />
    </svg>
  );
}

export type FichaViewProps = {
  state: FichaState;
  onBack?: (e: MouseEvent<HTMLAnchorElement>) => void;
  onRetry?: () => void;
};

/** Pure view of the page; `Ficha` loads the part and wires it. */
export function FichaView({ state, onBack, onRetry }: FichaViewProps) {
  const back = (
    <a className="btn btn-txt btn-sm pub-back" href="/" onClick={onBack}>
      <IconBack />
      Buscar otra pieza
    </a>
  );
  return (
    <div className="pub-page">
      <header className="pub-top">
        <div className="pub-wrap pub-ficha-bar">
          {back}
          <span className="pub-ficha-brand">
            <Logo size={32} onLight />
            <span className="pub-brand-name">Gutiérrez</span>
          </span>
        </div>
      </header>

      <main className="pub-wrap pub-main pub-ficha">
        {state.kind === 'loading' && (
          <p className="pub-muted" aria-live="polite">
            Cargando…
          </p>
        )}

        {state.kind === 'ok' && (
          <>
            <span className="badge pub-ficha-badge">{state.part.brandName}</span>
            <h1 className="pub-ficha-name">{state.part.name}</h1>
            <div className="pub-box pub-ficha-card">
              <span className="pub-ficha-price">{formatPesos(state.part.sellCents)}</span>
            </div>
          </>
        )}

        {state.kind === 'not_found' && (
          <div role="status" className="pub-box pub-empty">
            <h1 className="pub-ficha-missing">{MSG_NOT_FOUND_TITLE}</h1>
            <span className="pub-muted">{MSG_NOT_FOUND_BODY}</span>
            <a href="/">Buscar otra pieza</a>
          </div>
        )}

        {state.kind === 'error' && (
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

        {state.kind === 'rate_limited' && (
          <div role="alert" className="panel-alert panel-alert-warning">
            <IconWarn />
            <span>
              <strong>{MSG_RATE_TITLE}</strong> {MSG_RATE_BODY}
            </span>
          </div>
        )}
      </main>

      <div className="pub-cloth" aria-hidden="true" />
    </div>
  );
}

export function Ficha({ id }: { id: string }) {
  const [state, setState] = useState<FichaState>({ kind: 'loading' });

  const load = useCallback(() => {
    let live = true;
    setState({ kind: 'loading' });
    void fetchCatalogPart(id).then((r) => {
      if (live) setState(r);
    });
    return () => {
      live = false;
    };
  }, [id]);

  useEffect(load, [load]);

  useEffect(() => {
    if (state.kind === 'ok') document.title = pageTitle(state.part);
  }, [state]);

  function onBack(e: MouseEvent<HTMLAnchorElement>) {
    if (cameFromCatalog(document.referrer, window.location.origin)) {
      e.preventDefault();
      window.history.back();
    }
  }

  return <FichaView state={state} onBack={onBack} onRetry={() => void load()} />;
}
