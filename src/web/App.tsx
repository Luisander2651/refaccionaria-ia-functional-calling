import { AdminHome } from './admin/AdminHome';
import { Bitacora } from './admin/Bitacora';
import { Conexiones } from './admin/Conexiones';
import { Login } from './admin/Login';
import { Marcas } from './admin/Marcas';
import { Refacciones } from './admin/Refacciones';
import { RefaccionForm } from './admin/RefaccionForm';
import { Catalogo } from './catalog/Catalogo';
import { Ficha } from './catalog/Ficha';
import { Authorize } from './oauth/Authorize';

/** Minimal routing by pathname; no router library. */
export function App() {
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
  if (path === '/admin/bitacora') return <Bitacora />;
  if (path === '/admin') return <AdminHome />;
  // Spec 010: the server answers 404 to an id that isn't a UUID, so the page says not found.
  if (path.startsWith('/pieza/')) return <Ficha id={path.slice('/pieza/'.length)} />;
  return <Catalogo />;
}
