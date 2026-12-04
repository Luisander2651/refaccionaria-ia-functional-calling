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
      'Acceso al panel',
      'Solo para administradores del catálogo.',
      'Correo',
      'Contraseña',
      'Iniciar sesión',
      '¿Olvidaste tu contraseña? Por ahora la restablece el administrador desde la consola.',
      'Volver al catálogo',
    ]) {
      expect(html).toContain(t);
    }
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
  test('button disabled while sending', () => {
    expect(renderToStaticMarkup(<LoginForm sending />)).toContain('disabled=""');
  });
  test('output is escaped, no inline styles or raw HTML', () => {
    const shell = renderToStaticMarkup(<AdminShell email="a<b>@x.com" />);
    expect(shell).toContain('a&lt;b&gt;@x.com');
    expect(shell).toContain('Cerrar sesión');
    expect(shell).toContain('Panel de administración');
    expect(shell).toContain('Las secciones del panel llegan en las siguientes versiones.');
    for (const out of [html, shell]) {
      expect(out).not.toContain('dangerouslySetInnerHTML');
      expect(out).not.toContain(' style=');
    }
  });
});
