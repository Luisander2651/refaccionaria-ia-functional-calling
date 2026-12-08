import { type FormEvent, useEffect, useState } from 'react';
import type { SessionInfo } from '../../../shared/auth';
import type { BrandWithCount } from '../../../shared/brands';
import { logout, me } from '../api/auth';
import {
  createBrand,
  type DeleteResult,
  deleteBrand,
  fetchBrands,
  renameBrand,
  type SaveResult,
} from '../api/brands';
import { AdminShell } from './AdminHome';
import './admin.css';
import { navigate } from './navigate';

/** "Marcas" screen (spec 007; design "Categorías y máquinas", brand tab; decisions 005, 030). */

export const MSG_INVALID = 'Escribe un nombre de 1 a 60 caracteres.';
export const MSG_ERROR = 'No se pudo guardar. Intenta de nuevo.';
export const MSG_LOAD_ERROR = 'No se pudieron cargar las marcas. Intenta de nuevo.';

export const partsLabel = (n: number) => (n === 1 ? '1 refacción' : `${n} refacciones`);
export const duplicateMessage = (name: string) => `Ya existe la marca «${name}».`;
export const inUseMessage = (n: number) => `No se puede eliminar: tiene ${partsLabel(n)}.`;

/** Message for a failed save, or null when it went through. */
export function saveMessage(r: SaveResult): string | null {
  switch (r.kind) {
    case 'ok':
    case 'unauthorized':
      return null;
    case 'duplicate':
      return duplicateMessage(r.brand.name);
    case 'invalid':
      return MSG_INVALID;
    case 'error':
      return MSG_ERROR;
  }
}

/** What a row is doing: nothing, being renamed, or asking to confirm a delete. */
export type RowMode = { id: string; mode: 'edit' | 'confirm' } | null;

export type MarcasViewProps = {
  brands: BrandWithCount[];
  loaded: boolean;
  loadError?: boolean;
  newName?: string;
  onNewNameChange?: (v: string) => void;
  onCreate?: (e: FormEvent<HTMLFormElement>) => void;
  createMessage?: string | null;
  row?: RowMode;
  editName?: string;
  onEditNameChange?: (v: string) => void;
  onStartEdit?: (b: BrandWithCount) => void;
  onSaveEdit?: (e: FormEvent<HTMLFormElement>) => void;
  onAskDelete?: (b: BrandWithCount) => void;
  onConfirmDelete?: (b: BrandWithCount) => void;
  onCancel?: () => void;
  rowMessage?: string | null;
  busy?: boolean;
};

export function MarcasView({
  brands,
  loaded,
  loadError = false,
  newName = '',
  onNewNameChange,
  onCreate,
  createMessage = null,
  row = null,
  editName = '',
  onEditNameChange,
  onStartEdit,
  onSaveEdit,
  onAskDelete,
  onConfirmDelete,
  onCancel,
  rowMessage = null,
  busy = false,
}: MarcasViewProps) {
  return (
    <>
      <h1>Marcas</h1>
      <p className="bitacora-lead">
        Cada refacción pertenece a una marca; la marca también es su categoría en el catálogo.
      </p>

      <form className="marcas-new" onSubmit={onCreate}>
        <div className="bitacora-field">
          <label htmlFor="marca-nueva">Nueva marca</label>
          <input
            id="marca-nueva"
            maxLength={60}
            value={newName}
            onChange={(e) => onNewNameChange?.(e.target.value)}
          />
        </div>
        <button type="submit" className="marcas-button marcas-primary" disabled={busy}>
          Agregar
        </button>
      </form>
      {createMessage ? (
        <p role="alert" className="bitacora-error">
          {createMessage}
        </p>
      ) : null}

      {loadError ? (
        <p role="alert" className="bitacora-error">
          {MSG_LOAD_ERROR}
        </p>
      ) : null}

      {loaded && !loadError && brands.length === 0 ? (
        <p className="bitacora-empty">Todavía no hay marcas. Agrega la primera arriba.</p>
      ) : null}

      {brands.length > 0 ? (
        <ul className="marcas-list">
          {brands.map((b) => {
            const mode = row?.id === b.id ? row.mode : null;
            return (
              <li key={b.id} className="marcas-row">
                {mode === 'edit' ? (
                  <form className="marcas-edit" onSubmit={onSaveEdit}>
                    <label htmlFor={`marca-${b.id}`} className="marcas-sr">
                      Nombre de la marca
                    </label>
                    <input
                      id={`marca-${b.id}`}
                      maxLength={60}
                      value={editName}
                      onChange={(e) => onEditNameChange?.(e.target.value)}
                    />
                    <button type="submit" className="marcas-button marcas-primary" disabled={busy}>
                      Guardar
                    </button>
                    <button type="button" className="marcas-button" onClick={onCancel}>
                      Cancelar
                    </button>
                  </form>
                ) : (
                  <>
                    <span className="marcas-name">{b.name}</span>
                    <span className="marcas-count">{partsLabel(b.parts)}</span>
                    {mode === 'confirm' ? (
                      <span className="marcas-actions">
                        <span className="marcas-question">¿Eliminar la marca {b.name}?</span>
                        <button
                          type="button"
                          className="marcas-button marcas-danger"
                          disabled={busy}
                          onClick={() => onConfirmDelete?.(b)}
                        >
                          Sí, eliminar
                        </button>
                        <button type="button" className="marcas-button" onClick={onCancel}>
                          Cancelar
                        </button>
                      </span>
                    ) : (
                      <span className="marcas-actions">
                        <button
                          type="button"
                          className="marcas-button"
                          aria-label={`Editar ${b.name}`}
                          onClick={() => onStartEdit?.(b)}
                        >
                          Editar
                        </button>
                        {b.parts > 0 ? (
                          <span className="marcas-note">{inUseMessage(b.parts)}</span>
                        ) : (
                          <button
                            type="button"
                            className="marcas-button"
                            aria-label={`Eliminar ${b.name}`}
                            onClick={() => onAskDelete?.(b)}
                          >
                            Eliminar
                          </button>
                        )}
                      </span>
                    )}
                  </>
                )}
                {mode && rowMessage ? (
                  <p role="alert" className="bitacora-error marcas-row-message">
                    {rowMessage}
                  </p>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : null}
    </>
  );
}

export function Marcas() {
  const [session, setSession] = useState<SessionInfo | null>(null);
  const [brands, setBrands] = useState<BrandWithCount[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [newName, setNewName] = useState('');
  const [createMessage, setCreateMessage] = useState<string | null>(null);
  const [row, setRow] = useState<RowMode>(null);
  const [editName, setEditName] = useState('');
  const [rowMessage, setRowMessage] = useState<string | null>(null);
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

  async function reload() {
    const r = await fetchBrands();
    if (r.kind === 'unauthorized') return navigate('/admin/login');
    setLoaded(true);
    setLoadError(r.kind === 'error');
    if (r.kind === 'ok') setBrands(r.brands);
  }

  // biome-ignore lint/correctness/useExhaustiveDependencies: load once the session is known
  useEffect(() => {
    if (session) reload();
  }, [session]);

  function cancel() {
    setRow(null);
    setRowMessage(null);
  }

  async function onCreate(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    const r = await createBrand(newName);
    setBusy(false);
    if (r.kind === 'unauthorized') return navigate('/admin/login');
    setCreateMessage(saveMessage(r));
    if (r.kind === 'ok') {
      setNewName('');
      await reload();
    }
  }

  async function onSaveEdit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy || !row) return;
    setBusy(true);
    const r = await renameBrand(row.id, editName);
    setBusy(false);
    if (r.kind === 'unauthorized') return navigate('/admin/login');
    const msg = saveMessage(r);
    if (msg) return setRowMessage(msg);
    cancel();
    await reload();
  }

  async function onConfirmDelete(b: BrandWithCount) {
    if (busy) return;
    setBusy(true);
    const r: DeleteResult = await deleteBrand(b.id);
    setBusy(false);
    if (r.kind === 'unauthorized') return navigate('/admin/login');
    if (r.kind === 'in_use') return setRowMessage(inUseMessage(r.parts));
    if (r.kind === 'error') return setRowMessage(MSG_ERROR);
    cancel();
    await reload();
  }

  async function onLogout() {
    await logout();
    navigate('/admin/login');
  }

  if (!session) return <p className="admin-loading">Cargando…</p>;
  return (
    <AdminShell email={session.email} onLogout={onLogout} current="marcas">
      <MarcasView
        brands={brands}
        loaded={loaded}
        loadError={loadError}
        newName={newName}
        onNewNameChange={(v) => {
          setNewName(v);
          setCreateMessage(null);
        }}
        onCreate={onCreate}
        createMessage={createMessage}
        row={row}
        editName={editName}
        onEditNameChange={setEditName}
        onStartEdit={(b) => {
          setRow({ id: b.id, mode: 'edit' });
          setEditName(b.name);
          setRowMessage(null);
          setCreateMessage(null);
        }}
        onSaveEdit={onSaveEdit}
        onAskDelete={(b) => {
          setRow({ id: b.id, mode: 'confirm' });
          setRowMessage(null);
          setCreateMessage(null);
        }}
        onConfirmDelete={onConfirmDelete}
        onCancel={cancel}
        rowMessage={rowMessage}
        busy={busy}
      />
    </AdminShell>
  );
}
