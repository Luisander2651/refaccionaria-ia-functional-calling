import { Bitacora } from './admin/Bitacora';
import { Conexiones } from './admin/Conexiones';
import { Login } from './admin/Login';
import { Marcas } from './admin/Marcas';
import { PANEL_HOME, replaceLocation } from './admin/navigate';
import { Propuestas } from './admin/Propuestas';
import { Refacciones } from './admin/Refacciones';
import { RefaccionForm } from './admin/RefaccionForm';
import { Catalogo } from './catalog/Catalogo';
import { Ficha } from './catalog/Ficha';
import { Authorize } from './oauth/Authorize';

/** Paths that only send elsewhere (spec 026: the panel opens on Refacciones). */
export function redirectFor(pathname: string): string | null {
  const path = pathname.replace(/\/+$/, '') || '/';
  return path === '/admin' ? PANEL_HOME : null;
}

/** Minimal routing by pathname; no router library. */
export function App() {
  const to = redirectFor(window.location.pathname);
  if (to) {
    replaceLocation(to);
    return null;
  }
  const path = window.location.pathname.replace(/\/+$/, '') || '/';
  if (path === '/oauth/authorize') return <Authorize />;
  if (path === '/admin/login') return <Login />;
  if (path === '/admin/refacciones') return <Refacciones />;
  if (path === '/admin/refacciones/nueva') return <RefaccionForm />;
  const partId = path.match(
    /^\/admin\/refacciones\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i,
  )?.[1];
  if (partId) return <RefaccionForm id={partId} />;
  if (path === '/admin/marcas') return <Marcas />;
  if (path === '/admin/conexiones') return <Conexiones />;
  if (path === '/admin/propuestas') return <Propuestas />;
  if (path === '/admin/bitacora') return <Bitacora />;
  // Spec 010: the server answers 404 to an id that isn't a UUID, so the page says not found.
  if (path.startsWith('/pieza/')) return <Ficha id={path.slice('/pieza/'.length)} />;
  return <Catalogo />;
}
