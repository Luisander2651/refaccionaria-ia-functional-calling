import { type ReactNode, useEffect, useState } from 'react';
import type { SessionInfo } from '../../../shared/auth';
import { logout, me } from '../api/auth';
import './admin.css';
import {
  IconClock,
  IconEye,
  IconGrid,
  IconLink,
  IconList,
  IconLogout,
  IconMore,
  Logo,
} from './Icons';
import { navigate } from './navigate';

export type AdminPage = 'home' | 'refacciones' | 'marcas' | 'bitacora' | 'conexiones';

/** The built sections, in navigation order (decision 036). */
const SECTIONS: { page: AdminPage; href: string; label: string; Icon: typeof IconList }[] = [
  { page: 'refacciones', href: '/admin/refacciones', label: 'Refacciones', Icon: IconList },
  { page: 'marcas', href: '/admin/marcas', label: 'Marcas', Icon: IconGrid },
  { page: 'bitacora', href: '/admin/bitacora', label: 'Bitácora', Icon: IconClock },
];

/** Settings-like sections: side bar and "Más" only, not tabs (spec 025). */
const MORE_SECTIONS: typeof SECTIONS = [
  { page: 'conexiones', href: '/admin/conexiones', label: 'Conexiones MCP', Icon: IconLink },
];

/** The avatar shows the email's first letter: the system stores no admin name (decision 036). */
export const initialOf = (email: string) => (email.trim()[0] ?? '?').toUpperCase();

/**
 * The panel frame (design system v1 §7.9, decisions 034 and 036): black top bar; from 1024 px a
 * side bar with the session on top; below, a bottom tab bar whose "Más" holds the session.
 * Pages pass their content as children; without any, the home content shows.
 */
export function AdminShell({
  email,
  onLogout,
  current = 'home',
  children,
  initialMoreOpen = false,
}: {
  email: string;
  onLogout?: () => void;
  current?: AdminPage;
  children?: ReactNode;
  initialMoreOpen?: boolean;
}) {
  const [moreOpen, setMoreOpen] = useState(initialMoreOpen);
  const here = (page: AdminPage) => (current === page ? ('page' as const) : undefined);
  return (
    <div className="admin-page">
      <header className="admin-top">
        <div className="admin-top-inner">
          <a href="/admin" className="admin-brand">
            <Logo />
            <span className="admin-brand-name">Gutiérrez</span>
            <span className="admin-brand-sub">Panel</span>
          </a>
          <button
            type="button"
            className="btn btn-txt btn-sm admin-top-logout"
            aria-label="Cerrar sesión"
            onClick={onLogout}
          >
            <IconLogout />
          </button>
        </div>
      </header>
      <div className="admin-shell">
        <nav aria-label="Panel" className="admin-side">
          <div className="admin-session">
            <span aria-hidden="true" className="admin-avatar">
              {initialOf(email)}
            </span>
            <span className="admin-user">{email}</span>
          </div>
          <hr className="admin-rule" />
          {SECTIONS.map(({ page, href, label, Icon }) => (
            <a key={page} href={href} className="admin-nav-link" aria-current={here(page)}>
              <Icon />
              {label}
            </a>
          ))}
          {MORE_SECTIONS.map(({ page, href, label, Icon }) => (
            <a key={page} href={href} className="admin-nav-link" aria-current={here(page)}>
              <Icon />
              {label}
            </a>
          ))}
          <a href="/" className="admin-nav-link admin-nav-public">
            <IconEye />
            Ver catálogo público
          </a>
          <div className="admin-side-foot">
            <button type="button" className="admin-nav-link admin-nav-button" onClick={onLogout}>
              <IconLogout />
              Cerrar sesión
            </button>
          </div>
        </nav>
        <main className="admin-main">
          {children ?? (
            <>
              <h1>Panel de administración</h1>
              <p>Las secciones del panel llegan en las siguientes versiones.</p>
            </>
          )}
        </main>
      </div>
      {moreOpen ? (
        <div id="admin-more" className="admin-more">
          <span className="admin-user">{email}</span>
          {MORE_SECTIONS.map(({ page, href, label, Icon }) => (
            <a key={page} href={href} className="admin-nav-link" aria-current={here(page)}>
              <Icon />
              {label}
            </a>
          ))}
          <a href="/" className="admin-nav-link admin-nav-public">
            <IconEye />
            Ver catálogo público
          </a>
          <button type="button" className="admin-nav-link admin-nav-button" onClick={onLogout}>
            <IconLogout />
            Cerrar sesión
          </button>
        </div>
      ) : null}
      <nav aria-label="Secciones" className="admin-tabbar">
        {SECTIONS.map(({ page, href, label, Icon }) => (
          <a key={page} href={href} className="admin-tab" aria-current={here(page)}>
            <Icon size={22} />
            {label}
          </a>
        ))}
        <button
          type="button"
          className="admin-tab"
          aria-expanded={moreOpen}
          aria-controls="admin-more"
          onClick={() => setMoreOpen((o) => !o)}
        >
          <IconMore size={22} />
          Más
        </button>
      </nav>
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
