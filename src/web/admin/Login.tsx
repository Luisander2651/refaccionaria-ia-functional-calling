import { type FormEvent, type ReactNode, useState } from 'react';
import { LOCK_MINUTES } from '../../../shared/auth';
import { login } from '../api/auth';
import './admin.css';
import { navigate } from './navigate';
import { Seal } from './Seal';

export function attemptsMessage(remaining: number): string | null {
  if (remaining <= 0) return null;
  const noun = remaining === 1 ? 'intento' : 'intentos';
  return `Te quedan ${remaining} ${noun} antes de un bloqueo de ${LOCK_MINUTES} minutos.`;
}

export function lockMessage(retryAt: Date): string {
  const hh = String(retryAt.getHours()).padStart(2, '0');
  const mm = String(retryAt.getMinutes()).padStart(2, '0');
  return `Hubo demasiados intentos fallidos. Podrás intentar de nuevo a las ${hh}:${mm}.`;
}

export const GENERIC_ERROR = 'No se pudo iniciar sesión. Intenta de nuevo.';

/** Request rate limit (spec 003, decision 026): not the lockout, so no minutes and no time. */
export const RATE_LIMITED_TITLE = 'Demasiados intentos seguidos.';
export const RATE_LIMITED_TEXT = 'Espera un minuto y vuelve a intentarlo.';

export type LoginView =
  | { kind: 'idle' }
  | { kind: 'invalid'; remainingAttempts: number }
  | { kind: 'locked'; retryAt: Date }
  | { kind: 'rate_limited' }
  | { kind: 'error' };

/** Brand tag on the login: the design says "Gutiérrez"; Mario asked for the full name (decision 023). */
export const BRAND = 'Refaccionaria Gutiérrez';

/** Decorative 24×24 stroke icon from the design; hidden from screen readers. */
function Icon({
  stroke,
  size = 20,
  strokeWidth = 2,
  children,
}: {
  stroke: string;
  size?: number;
  strokeWidth?: number;
  children: ReactNode;
}) {
  return (
    <svg
      aria-hidden="true"
      className="auth-icon"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={stroke}
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {children}
    </svg>
  );
}

function EyeIcon({ open }: { open: boolean }) {
  return (
    <Icon stroke="currentColor">
      <path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z" />
      <circle cx="12" cy="12" r="3" />
      {open ? null : <path d="M4 4l16 16" />}
    </Icon>
  );
}

function LockIcon({ color, size = 20 }: { color: string; size?: number }) {
  return (
    <Icon size={size} stroke={color}>
      <rect x="5" y="11" width="14" height="10" rx="2" />
      <path d="M8 11V8a4 4 0 018 0v3" />
    </Icon>
  );
}

export function LoginForm({
  view = { kind: 'idle' },
  sending = false,
  onSubmit,
}: {
  view?: LoginView;
  sending?: boolean;
  onSubmit?: (e: FormEvent<HTMLFormElement>) => void;
}) {
  const [showPassword, setShowPassword] = useState(false);
  const extra = view.kind === 'invalid' ? attemptsMessage(view.remainingAttempts) : null;
  return (
    <div className="auth-page">
      <svg aria-hidden="true" className="auth-grain">
        <filter id="grano">
          <feTurbulence
            type="fractalNoise"
            baseFrequency="0.85"
            numOctaves="2"
            stitchTiles="stitch"
          />
          <feColorMatrix values="0 0 0 0 0.45  0 0 0 0 0.35  0 0 0 0 0.1  0 0 0 0.35 0" />
        </filter>
        <rect width="100%" height="100%" filter="url(#grano)" />
      </svg>
      <main className="auth-main">
        <div className="auth-seal-wrap">
          <Seal />
        </div>
        <div className="auth-column">
          <section className="auth-card">
            <div className="auth-head">
              <span className="auth-brand">{BRAND}</span>
              <h1 className="auth-title">Acceso al panel</h1>
              <p className="auth-subtitle">
                Entra al panel para mantener al día el catálogo de refacciones.
              </p>
            </div>
            {view.kind === 'invalid' && (
              <div role="alert" className="auth-box auth-box-error">
                <Icon stroke="#C8102E">
                  <path d="M12 3l10 18H2z" />
                  <path d="M12 10v5M12 18h.01" />
                </Icon>
                <span>
                  <strong>Correo o contraseña incorrectos.</strong>
                  {extra ? ` ${extra}` : null}
                </span>
              </div>
            )}
            {view.kind === 'locked' && (
              <div role="alert" className="auth-box auth-box-warning">
                <LockIcon color="#7A4E00" />
                <span>
                  <strong>Acceso bloqueado por {LOCK_MINUTES} minutos.</strong>{' '}
                  {lockMessage(view.retryAt)}
                </span>
              </div>
            )}
            {view.kind === 'rate_limited' && (
              <div role="alert" className="auth-box auth-box-warning">
                <LockIcon color="#7A4E00" />
                <span>
                  <strong>{RATE_LIMITED_TITLE}</strong> {RATE_LIMITED_TEXT}
                </span>
              </div>
            )}
            {view.kind === 'error' && (
              <div role="alert" className="auth-box auth-box-error">
                <Icon stroke="#C8102E">
                  <path d="M12 3l10 18H2z" />
                  <path d="M12 10v5M12 18h.01" />
                </Icon>
                <span>{GENERIC_ERROR}</span>
              </div>
            )}
            <form className="auth-form" onSubmit={onSubmit}>
              <div className="auth-field">
                <label htmlFor="correo">Correo</label>
                <input
                  id="correo"
                  name="email"
                  type="email"
                  placeholder="tu@correo.com"
                  autoComplete="username"
                  required
                />
              </div>
              <div className="auth-field">
                <label htmlFor="pass">Contraseña</label>
                <div className="auth-password">
                  <input
                    id="pass"
                    name="password"
                    type={showPassword ? 'text' : 'password'}
                    placeholder="Tu contraseña"
                    autoComplete="current-password"
                    required
                  />
                  <button
                    type="button"
                    className="auth-reveal"
                    aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                    aria-pressed={showPassword}
                    onClick={() => setShowPassword((v) => !v)}
                  >
                    <EyeIcon open={!showPassword} />
                  </button>
                </div>
              </div>
              <button type="submit" className="auth-submit" disabled={sending}>
                Entrar al panel
                <Icon stroke="#FFFFFF" strokeWidth={2.5}>
                  <path d="M9 6l6 6-6 6" />
                </Icon>
              </button>
            </form>
            <p className="auth-note">
              <LockIcon color="#5C5346" size={16} />
              <span>
                Tu sesión se cierra sola tras un rato sin uso. ¿Olvidaste tu contraseña? Por ahora
                la restablece el administrador desde la consola.
              </span>
            </p>
          </section>
          <a className="auth-back" href="/">
            <Icon size={18} stroke="currentColor">
              <path d="M15 6l-6 6 6 6" />
            </Icon>
            Volver al catálogo
          </a>
        </div>
      </main>
      <div aria-hidden="true" className="auth-cloth" />
    </div>
  );
}

export function Login() {
  const [view, setView] = useState<LoginView>({ kind: 'idle' });
  const [sending, setSending] = useState(false);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (sending) return;
    const data = new FormData(e.currentTarget);
    setSending(true);
    const result = await login(String(data.get('email') ?? ''), String(data.get('password') ?? ''));
    if (result.kind === 'ok') {
      navigate('/admin');
      return;
    }
    setSending(false);
    setView(
      result.kind === 'invalid'
        ? { kind: 'invalid', remainingAttempts: result.remainingAttempts }
        : result,
    );
  }

  return <LoginForm view={view} sending={sending} onSubmit={onSubmit} />;
}
