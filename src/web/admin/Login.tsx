import { type FormEvent, type ReactNode, useState } from 'react';
import { LOCK_MINUTES } from '../../../shared/auth';
import { login } from '../api/auth';
import './admin.css';
import { Logo } from './Icons';
import { navigate, PANEL_HOME } from './navigate';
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

/** The brand and title of design v2 (decision 034, replacing the texts of decision 023). */
export const BRAND = 'Gutiérrez';
export const TITLE = '¡Qué gusto verte!';
export const LEAD = 'Entra al panel para mantener al día el catálogo.';

/** Decorative 24×24 stroke icon from the design; hidden from screen readers. */
function Icon({
  size = 20,
  strokeWidth = 2,
  children,
}: {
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
      stroke="currentColor"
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
    <Icon>
      <path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z" />
      <circle cx="12" cy="12" r="3" />
      {open ? null : <path d="M4 4l16 16" />}
    </Icon>
  );
}

function LockIcon({ size = 20 }: { size?: number }) {
  return (
    <Icon size={size}>
      <rect x="5" y="11" width="14" height="10" rx="2" />
      <path d="M8 11V8a4 4 0 018 0v3" />
    </Icon>
  );
}

/** The public frame of the login (grain, seal, column, back link); the authorize page reuses it. */
export function AuthShell({ children }: { children: ReactNode }) {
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
          <feColorMatrix values="0 0 0 0 0.35  0 0 0 0 0.32  0 0 0 0 0.28  0 0 0 0.28 0" />
        </filter>
        <rect width="100%" height="100%" filter="url(#grano)" />
      </svg>
      <main className="auth-main">
        <div className="auth-seal-wrap">
          <Seal />
        </div>
        <div className="auth-column">
          {children}
          <a className="auth-back" href="/">
            <Icon size={18}>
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

export function LoginForm({
  view = { kind: 'idle' },
  sending = false,
  title = TITLE,
  onSubmit,
}: {
  view?: LoginView;
  /** The authorize page shows "Conectar Claude Desktop" here (spec 017). */
  title?: string;
  sending?: boolean;
  onSubmit?: (e: FormEvent<HTMLFormElement>) => void;
}) {
  const [showPassword, setShowPassword] = useState(false);
  const extra = view.kind === 'invalid' ? attemptsMessage(view.remainingAttempts) : null;
  return (
    <AuthShell>
      <section className="auth-card">
        <div className="auth-brand">
          <Logo size={40} onLight />
          <span className="auth-brand-name">{BRAND}</span>
        </div>
        <div className="auth-head">
          <h1 className="auth-title">{title}</h1>
          <p className="auth-subtitle">{LEAD}</p>
        </div>
        {view.kind === 'invalid' && (
          <div role="alert" className="panel-alert panel-alert-error auth-alert-error">
            <Icon>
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
          <div role="alert" className="panel-alert panel-alert-warning auth-alert-warning">
            <LockIcon />
            <span>
              <strong>Acceso bloqueado por {LOCK_MINUTES} minutos.</strong>{' '}
              {lockMessage(view.retryAt)}
            </span>
          </div>
        )}
        {view.kind === 'rate_limited' && (
          <div role="alert" className="panel-alert panel-alert-warning auth-alert-warning">
            <LockIcon />
            <span>
              <strong>{RATE_LIMITED_TITLE}</strong> {RATE_LIMITED_TEXT}
            </span>
          </div>
        )}
        {view.kind === 'error' && (
          <div role="alert" className="panel-alert panel-alert-error auth-alert-error">
            <Icon>
              <path d="M12 3l10 18H2z" />
              <path d="M12 10v5M12 18h.01" />
            </Icon>
            <span>{GENERIC_ERROR}</span>
          </div>
        )}
        <form className="auth-form" onSubmit={onSubmit}>
          <div className="panel-field">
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
          <div className="panel-field">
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
                className="icon-btn"
                aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                aria-pressed={showPassword}
                onClick={() => setShowPassword((v) => !v)}
              >
                <EyeIcon open={!showPassword} />
              </button>
            </div>
          </div>
          <button type="submit" className="btn btn-primary auth-submit" disabled={sending}>
            Entrar al panel
          </button>
        </form>
        <p className="auth-note">
          <LockIcon size={16} />
          <span>
            Tu sesión se cierra sola tras un rato sin uso. ¿Olvidaste tu contraseña? Por ahora la
            restablece el administrador desde la consola.
          </span>
        </p>
      </section>
    </AuthShell>
  );
}

export function Login({
  title = TITLE,
  onSuccess,
}: {
  title?: string;
  /** Runs after a successful login instead of going to `/admin` (spec 017). */
  onSuccess?: () => void;
} = {}) {
  const [view, setView] = useState<LoginView>({ kind: 'idle' });
  const [sending, setSending] = useState(false);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (sending) return;
    const data = new FormData(e.currentTarget);
    setSending(true);
    const result = await login(String(data.get('email') ?? ''), String(data.get('password') ?? ''));
    if (result.kind === 'ok') {
      if (onSuccess) onSuccess();
      else navigate(PANEL_HOME);
      return;
    }
    setSending(false);
    setView(
      result.kind === 'invalid'
        ? { kind: 'invalid', remainingAttempts: result.remainingAttempts }
        : result,
    );
  }

  return <LoginForm view={view} sending={sending} title={title} onSubmit={onSubmit} />;
}
