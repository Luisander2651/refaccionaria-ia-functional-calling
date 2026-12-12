import { expect, test } from 'bun:test';
import { capitalizeFirst } from './format';

// Spec 028 CA-2.
test('CA-2: capitalizeFirst turns only the first letter to capitals', () => {
  expect(capitalizeFirst('orden del admin en el chat')).toBe('Orden del admin en el chat');
  expect(capitalizeFirst('  ñandú')).toBe('  Ñandú');
  expect(capitalizeFirst('')).toBe('');
  expect(capitalizeFirst('123 piezas')).toBe('123 piezas');
  expect(capitalizeFirst('Ya empieza así')).toBe('Ya empieza así');
  expect(capitalizeFirst('<b>nota</b>')).toBe('<b>nota</b>');
  expect(capitalizeFirst('élite')).toBe('Élite');
});
