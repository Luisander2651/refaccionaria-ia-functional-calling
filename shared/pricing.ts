/**
 * Price rules (spec 006; decisions 004, 011, 012, 018 and 031). The ONE place where prices are
 * calculated: specs 008, 014 and 019 call these functions and never do price arithmetic of their
 * own; the model never does any. The server recalculates with them on every write; the panel
 * may import them to preview the same result.
 *
 * Money is integer cents; margins and percentages are integer hundredths of a percent
 * (35.5 % → 3550). Divisions go through BigInt, so there is no floating-point rounding.
 */

export const MIN_PRICE_CENTS = 1;
export const MAX_PRICE_CENTS = 100_000_000; // $1,000,000.00
export const MAX_MARGIN_BP = 100_000; // 1,000 %
export const MIN_PERCENT_BP = -9_000; // −90 %
export const MAX_PERCENT_BP = 100_000; // +1,000 %
/** Sell prices from a margin or a percentage are rounded up to a multiple of $5 (decision 011). */
export const SELL_STEP_CENTS = 500;

export type Price = { buyCents: number; marginBp: number; sellCents: number };

export type PriceError =
  | 'not_integer'
  | 'buy_out_of_range'
  | 'sell_out_of_range'
  | 'margin_out_of_range'
  | 'sell_below_buy'
  | 'percent_out_of_range'
  | 'margin_or_sell_required';

export type PriceResult = { ok: true; price: Price } | { ok: false; reason: PriceError };

const ONE = 10_000n; // 100 % in hundredths of a percent

function ceilDiv(n: bigint, d: bigint): bigint {
  return n >= 0n ? (n + d - 1n) / d : n / d;
}

/** n / d rounded to the nearest integer, halves up (n ≥ 0, d > 0). */
function roundHalfUp(n: bigint, d: bigint): bigint {
  return (2n * n + d) / (2n * d);
}

/**
 * Markup on cost, rounded up to the next $5 (decision 011): ceil(buy × (1 + margin) / 500) × 500.
 * $1,237.00 at 35 % → $1,669.95 → $1,670.00. Raw: no range checks (see `priceFromInput`).
 */
export function sellFromMargin(buyCents: number, marginBp: number): number {
  const exact = BigInt(buyCents) * (ONE + BigInt(marginBp));
  const step = ONE * BigInt(SELL_STEP_CENTS);
  return Number(ceilDiv(exact, step) * BigInt(SELL_STEP_CENTS));
}

/**
 * Margin derived from a sell price (decision 012): (sell − buy) / buy, in hundredths of a
 * percent, halves up. $1,237 and $1,700 → 3743 (37.43 %). Raw: needs buy > 0 and sell ≥ buy.
 */
export function marginFromSell(buyCents: number, sellCents: number): number {
  return Number(roundHalfUp((BigInt(sellCents) - BigInt(buyCents)) * ONE, BigInt(buyCents)));
}

/** A sell price acceptable for a part: more than zero and not below the buy price. */
export function validSellPrice(buyCents: number, sellCents: number): boolean {
  return Number.isSafeInteger(sellCents) && sellCents > 0 && sellCents >= buyCents;
}

const inPriceRange = (cents: number) => cents >= MIN_PRICE_CENTS && cents <= MAX_PRICE_CENTS;

/** Checks a full price against every limit (decision 031). */
export function checkPrice(price: Price): PriceResult {
  const { buyCents, marginBp, sellCents } = price;
  if (![buyCents, marginBp, sellCents].every(Number.isSafeInteger)) {
    return { ok: false, reason: 'not_integer' };
  }
  if (!inPriceRange(buyCents)) return { ok: false, reason: 'buy_out_of_range' };
  if (!inPriceRange(sellCents)) return { ok: false, reason: 'sell_out_of_range' };
  if (sellCents < buyCents) return { ok: false, reason: 'sell_below_buy' };
  if (marginBp < 0 || marginBp > MAX_MARGIN_BP) return { ok: false, reason: 'margin_out_of_range' };
  return { ok: true, price };
}

/**
 * From the part form or a new-product approval (decisions 006 and 012): the buy price and
 * EITHER the margin (the sell price is calculated, rounded up to $5) OR the sell price (kept as
 * typed; the margin is derived). Both or neither: refused.
 */
export function priceFromInput(input: {
  buyCents: number;
  marginBp?: number;
  sellCents?: number;
}): PriceResult {
  const { buyCents, marginBp, sellCents } = input;
  if ((marginBp === undefined) === (sellCents === undefined)) {
    return { ok: false, reason: 'margin_or_sell_required' };
  }
  if (!Number.isSafeInteger(buyCents)) return { ok: false, reason: 'not_integer' };
  if (!inPriceRange(buyCents)) return { ok: false, reason: 'buy_out_of_range' };
  if (marginBp !== undefined) {
    if (!Number.isSafeInteger(marginBp)) return { ok: false, reason: 'not_integer' };
    if (marginBp < 0 || marginBp > MAX_MARGIN_BP)
      return { ok: false, reason: 'margin_out_of_range' };
    return checkPrice({ buyCents, marginBp, sellCents: sellFromMargin(buyCents, marginBp) });
  }
  const sell = sellCents as number;
  if (!Number.isSafeInteger(sell)) return { ok: false, reason: 'not_integer' };
  if (!inPriceRange(sell)) return { ok: false, reason: 'sell_out_of_range' };
  if (sell < buyCents) return { ok: false, reason: 'sell_below_buy' };
  return checkPrice({ buyCents, marginBp: marginFromSell(buyCents, sell), sellCents: sell });
}

export type PriceChange =
  | { field: 'buy' | 'sell'; percentBp: number }
  | { field: 'buy' | 'sell'; valueCents: number };

/**
 * A price change over a part's current price (decision 018):
 * - buy by percentage: rounded to the cent, halves up; buy by value: as given. Either way the
 *   sell price is recalculated from the part's margin (rounded up to $5) and the margin stays.
 * - sell by percentage: rounded up to the next $5; sell by value: as given. Either way the
 *   buy price stays and the margin is derived.
 */
export function changePrice(current: Price, change: PriceChange): PriceResult {
  let next: number;
  if ('percentBp' in change) {
    const p = change.percentBp;
    if (!Number.isSafeInteger(p)) return { ok: false, reason: 'not_integer' };
    if (p < MIN_PERCENT_BP || p > MAX_PERCENT_BP)
      return { ok: false, reason: 'percent_out_of_range' };
    const base = BigInt(change.field === 'buy' ? current.buyCents : current.sellCents);
    const scaled = base * (ONE + BigInt(p));
    next =
      change.field === 'buy'
        ? Number(roundHalfUp(scaled, ONE))
        : Number(ceilDiv(scaled, ONE * BigInt(SELL_STEP_CENTS)) * BigInt(SELL_STEP_CENTS));
  } else {
    next = change.valueCents;
    if (!Number.isSafeInteger(next)) return { ok: false, reason: 'not_integer' };
  }

  if (change.field === 'buy') {
    if (!inPriceRange(next)) return { ok: false, reason: 'buy_out_of_range' };
    return checkPrice({
      buyCents: next,
      marginBp: current.marginBp,
      sellCents: sellFromMargin(next, current.marginBp),
    });
  }
  if (!inPriceRange(next)) return { ok: false, reason: 'sell_out_of_range' };
  if (next < current.buyCents) return { ok: false, reason: 'sell_below_buy' };
  return checkPrice({
    buyCents: current.buyCents,
    marginBp: marginFromSell(current.buyCents, next),
    sellCents: next,
  });
}
