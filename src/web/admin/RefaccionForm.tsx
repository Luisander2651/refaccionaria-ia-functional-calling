import { type FormEvent, useEffect, useState } from 'react';
import type { AuditEntry } from '../../../shared/audit';
import type { SessionInfo } from '../../../shared/auth';
import type { BrandWithCount } from '../../../shared/brands';
import {
  type CreatePartBody,
  PART_NAME_MAX,
  type PanelPart,
  tidyPartName,
  type UpdatePartBody,
} from '../../../shared/parts';
import { logout, me } from '../api/auth';
import { fetchBrands } from '../api/brands';
import {
  createPart,
  fetchPart,
  type PartSaveResult,
  setPartActive,
  updatePart,
} from '../api/parts';
import './parts.css';
import { AdminShell } from './AdminHome';
import { Entry } from './Bitacora';
import { IconBack, IconCheck, IconEyeOff, IconUndo } from './Icons';
import { navigate } from './navigate';
import {
  EMPTY_PRICE,
  MSG_SAVE_ERROR,
  MSG_STALE,
  PRICE_REASONS,
  PriceFields,
  type PriceState,
  priceStateOf,
  priceView,
  ROUNDING_NOTE,
} from './PriceFields';

/** "Nueva refacción" / "Editar refacción" (spec 008; design "Editar refacción"; decision 032). */

export const MSG_NAME = `Escribe un nombre de 1 a ${PART_NAME_MAX} caracteres.`;
export const MSG_BRAND = 'Elige una marca.';
export const MSG_PRICE_REQUIRED = 'Escribe el precio de compra y el margen o el precio de venta.';
export const MSG_BRAND_GONE = 'Esa marca ya no existe. Elige otra.';
export const MSG_NOT_FOUND = 'No se encontró esta refacción.';
export const MSG_LOAD_ERROR = 'No se pudo cargar la refacción. Intenta de nuevo.';
export const MSG_SAVED = 'Cambios guardados.';
export const MSG_STATE_ACTIVE = 'Visible en el catálogo público.';
export const MSG_STATE_INACTIVE = 'Desactivada: no aparece en el catálogo público.';

/** Spanish message for a failed save, or null when it went through. */
export function formMessage(r: PartSaveResult): string | null {
  switch (r.kind) {
    case 'ok':
    case 'unauthorized':
      return null;
    case 'invalid_price':
      return PRICE_REASONS[r.reason];
    case 'invalid':
      return MSG_NAME;
    case 'stale':
      return MSG_STALE;
    case 'brand_not_found':
      return MSG_BRAND_GONE;
    default:
      return MSG_SAVE_ERROR;
  }
}

export type RefaccionFormViewProps = {
  part: PanelPart | null;
  history?: AuditEntry[];
  brands: BrandWithCount[];
  name: string;
  brandId: string;
  price: PriceState;
  onNameChange?: (v: string) => void;
  onBrandChange?: (v: string) => void;
  onPriceChange?: (next: PriceState) => void;
  onSubmit?: (e: FormEvent<HTMLFormElement>) => void;
  confirming?: boolean;
  onAskDeactivate?: () => void;
  onConfirmDeactivate?: () => void;
  onReactivate?: () => void;
  onCancelConfirm?: () => void;
  message?: string | null;
  notice?: string | null;
  loadMessage?: string | null;
  busy?: boolean;
};

/** The content of the screen, without data fetching (tested with renderToStaticMarkup). */
export function RefaccionFormView({
  part,
  history = [],
  brands,
  name,
  brandId,
  price,
  onNameChange,
  onBrandChange,
  onPriceChange,
  onSubmit,
  confirming = false,
  onAskDeactivate,
  onConfirmDeactivate,
  onReactivate,
  onCancelConfirm,
  message = null,
  notice = null,
  loadMessage = null,
  busy = false,
}: RefaccionFormViewProps) {
  const crumb = (
    <nav aria-label="Ruta" className="panel-crumb">
      <a href="/admin/refacciones" className="panel-crumb-link">
        <IconBack size={18} />
        Refacciones
      </a>
    </nav>
  );
  if (loadMessage) {
    return (
      <>
        {crumb}
        <h1>Editar refacción</h1>
        <p role="alert" className="panel-error">
          {loadMessage}
        </p>
      </>
    );
  }
  return (
    <>
      {crumb}
      <div className="panel-head">
        <div className="panel-head-text">
          <h1>{part ? 'Editar refacción' : 'Nueva refacción'}</h1>
          {part ? (
            <p className="panel-lead">{part.active ? MSG_STATE_ACTIVE : MSG_STATE_INACTIVE}</p>
          ) : null}
        </div>
      </div>
      <form className="part-form" onSubmit={onSubmit} noValidate>
        <div className="part-columns">
          <section className="panel-card part-section" aria-labelledby="part-general-title">
            <h2 id="part-general-title">Datos de la pieza</h2>
            <div className="panel-fields">
              <div className="panel-field panel-field-full">
                <label htmlFor="part-name">Nombre</label>
                <input
                  id="part-name"
                  maxLength={PART_NAME_MAX}
                  value={name}
                  onChange={(e) => onNameChange?.(e.target.value)}
                />
              </div>
              <div className="panel-field panel-field-full">
                <label htmlFor="part-brand">Marca</label>
                <select
                  id="part-brand"
                  value={brandId}
                  onChange={(e) => onBrandChange?.(e.target.value)}
                >
                  {brandId === '' ? <option value="">Elige una marca</option> : null}
                  {brands.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
                <a href="/admin/marcas">Administrar marcas</a>
              </div>
            </div>
            {part ? (
              <div className="part-state">
                {part.active ? (
                  confirming ? (
                    <>
                      <span className="panel-note">
                        ¿Desactivar «{part.name}»? Sale del catálogo público; puedes reactivarla
                        después.
                      </span>
                      <button type="button" className="btn btn-secondary" onClick={onCancelConfirm}>
                        Cancelar
                      </button>
                      <button
                        type="button"
                        className="btn btn-danger"
                        disabled={busy}
                        onClick={onConfirmDeactivate}
                      >
                        Sí, desactivar
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      className="btn btn-danger"
                      disabled={busy}
                      onClick={onAskDeactivate}
                    >
                      <IconEyeOff size={18} />
                      Desactivar refacción
                    </button>
                  )
                ) : (
                  <button
                    type="button"
                    className="btn btn-secondary"
                    disabled={busy}
                    onClick={onReactivate}
                  >
                    <IconUndo size={18} />
                    Reactivar refacción
                  </button>
                )}
              </div>
            ) : null}
          </section>

          <section className="panel-card part-section" aria-labelledby="part-price-title">
            <h2 id="part-price-title">Precio</h2>
            <PriceFields idPrefix="part" state={price} onChange={onPriceChange} />
            <p className="panel-note">{ROUNDING_NOTE}</p>
            {part ? (
              <section className="part-history" aria-labelledby="part-history-title">
                <h3 id="part-history-title">Cambios anteriores</h3>
                {history.length > 0 ? (
                  <ul className="panel-rows">
                    {history.map((e) => (
                      <Entry key={e.id} entry={e} />
                    ))}
                  </ul>
                ) : (
                  <p className="panel-note">Todavía no hay cambios registrados.</p>
                )}
              </section>
            ) : null}
          </section>
        </div>

        {message ? (
          <p role="alert" className="panel-error">
            {message}
          </p>
        ) : null}
        {notice ? (
          <p role="status" className="part-notice">
            {notice}
          </p>
        ) : null}

        <div className="part-actions">
          <a href="/admin/refacciones" className="btn btn-secondary">
            Cancelar
          </a>
          <button type="submit" className="btn btn-primary" disabled={busy}>
            <IconCheck size={18} />
            Guardar cambios
          </button>
        </div>
      </form>
    </>
  );
}

export function RefaccionForm({ id }: { id?: string }) {
  const [session, setSession] = useState<SessionInfo | null>(null);
  const [brands, setBrands] = useState<BrandWithCount[]>([]);
  const [part, setPart] = useState<PanelPart | null>(null);
  const [history, setHistory] = useState<AuditEntry[]>([]);
  const [name, setName] = useState('');
  const [brandId, setBrandId] = useState('');
  const [price, setPrice] = useState<PriceState>(EMPTY_PRICE);
  const [message, setMessage] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [loadMessage, setLoadMessage] = useState<string | null>(null);
  const [ready, setReady] = useState(id === undefined);
  const [confirming, setConfirming] = useState(false);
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

  function fill(p: PanelPart) {
    setPart(p);
    setName(p.name);
    setBrandId(p.brandId);
    setPrice(priceStateOf(p));
  }

  async function loadPart(partId: string, refill: boolean) {
    const r = await fetchPart(partId);
    if (r.kind === 'unauthorized') return navigate('/admin/login');
    if (r.kind === 'not_found') return setLoadMessage(MSG_NOT_FOUND);
    if (r.kind === 'error') return setLoadMessage(MSG_LOAD_ERROR);
    if (refill) fill(r.detail.part);
    else setPart(r.detail.part);
    setHistory(r.detail.history);
    setReady(true);
  }

  // biome-ignore lint/correctness/useExhaustiveDependencies: load once the session is known
  useEffect(() => {
    if (!session) return;
    fetchBrands().then((r) => {
      if (r.kind === 'ok') setBrands(r.brands);
    });
    if (id) loadPart(id, true);
  }, [session]);

  /** Common outcome: true when it went through. */
  function handle(r: PartSaveResult): r is Extract<PartSaveResult, { kind: 'ok' }> {
    if (r.kind === 'unauthorized') {
      navigate('/admin/login');
      return false;
    }
    if (r.kind === 'ok') return true;
    setMessage(formMessage(r));
    return false;
  }

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    setMessage(null);
    setNotice(null);
    const tidy = tidyPartName(name);
    if (tidy === '' || tidy.length > PART_NAME_MAX) return setMessage(MSG_NAME);
    if (brandId === '') return setMessage(MSG_BRAND);
    const view = priceView(price);
    if (view.error) return setMessage(view.error);

    if (!part) {
      if (!view.payload) return setMessage(MSG_PRICE_REQUIRED);
      const body: CreatePartBody = { name: tidy, brandId, ...view.payload };
      setBusy(true);
      const r = await createPart(body);
      setBusy(false);
      if (handle(r)) navigate('/admin/refacciones');
      return;
    }

    // Edit: only what changed, with the stamp the admin saw.
    const body: UpdatePartBody = {
      expectedUpdatedAt: part.updatedAt,
      ...(tidy !== part.name ? { name: tidy } : {}),
      ...(brandId !== part.brandId ? { brandId } : {}),
      ...(view.payload ? { price: view.payload } : {}),
    };
    if (body.name === undefined && body.brandId === undefined && body.price === undefined) {
      return navigate('/admin/refacciones');
    }
    setBusy(true);
    const r = await updatePart(part.id, body);
    setBusy(false);
    if (handle(r)) {
      fill(r.part);
      setNotice(MSG_SAVED);
      await loadPart(part.id, false);
    }
  }

  async function setActive(active: boolean) {
    if (busy || !part) return;
    setMessage(null);
    setNotice(null);
    setBusy(true);
    const r = await setPartActive(part.id, active, part.updatedAt);
    setBusy(false);
    setConfirming(false);
    if (handle(r)) {
      setPart(r.part);
      await loadPart(part.id, false);
    } else if (r.kind === 'already') {
      await loadPart(part.id, false);
    }
  }

  async function onLogout() {
    await logout();
    navigate('/admin/login');
  }

  if (!session) return <p className="admin-loading">Cargando…</p>;
  return (
    <AdminShell email={session.email} onLogout={onLogout} current="refacciones">
      {ready || loadMessage ? (
        <RefaccionFormView
          part={part}
          history={history}
          brands={brands}
          name={name}
          brandId={brandId}
          price={price}
          onNameChange={setName}
          onBrandChange={setBrandId}
          onPriceChange={setPrice}
          onSubmit={onSubmit}
          confirming={confirming}
          onAskDeactivate={() => setConfirming(true)}
          onConfirmDeactivate={() => setActive(false)}
          onReactivate={() => setActive(true)}
          onCancelConfirm={() => setConfirming(false)}
          message={message}
          notice={notice}
          loadMessage={loadMessage}
          busy={busy}
        />
      ) : (
        <p className="admin-loading">Cargando…</p>
      )}
    </AdminShell>
  );
}
