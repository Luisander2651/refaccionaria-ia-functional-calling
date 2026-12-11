import { afterEach, describe, expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import type { ConsentInfo } from '../../../shared/oauth';
import { LoginForm } from '../admin/Login';
import {
  AUTHORIZE_TITLE,
  AuthorizeView,
  decide,
  INVALID_TEXT,
  INVALID_TITLE,
  loadRequest,
} from './Authorize';

// Spec 017 CA-6 (screen): "Conectar Claude Desktop".
const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

function mock(status: number, body?: unknown) {
  const calls: { url: string; init?: RequestInit }[] = [];
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    calls.push({ url, init });
    return new Response(body === undefined ? null : JSON.stringify(body), { status });
  }) as unknown as typeof fetch;
  return calls;
}

const info: ConsentInfo = {
  handle: 'h1',
  clientName: 'Claude',
  redirectHost: 'claude.ai',
  redirectIsLoopback: false,
  scopes: [],
};
const view = (i: ConsentInfo = info, extra: { sending?: boolean; error?: boolean } = {}) =>
  renderToStaticMarkup(<AuthorizeView state={{ kind: 'consent', info: i }} {...extra} />);

describe('no session', () => {
  test('the login card shows with the title "Conectar Claude Desktop"', async () => {
    mock(401, { error: 'unauthorized' });
    expect(await loadRequest('?client_id=a')).toEqual({ kind: 'no_session' });
    const html = renderToStaticMarkup(<LoginForm title={AUTHORIZE_TITLE} />);
    expect(html).toContain('>Conectar Claude Desktop<');
    expect(html).toContain('Entrar al panel');
    expect(html).not.toContain('¡Qué gusto verte!');
  });
});

describe('invalid request', () => {
  test('a 400 or an empty query shows the alert; empty does not call the server', async () => {
    const calls = mock(400, { error: 'invalid_request' });
    expect(await loadRequest('client_id=a')).toEqual({ kind: 'invalid' });
    expect(calls[0]?.url).toBe('/api/oauth/request?client_id=a');
    calls.length = 0;
    expect(await loadRequest('')).toEqual({ kind: 'invalid' });
    expect(calls).toHaveLength(0);
    const html = renderToStaticMarkup(<AuthorizeView state={{ kind: 'invalid' }} />);
    expect(html).toContain('role="alert"');
    expect(html).toContain(`<strong>${INVALID_TITLE}</strong> ${INVALID_TEXT}`);
    expect(html).not.toContain('Permitir');
  });
});

describe('consent card', () => {
  test('texts, client name, host and both buttons', () => {
    const html = view();
    for (const t of [
      '>Conectar Claude Desktop<',
      '<strong>Claude Desktop</strong> quiere conectarse a tu panel.',
      'Buscar refacciones y proponer cambios; nada se aplica sin que lo apruebes en el panel.',
      'Cliente: Claude',
      'Los permisos se envían a claude.ai',
      'class="btn btn-primary"',
      'class="btn btn-secondary"',
      'Permitir',
      'Cancelar',
    ]) {
      expect(html).toContain(t);
    }
    expect(html).not.toContain('programa en esta computadora');
    expect(html).not.toContain('disabled');
  });
  test('the loopback warning shows only for loopback', () => {
    expect(view({ ...info, redirectHost: 'localhost', redirectIsLoopback: true })).toContain(
      'Los permisos van a un programa en esta computadora. Continúa solo si acabas de iniciar la conexión desde ahí.',
    );
  });
  test('client strings are escaped text, never HTML', () => {
    const html = view({ ...info, clientName: '<img src=x onerror=alert(1)>' });
    expect(html).not.toContain('<img');
    expect(html).toContain('&lt;img');
  });
  test('while sending both buttons are disabled; an error shows the generic alert', () => {
    const html = view(info, { sending: true, error: true });
    expect(html.match(/disabled=""/g)).toHaveLength(2);
    expect(html).toContain('No se pudo completar la conexión. Intenta de nuevo.');
  });
});

describe('decisions', () => {
  test('Permitir approves and navigates to redirectTo', async () => {
    const calls = mock(200, { redirectTo: 'https://claude.ai/cb?code=1' });
    const went: string[] = [];
    expect(await decide('approve', info, (u) => went.push(u))).toBeNull();
    expect(calls[0]?.url).toBe('/api/oauth/approve');
    expect(calls[0]?.init?.body).toBe(JSON.stringify({ handle: 'h1' }));
    expect(went).toEqual(['https://claude.ai/cb?code=1']);
  });
  test('Cancelar denies and navigates', async () => {
    const calls = mock(200, { redirectTo: 'https://claude.ai/cb?error=access_denied' });
    const went: string[] = [];
    expect(await decide('deny', info, (u) => went.push(u))).toBeNull();
    expect(calls[0]?.url).toBe('/api/oauth/deny');
    expect(went).toEqual(['https://claude.ai/cb?error=access_denied']);
  });
  test('a 400 shows the invalid alert and other failures a generic error; no navigation', async () => {
    const went: string[] = [];
    mock(400, { error: 'invalid_request' });
    expect(await decide('approve', info, (u) => went.push(u))).toEqual({ kind: 'invalid' });
    mock(500, {});
    expect(await decide('deny', info, (u) => went.push(u))).toEqual({ kind: 'error' });
    expect(went).toHaveLength(0);
  });
});
