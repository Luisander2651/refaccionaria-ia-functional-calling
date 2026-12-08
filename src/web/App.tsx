import { AdminHome } from './admin/AdminHome';
import { Bitacora } from './admin/Bitacora';
import { Login } from './admin/Login';
import { Marcas } from './admin/Marcas';
import { Refacciones } from './admin/Refacciones';
import { RefaccionForm } from './admin/RefaccionForm';

function Home() {
  return (
    <main>
      <h1>Refacciones Tortilleras</h1>
      <p>Catálogo de refacciones para máquinas tortilladoras. Muy pronto.</p>
      <a href="/admin">Acceso admin</a>
    </main>
  );
}

/** Minimal routing by pathname; no router library. */
export function App() {
  const path = window.location.pathname.replace(/\/+$/, '') || '/';
  if (path === '/admin/login') return <Login />;
  if (path === '/admin/refacciones') return <Refacciones />;
  if (path === '/admin/refacciones/nueva') return <RefaccionForm />;
  const partId = path.match(
    /^\/admin\/refacciones\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i,
  )?.[1];
  if (partId) return <RefaccionForm id={partId} />;
  if (path === '/admin/marcas') return <Marcas />;
  if (path === '/admin/bitacora') return <Bitacora />;
  if (path === '/admin') return <AdminHome />;
  return <Home />;
}
