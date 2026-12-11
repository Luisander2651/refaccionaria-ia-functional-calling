import { expect, test } from 'bun:test';
import { redirectFor } from './App';

// Spec 026 CA-2 (decision 046): `/admin` only sends to Refacciones.

test('CA-2: /admin and /admin/ go to /admin/refacciones; other paths stay', () => {
  expect(redirectFor('/admin')).toBe('/admin/refacciones');
  expect(redirectFor('/admin/')).toBe('/admin/refacciones');
  for (const path of ['/', '/admin/refacciones', '/admin/marcas', '/admin/login', '/pieza/x']) {
    expect(redirectFor(path)).toBeNull();
  }
});
