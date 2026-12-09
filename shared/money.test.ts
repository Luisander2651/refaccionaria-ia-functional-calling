import { expect, test } from 'bun:test';
import { formatPercent, formatPesos, parsePercent, parsePesos } from './money';

// Spec 008 CA-9.
test('parsePesos', () => {
  for (const t of ['1,237.50', '1237.5', '1237.50', '$1,237.50', ' $ 1,237.50 ']) {
    expect(parsePesos(t)).toBe(123_750);
  }
  expect(parsePesos('$1237')).toBe(123_700);
  expect(parsePesos('0.01')).toBe(1);
  expect(parsePesos('1,000,000')).toBe(100_000_000);
  for (const bad of ['', 'abc', '-5', '1.234', '1,23.00', '12,34', '1.2.3', '$', '1e3', '½']) {
    expect({ bad, v: parsePesos(bad) }).toEqual({ bad, v: null });
  }
});

test('formatPesos', () => {
  expect(formatPesos(123_750)).toBe('$1,237.50');
  expect(formatPesos(500)).toBe('$5.00');
  expect(formatPesos(1)).toBe('$0.01');
  expect(formatPesos(100_000_000)).toBe('$1,000,000.00');
});

test('parsePercent and formatPercent', () => {
  for (const t of ['35.5', '35.5 %', '35.5%', '35.50']) expect(parsePercent(t)).toBe(3550);
  expect(parsePercent('35')).toBe(3500);
  expect(parsePercent('0')).toBe(0);
  for (const bad of ['', '-5', '35.555', 'abc', '%']) {
    expect({ bad, v: parsePercent(bad) }).toEqual({ bad, v: null });
  }
  expect(formatPercent(3550)).toBe('35.5 %');
  expect(formatPercent(3500)).toBe('35 %');
  expect(formatPercent(3743)).toBe('37.43 %');
  expect(formatPercent(5)).toBe('0.05 %');
});
