import { describe, expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  cameFromCatalog,
  type FichaState,
  FichaView,
  MSG_ERROR_TITLE,
  MSG_NOT_FOUND_BODY,
  MSG_NOT_FOUND_TITLE,
  MSG_RATE_TITLE,
  pageTitle,
} from './Ficha';

// Spec 010: CA-3, CA-4, CA-5 (back link).
const part = {
  id: '00000000-0000-4000-8000-0000000000a1',
  name: 'Rodillo de masa 8"',
  brandName: 'Celorio',
  sellCents: 185000,
};
const html = (state: FichaState) => renderToStaticMarkup(<FichaView state={state} />);

describe('CA-3: the part', () => {
  test('brand badge, name as the one h1, price as $1,850.00; tab title', () => {
    const markup = html({ kind: 'ok', part });
    expect(markup).toContain('<span class="badge pub-ficha-badge">Celorio</span>');
    expect(markup.match(/<h1/g)).toHaveLength(1);
    expect(markup).toContain('<h1 class="pub-ficha-name">Rodillo de masa 8&quot;</h1>');
    expect(markup).toContain('$1,850.00');
    expect(pageTitle(part)).toBe('Rodillo de masa 8" · Gutiérrez');
  });

  test('S-05: a name with HTML shows as text', () => {
    const markup = html({ kind: 'ok', part: { ...part, name: '<b>x</b>', brandName: '<i>y</i>' } });
    expect(markup).toContain('&lt;b&gt;x&lt;/b&gt;');
    expect(markup).toContain('&lt;i&gt;y&lt;/i&gt;');
    expect(markup).not.toContain('<b>');
  });

  test('nothing but brand, name and price (decision 039)', () => {
    const markup = html({ kind: 'ok', part });
    for (const word of ['Código', 'Máquinas', 'Datos', 'Actualizado', 'Copiar', 'Foto']) {
      expect(markup).not.toContain(word);
    }
  });
});

describe('CA-4: not found, error and rate limit', () => {
  test('not found: message with role status and a link to search again', () => {
    const markup = html({ kind: 'not_found' });
    expect(markup).toContain('role="status"');
    expect(markup).toContain(MSG_NOT_FOUND_TITLE);
    expect(markup).toContain(MSG_NOT_FOUND_BODY);
    expect(markup).toMatch(/<a href="\/">Buscar otra pieza<\/a>/);
  });

  test('error: alert with Reintentar', () => {
    const markup = html({ kind: 'error' });
    expect(markup).toContain('role="alert"');
    expect(markup).toContain(MSG_ERROR_TITLE);
    expect(markup).toContain('Reintentar');
  });

  test('429: rate limit alert', () => {
    const markup = html({ kind: 'rate_limited' });
    expect(markup).toContain('role="alert"');
    expect(markup).toContain(MSG_RATE_TITLE);
  });

  test('loading says so, politely', () => {
    expect(html({ kind: 'loading' })).toContain('aria-live="polite"');
  });
});

describe('CA-5: "Buscar otra pieza"', () => {
  const origin = 'https://refacciones.example';

  test('the bar link always points at / (works without script and when opened directly)', () => {
    expect(html({ kind: 'ok', part })).toMatch(/<a class="btn btn-txt btn-sm pub-back" href="\/">/);
  });

  test('goes back in history only when the visitor came from the catalog', () => {
    expect(cameFromCatalog(`${origin}/?q=rodillo&marca=x`, origin)).toBe(true);
    expect(cameFromCatalog(`${origin}/`, origin)).toBe(true);
    expect(cameFromCatalog('', origin)).toBe(false);
    expect(cameFromCatalog(`${origin}/pieza/abc`, origin)).toBe(false);
    expect(cameFromCatalog(`${origin}/admin`, origin)).toBe(false);
    expect(cameFromCatalog('https://otro.example/', origin)).toBe(false);
    expect(cameFromCatalog('not a url', origin)).toBe(false);
  });
});
