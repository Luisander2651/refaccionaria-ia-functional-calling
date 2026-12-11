import { useEffect, useState } from 'react';
import type { SessionInfo } from '../../../shared/auth';
import type { McpConnection } from '../../../shared/oauth';
import { logout, me } from '../api/auth';
import { disconnect, listConnections } from '../api/oauth';
import { AdminShell } from './AdminHome';
import './admin.css';
import { MONTHS } from './Bitacora';
import { navigate } from './navigate';

/** "Conexiones MCP" screen (spec 025): the admin's Claude Desktop connections and their revoking. */

export const MSG_LOAD_ERROR_TITLE = 'No se pudo cargar las conexiones.';
export const MSG_DISCONNECT_ERROR_TITLE = 'No se pudo desconectar.';
export const MSG_RETRY = 'Intenta de nuevo.';
export const MSG_CLOSED = 'Conexión cerrada.';
export const MSG_CONFIRM = '¿Desconectar? Claude Desktop dejará de tener acceso.';
export const MSG_EMPTY =
  'No tienes conexiones. Para conectar Claude Desktop, agrega el conector desde Claude Desktop.';

/** ISO instant -> "11 dic 2026" in the browser's local time. */
export function formatDate(iso: string): string {
  const d = new Date(iso);
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

/** Sub line of a row; the host part is left out when the grant has none. */
export function detailLine(c: McpConnection): string {
  const when = `Conectada el ${formatDate(c.connectedAt)}`;
  return c.redirectHost ? `Los permisos se envían a ${c.redirectHost} · ${when}` : when;
}

export type ConexionesViewProps = {
  connections: McpConnection[];
  loaded: boolean;
  loadError?: boolean;
  /** Id of the row asking to confirm. */
  confirmId?: string | null;
  disconnectError?: boolean;
  closedMessage?: boolean;
  busy?: boolean;
  onAsk?: (c: McpConnection) => void;
  onConfirm?: (c: McpConnection) => void;
  onCancel?: () => void;
};

export function ConexionesView({
  connections,
  loaded,
  loadError = false,
  confirmId = null,
  disconnectError = false,
  closedMessage = false,
  busy = false,
  onAsk,
  onConfirm,
  onCancel,
}: ConexionesViewProps) {
  return (
    <>
      <div className="panel-head">
        <div className="panel-head-text">
          <h1>Conexiones MCP</h1>
          <p className="panel-lead">
            Claude Desktop conectado a tu panel. Si desconectas una conexión, Claude deja de tener
            acceso al momento.
          </p>
        </div>
      </div>

      {loadError ? (
        <div role="alert" className="panel-alert panel-alert-error">
          <p>
            <strong>{MSG_LOAD_ERROR_TITLE}</strong> {MSG_RETRY}
          </p>
        </div>
      ) : null}
      {disconnectError ? (
        <div role="alert" className="panel-alert panel-alert-error">
          <p>
            <strong>{MSG_DISCONNECT_ERROR_TITLE}</strong> {MSG_RETRY}
          </p>
        </div>
      ) : null}
      {closedMessage ? (
        <p role="status" className="panel-note">
          {MSG_CLOSED}
        </p>
      ) : null}
      {loaded || loadError ? null : (
        <p role="status" className="panel-note">
          Cargando…
        </p>
      )}

      {loaded && !loadError ? (
        <section className="panel-list" aria-label="Conexiones">
          {connections.length === 0 ? <p className="panel-empty">{MSG_EMPTY}</p> : null}
          {connections.length > 0 ? (
            <ul className="panel-rows">
              {connections.map((c) => (
                <li key={c.id} className="panel-row">
                  <span className="panel-row-main">
                    {/* Self-asserted by the client: always text, never HTML. */}
                    <span className="panel-row-title">{c.clientName}</span>
                    <span className="panel-row-sub">{detailLine(c)}</span>
                  </span>
                  {confirmId === c.id ? (
                    <span className="panel-row-actions">
                      <span className="panel-note">{MSG_CONFIRM}</span>
                      <button
                        type="button"
                        className="btn btn-danger btn-sm"
                        disabled={busy}
                        onClick={() => onConfirm?.(c)}
                      >
                        Desconectar
                      </button>
                      <button type="button" className="btn btn-secondary btn-sm" onClick={onCancel}>
                        Cancelar
                      </button>
                    </span>
                  ) : (
                    <span className="panel-row-actions">
                      <button
                        type="button"
                        className="btn btn-danger btn-sm"
                        aria-label={`Desconectar ${c.clientName}`}
                        onClick={() => onAsk?.(c)}
                      >
                        Desconectar
                      </button>
                    </span>
                  )}
                </li>
              ))}
            </ul>
          ) : null}
        </section>
      ) : null}
    </>
  );
}

export function Conexiones() {
  const [session, setSession] = useState<SessionInfo | null>(null);
  const [connections, setConnections] = useState<McpConnection[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [disconnectError, setDisconnectError] = useState(false);
  const [closedMessage, setClosedMessage] = useState(false);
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

  // biome-ignore lint/correctness/useExhaustiveDependencies: load once the session is known
  useEffect(() => {
    if (!session) return;
    listConnections().then((r) => {
      if (r.kind === 'unauthorized') return navigate('/admin/login');
      setLoaded(true);
      setLoadError(r.kind === 'error');
      if (r.kind === 'ok') setConnections(r.connections);
    });
  }, [session]);

  async function onConfirm(c: McpConnection) {
    if (busy) return;
    setBusy(true);
    const r = await disconnect(c.id);
    setBusy(false);
    if (r.kind === 'unauthorized') return navigate('/admin/login');
    if (r.kind === 'error') return setDisconnectError(true);
    setConnections((list) => list.filter((x) => x.id !== c.id));
    setConfirmId(null);
    setClosedMessage(true);
  }

  async function onLogout() {
    await logout();
    navigate('/admin/login');
  }

  if (!session) return <p className="admin-loading">Cargando…</p>;
  return (
    <AdminShell email={session.email} onLogout={onLogout} current="conexiones">
      <ConexionesView
        connections={connections}
        loaded={loaded}
        loadError={loadError}
        confirmId={confirmId}
        disconnectError={disconnectError}
        closedMessage={closedMessage}
        busy={busy}
        onAsk={(c) => {
          setConfirmId(c.id);
          setDisconnectError(false);
          setClosedMessage(false);
        }}
        onConfirm={onConfirm}
        onCancel={() => {
          setConfirmId(null);
          setDisconnectError(false);
        }}
      />
    </AdminShell>
  );
}
