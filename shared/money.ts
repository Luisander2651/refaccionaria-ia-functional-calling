/**
 * Pesos and percentages as the admin types and reads them (spec 008). Parsing returns integer
 * cents or integer hundredths of a percent, never floats; anything ambiguous is refused (null).
 * The server never trusts these: it gets integers and recalculates with `shared/pricing.ts`.
 */

/** "1,237.50", "1237.5", "$1237", " $ 1,237 " → 123750. More than two decimals, negatives,
 *  misplaced commas or text → null. */
export function parsePesos(text: string): number | null {
  const t = text.replace(/\s+/g, '').replace(/^\$/, '');
  const m = /^(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))?$/.exec(t);
  if (!m) return null;
  const whole = Number((m[1] as string).replace(/,/g, ''));
  const frac = Number(((m[2] ?? '') + '00').slice(0, 2));
  const cents = whole * 100 + frac;
  return Number.isSafeInteger(cents) ? cents : null;
}

/** 123750 → "$1,237.50". */
export function formatPesos(cents: number): string {
  const sign = cents < 0 ? '-' : '';
  const abs = Math.abs(cents);
  const whole = Math.floor(abs / 100)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return `${sign}$${whole}.${String(abs % 100).padStart(2, '0')}`;
}

/** "35.5", "35.5 %", "35.5%", "35" → 3550 / 3500. More than two decimals, negatives or text →
 *  null. */
export function parsePercent(text: string): number | null {
  const t = text.replace(/\s+/g, '').replace(/%$/, '');
  const m = /^(\d+)(?:\.(\d{1,2}))?$/.exec(t);
  if (!m) return null;
  const bp = Number(m[1]) * 100 + Number(((m[2] ?? '') + '00').slice(0, 2));
  return Number.isSafeInteger(bp) ? bp : null;
}

/** 3550 → "35.5 %", 3500 → "35 %", 3743 → "37.43 %". */
export function formatPercent(bp: number): string {
  const whole = Math.trunc(bp / 100);
  const frac = Math.abs(bp % 100);
  const decimals = frac === 0 ? '' : `.${String(frac).padStart(2, '0').replace(/0$/, '')}`;
  return `${whole}${decimals} %`;
}
