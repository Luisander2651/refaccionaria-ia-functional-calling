import { type ReactNode, useEffect, useState } from 'react';
import type { SessionInfo } from '../../../shared/auth';
import { logout, me } from '../api/auth';
import './admin.css';
import { navigate } from './navigate';

export type AdminPage = 'home' | 'refacciones' | 'marcas' | 'bitacora';

/** The panel frame. Pages pass their content as children; without any, the home content shows. */
export function AdminShell({
  email,
  onLogout,
  current = 'home',
  children,
}: {
  email: string;
  onLogout?: () => void;
  current?: AdminPage;
  children?: ReactNode;
}) {
  return (
    <div className="admin-page">
      {/* Decision 025: the top bar has the store name only; the session is in the side navigation. */}
      <header className="admin-header">
        <span className="admin-brand">Refacciones Tortilleras</span>
      </header>
      <div className="admin-layout">
        {/* Each section of the panel adds its link here, in the spec that builds its screen. */}
        <nav aria-label="Panel" className="admin-nav">
          <a
            href="/admin/refacciones"
            className="admin-nav-link"
            aria-current={current === 'refacciones' ? 'page' : undefined}
          >
            Refacciones
          </a>
          <a
            href="/admin/marcas"
            className="admin-nav-link"
            aria-current={current === 'marcas' ? 'page' : undefined}
          >
            Marcas
          </a>
          <a
            href="/admin/bitacora"
            className="admin-nav-link"
            aria-current={current === 'bitacora' ? 'page' : undefined}
          >
            Bitácora
          </a>
          <a href="/" className="admin-nav-link">
            Ver catálogo público
          </a>
          <div className="admin-session">
            <span className="admin-user">{email}</span>
            <button type="button" className="admin-logout" onClick={onLogout}>
              Cerrar sesión
            </button>
          </div>
        </nav>
        <main className="admin-body">
          {children ?? (
            <>
              <h1>Panel de administración</h1>
              <p>Las secciones del panel llegan en las siguientes versiones.</p>
            </>
          )}
        </main>
      </div>
    </div>
  );
}

export function AdminHome() {
  const [session, setSession] = useState<SessionInfo | null>(null);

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

  async function onLogout() {
    await logout();
    navigate('/admin/login');
  }

  if (!session) return <p className="admin-loading">Cargando…</p>;
  return <AdminShell email={session.email} onLogout={onLogout} />;
}
