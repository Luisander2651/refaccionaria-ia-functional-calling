import { useEffect, useState } from 'react';
import type { ConsentInfo } from '../../../shared/oauth';
import { approveConsent, denyConsent, getConsentRequest } from '../api/oauth';
import '../admin/admin.css';
import { Logo } from '../admin/Icons';
import { AuthShell, Login } from '../admin/Login';
import { navigate } from '../admin/navigate';

export const AUTHORIZE_TITLE = 'Conectar Claude Desktop';
export const INVALID_TITLE = 'Esta solicitud de conexión ya no es válida.';
export const INVALID_TEXT = 'Vuelve a conectar desde Claude Desktop.';
export const ERROR_TEXT = 'No se pudo completar la conexión. Intenta de nuevo.';
export const LOOPBACK_WARNING =
  'Los permisos van a un programa en esta computadora. Continúa solo si acabas de iniciar la conexión desde ahí.';

export type AuthorizeState =
  | { kind: 'loading' }
  | { kind: 'no_session' }
  | { kind: 'invalid' }
  | { kind: 'error' }
  | { kind: 'consent'; info: ConsentInfo };

/** Loads the pending request; an empty query is invalid without asking the server. */
export async function loadRequest(search: string): Promise<AuthorizeState> {
  const query = search.replace(/^\?/, '');
  if (query === '') return { kind: 'invalid' };
  const result = await getConsentRequest(query);
  return result.kind === 'ok' ? { kind: 'consent', info: result.info } : result;
}

/**
 * "Permitir" or "Cancelar": navigates to the answer's `redirectTo` (a form post to another
 * origin would be blocked by the CSP `form-action 'self'`). Returns the state to show when it
 * did not navigate, or null when it did.
 */
export async function decide(
  action: 'approve' | 'deny',
  info: ConsentInfo,
  go: (url: string) => void = navigate,
): Promise<AuthorizeState | null> {
  const result = await (action === 'approve' ? approveConsent : denyConsent)(info.handle);
  if (result.kind === 'ok') {
    go(result.redirectTo);
    return null;
  }
  return result.kind === 'invalid' ? { kind: 'invalid' } : { kind: 'error' };
}

function AlertIcon() {
  return (
    <svg
      aria-hidden="true"
      className="auth-icon"
      width={20}
      height={20}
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

function Frame({ children }: { children: React.ReactNode }) {
  return (
    <AuthShell>
      <section className="auth-card">
        <div className="auth-brand">
          <Logo size={40} onLight />
          <h1 className="auth-title">{AUTHORIZE_TITLE}</h1>
        </div>
        {children}
      </section>
    </AuthShell>
  );
}

/** Presentational: every string from the client is rendered as React text only. */
export function AuthorizeView({
  state,
  sending = false,
  error = false,
  onApprove,
  onDeny,
}: {
  state: Exclude<AuthorizeState, { kind: 'no_session' }>;
  sending?: boolean;
  error?: boolean;
  onApprove?: () => void;
  onDeny?: () => void;
}) {
  if (state.kind === 'loading') {
    return (
      <Frame>
        <p className="auth-subtitle" role="status">
          Cargando…
        </p>
      </Frame>
    );
  }
  if (state.kind === 'invalid') {
    return (
      <Frame>
        <div role="alert" className="panel-alert panel-alert-error auth-alert-error">
          <AlertIcon />
          <span>
            <strong>{INVALID_TITLE}</strong> {INVALID_TEXT}
          </span>
        </div>
      </Frame>
    );
  }
  if (state.kind === 'error') {
    return (
      <Frame>
        <div role="alert" className="panel-alert panel-alert-error auth-alert-error">
          <AlertIcon />
          <span>{ERROR_TEXT}</span>
        </div>
      </Frame>
    );
  }
  const { info } = state;
  return (
    <Frame>
      {error && (
        <div role="alert" className="panel-alert panel-alert-error auth-alert-error">
          <AlertIcon />
          <span>{ERROR_TEXT}</span>
        </div>
      )}
      <p className="auth-text">
        <strong>Claude Desktop</strong> quiere conectarse a tu panel.
      </p>
      <p className="auth-subtitle auth-text">
        Buscar refacciones y proponer cambios; nada se aplica sin que lo apruebes en el panel.
      </p>
      <p className="panel-note auth-text">Cliente: {info.clientName}</p>
      <p className="panel-note auth-text">Los permisos se envían a {info.redirectHost}</p>
      {info.redirectIsLoopback && (
        <div role="note" className="panel-alert panel-alert-warning auth-alert-warning">
          <AlertIcon />
          <span>{LOOPBACK_WARNING}</span>
        </div>
      )}
      <div className="auth-actions">
        <button type="button" className="btn btn-primary" disabled={sending} onClick={onApprove}>
          Permitir
        </button>
        <button type="button" className="btn btn-secondary" disabled={sending} onClick={onDeny}>
          Cancelar
        </button>
      </div>
    </Frame>
  );
}

/** `/oauth/authorize` (spec 017, decisions 042 and 043). */
export function Authorize() {
  const [state, setState] = useState<AuthorizeState>({ kind: 'loading' });
  const [sending, setSending] = useState(false);
  const [error, setError] = useState(false);

  function load() {
    setState({ kind: 'loading' });
    void loadRequest(window.location.search).then(setState);
  }
  useEffect(load, []);

  async function onDecide(action: 'approve' | 'deny') {
    if (state.kind !== 'consent' || sending) return;
    setSending(true);
    setError(false);
    const next = await decide(action, state.info);
    if (next === null) return; // navigating away: keep the buttons disabled
    setSending(false);
    if (next.kind === 'invalid') setState(next);
    else setError(true);
  }

  if (state.kind === 'no_session') return <Login title={AUTHORIZE_TITLE} onSuccess={load} />;
  return (
    <AuthorizeView
      state={state}
      sending={sending}
      error={error}
      onApprove={() => void onDecide('approve')}
      onDeny={() => void onDecide('deny')}
    />
  );
}
