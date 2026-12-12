import { type ReactNode, useEffect, useState } from 'react';
import { pendingCount } from '../api/proposals';
import './admin.css';
import {
  IconClock,
  IconEye,
  IconGrid,
  IconInbox,
  IconLink,
  IconList,
  IconLogout,
  IconMore,
  Logo,
} from './Icons';
import { PANEL_HOME } from './navigate';

export type AdminPage =
  | 'home'
  | 'refacciones'
  | 'marcas'
  | 'bitacora'
  | 'conexiones'
  | 'propuestas';

type Section = {
  page: AdminPage;
  href: string;
  label: string;
  Icon: typeof IconList;
  /** Shown as a tab on phones; the others live under "Más" (spec 014, spec 025). */
  tab: boolean;
};

/** The built sections in side-navigation order (decision 036; "Propuestas" after "Refacciones"). */
const SECTIONS: Section[] = [
  {
    page: 'refacciones',
    href: '/admin/refacciones',
    label: 'Refacciones',
    Icon: IconList,
    tab: true,
  },
  {
    page: 'propuestas',
    href: '/admin/propuestas',
    label: 'Propuestas',
    Icon: IconInbox,
    tab: false,
  },
  { page: 'marcas', href: '/admin/marcas', label: 'Marcas', Icon: IconGrid, tab: true },
  { page: 'bitacora', href: '/admin/bitacora', label: 'Bitácora', Icon: IconClock, tab: true },
  {
    page: 'conexiones',
    href: '/admin/conexiones',
    label: 'Conexiones MCP',
    Icon: IconLink,
    tab: false,
  },
];

/** Pending proposals next to a link; nothing at 0. The text says what the number is. */
function PendingBadge({ n }: { n: number }) {
  if (n <= 0) return null;
  return (
    <span className="badge badge-yellow admin-nav-count">
      {n}
      <span className="sr-only"> por revisar</span>
    </span>
  );
}

/** The avatar shows the email's first letter: the system stores no admin name (decision 036). */
export const initialOf = (email: string) => (email.trim()[0] ?? '?').toUpperCase();

/**
 * The panel frame (design system v1 §7.9, decisions 034 and 036): black top bar; from 1024 px a
 * side bar with the session on top; below, a bottom tab bar whose "Más" holds the session.
 * Pages pass their content as children.
 */
export function AdminShell({
  email,
  onLogout,
  current = 'home',
  children,
  initialMoreOpen = false,
  pending,
}: {
  email: string;
  onLogout?: () => void;
  current?: AdminPage;
  children?: ReactNode;
  initialMoreOpen?: boolean;
  /** Pending proposals; when not given the shell asks the server once. */
  pending?: number;
}) {
  const [moreOpen, setMoreOpen] = useState(initialMoreOpen);
  const [fetched, setFetched] = useState(0);
  useEffect(() => {
    if (pending !== undefined) return;
    let alive = true;
    pendingCount().then((r) => {
      if (alive && r.kind === 'ok') setFetched(r.pending);
    });
    return () => {
      alive = false;
    };
  }, [pending]);
  const count = pending ?? fetched;
  const here = (page: AdminPage) => (current === page ? ('page' as const) : undefined);
  return (
    <div className="admin-page">
      <header className="admin-top">
        <div className="admin-top-inner">
          <a href={PANEL_HOME} className="admin-brand">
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
              {page === 'propuestas' ? <PendingBadge n={count} /> : null}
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
        <main className="admin-main">{children}</main>
      </div>
      {moreOpen ? (
        <div id="admin-more" className="admin-more">
          <span className="admin-user">{email}</span>
          {SECTIONS.filter((x) => !x.tab).map(({ page, href, label, Icon }) => (
            <a key={page} href={href} className="admin-nav-link" aria-current={here(page)}>
              <Icon />
              {label}
              {page === 'propuestas' ? <PendingBadge n={count} /> : null}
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
        {SECTIONS.filter((x) => x.tab).map(({ page, href, label, Icon }) => (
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
