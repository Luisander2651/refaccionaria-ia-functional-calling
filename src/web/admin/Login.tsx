import { type FormEvent, useState } from 'react';
import { LOCK_MINUTES } from '../../../shared/auth';
import { login } from '../api/auth';
import './admin.css';
import { navigate } from './navigate';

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

export type LoginView =
  | { kind: 'idle' }
  | { kind: 'invalid'; remainingAttempts: number }
  | { kind: 'locked'; retryAt: Date }
  | { kind: 'error' };

export function LoginForm({
  view = { kind: 'idle' },
  sending = false,
  onSubmit,
}: {
  view?: LoginView;
  sending?: boolean;
  onSubmit?: (e: FormEvent<HTMLFormElement>) => void;
}) {
  const extra = view.kind === 'invalid' ? attemptsMessage(view.remainingAttempts) : null;
  return (
    <div className="auth-page">
      <main className="auth-main">
        <div className="auth-wrap">
          <section className="auth-card">
            <div className="auth-head">
              <svg aria-hidden="true" width="64" height="64" viewBox="0 0 48 48">
                <circle cx="24" cy="24" r="23" fill="#C8102E" />
                <circle cx="24" cy="24" r="19.5" fill="#F6D10F" />
                <circle cx="24" cy="24" r="16" fill="#2E7D32" />
                <circle cx="24" cy="24" r="13" fill="#FFFFFF" />
              </svg>
              <h1 className="auth-title">Acceso al panel</h1>
              <p className="auth-subtitle">Solo para administradores del catálogo.</p>
            </div>
            {view.kind === 'invalid' && (
              <div role="alert" className="auth-box auth-box-error">
                <span>
                  <strong>Correo o contraseña incorrectos.</strong>
                  {extra ? ` ${extra}` : null}
                </span>
              </div>
            )}
            {view.kind === 'locked' && (
              <div role="alert" className="auth-box auth-box-warning">
                <span>
                  <strong>Acceso bloqueado por {LOCK_MINUTES} minutos.</strong>{' '}
                  {lockMessage(view.retryAt)}
                </span>
              </div>
            )}
            {view.kind === 'error' && (
              <div role="alert" className="auth-box auth-box-error">
                <span>{GENERIC_ERROR}</span>
              </div>
            )}
            <form className="auth-form" onSubmit={onSubmit}>
              <div className="auth-field">
                <label htmlFor="correo">Correo</label>
                <input id="correo" name="email" type="email" autoComplete="username" required />
              </div>
              <div className="auth-field">
                <label htmlFor="pass">Contraseña</label>
                <input
                  id="pass"
                  name="password"
                  type="password"
                  autoComplete="current-password"
                  required
                />
              </div>
              <button type="submit" className="auth-submit" disabled={sending}>
                Iniciar sesión
              </button>
            </form>
            <p className="auth-note">
              ¿Olvidaste tu contraseña? Por ahora la restablece el administrador desde la consola.
            </p>
          </section>
          <a className="auth-back" href="/">
            Volver al catálogo
          </a>
        </div>
      </main>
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
