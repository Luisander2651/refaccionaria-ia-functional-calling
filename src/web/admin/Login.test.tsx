import { describe, expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { AdminShell } from './AdminHome';
import { attemptsMessage, LoginForm, lockMessage } from './Login';

describe('messages', () => {
  test('attemptsMessage plural, singular and zero', () => {
    expect(attemptsMessage(2)).toBe('Te quedan 2 intentos antes de un bloqueo de 15 minutos.');
    expect(attemptsMessage(1)).toBe('Te quedan 1 intento antes de un bloqueo de 15 minutos.');
    expect(attemptsMessage(0)).toBeNull();
  });
  test('lockMessage uses local HH:MM, 24 h', () => {
    expect(lockMessage(new Date(2026, 0, 1, 9, 5))).toBe(
      'Hubo demasiados intentos fallidos. Podrás intentar de nuevo a las 09:05.',
    );
    expect(lockMessage(new Date(2026, 0, 1, 18, 30))).toContain('18:30');
  });
});

describe('render', () => {
  const html = renderToStaticMarkup(<LoginForm />);
  test('static texts', () => {
    for (const t of [
      '>Gutiérrez<',
      '¡Qué gusto verte!',
      'Entra al panel para mantener al día el catálogo.',
      'Correo',
      'Contraseña',
      'placeholder="tu@correo.com"',
      'placeholder="Tu contraseña"',
      'aria-label="Mostrar contraseña"',
      'Entrar al panel',
      'Tu sesión se cierra sola tras un rato sin uso. ¿Olvidaste tu contraseña? Por ahora',
      'la restablece el administrador desde la consola.',
      'Volver al catálogo',
      'aria-label="Sello: Por su color y sabor, siempre será la mejor"',
      'POR SU COLOR Y SABOR',
      'SIEMPRE SERÁ LA MEJOR',
    ]) {
      expect(html).toContain(t);
    }
    // Spec 022 CA-6 (decision 034): the v2 words replace those of decision 023.
    expect(html).not.toContain('Acceso al panel');
    expect(html).not.toContain('Refaccionaria');
    expect(html).toContain('class="panel-logo"');
    expect(html).toContain('class="btn btn-primary auth-submit"');
    expect(html).not.toContain(' style=');
    expect(html).toContain('type="password"');
    // react-dom/server in this runtime prints the attribute in camelCase.
    expect(html.toLowerCase()).toContain('autocomplete="username"');
    expect(html.toLowerCase()).toContain('autocomplete="current-password"');
  });
  test('error, lockout and generic boxes', () => {
    const inv = renderToStaticMarkup(
      <LoginForm view={{ kind: 'invalid', remainingAttempts: 1 }} />,
    );
    expect(inv).toContain('Correo o contraseña incorrectos.');
    expect(inv).toContain('Te quedan 1 intento antes');
    const zero = renderToStaticMarkup(
      <LoginForm view={{ kind: 'invalid', remainingAttempts: 0 }} />,
    );
    expect(zero).not.toContain('Te quedan');
    const lock = renderToStaticMarkup(
      <LoginForm view={{ kind: 'locked', retryAt: new Date(2026, 0, 1, 13, 5) }} />,
    );
    expect(lock).toContain('Acceso bloqueado por 15 minutos.');
    expect(lock).toContain('a las 13:05.');
    expect(renderToStaticMarkup(<LoginForm view={{ kind: 'error' }} />)).toContain(
      'No se pudo iniciar sesión. Intenta de nuevo.',
    );
  });
  test('spec 003 CA-7: rate-limited box, apart from the lockout', () => {
    const out = renderToStaticMarkup(<LoginForm view={{ kind: 'rate_limited' }} />);
    expect(out).toContain('Demasiados intentos seguidos.');
    expect(out).toContain('Espera un minuto y vuelve a intentarlo.');
    expect(out).toContain('panel-alert-warning');
    expect(out).not.toContain('Acceso bloqueado');
    expect(out).not.toContain(' style=');
  });
  test('button disabled while sending', () => {
    expect(renderToStaticMarkup(<LoginForm sending />)).toContain('disabled=""');
  });
  test('output is escaped, no inline styles or raw HTML', () => {
    const shell = renderToStaticMarkup(<AdminShell email="a<b>@x.com" />);
    expect(shell).toContain('a&lt;b&gt;@x.com');
    expect(shell).toContain('Cerrar sesión');
    for (const out of [html, shell]) {
      expect(out).not.toContain('dangerouslySetInnerHTML');
      expect(out).not.toContain(' style=');
    }
  });
});

// Spec 026 CA-1 (decision 046): the panel login goes to Refacciones. Login's navigation runs in
// the browser, so this checks the source and the shared constant.
test('CA-1 (spec 026): after login the panel opens on Refacciones', async () => {
  const { PANEL_HOME } = await import('./navigate');
  expect(PANEL_HOME).toBe('/admin/refacciones');
  const source = await Bun.file(new URL('./Login.tsx', import.meta.url)).text();
  expect(source).toContain('navigate(PANEL_HOME)');
  expect(source).not.toContain("navigate('/admin')");
});
