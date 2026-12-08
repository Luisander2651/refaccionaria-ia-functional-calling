import { describe, expect, test } from 'bun:test';
import {
  changePrice,
  MAX_PRICE_CENTS,
  marginFromSell,
  type Price,
  priceFromInput,
  sellFromMargin,
  validSellPrice,
} from './pricing';

// Spec 006 (decisions 011, 012, 018, 031). Cents and hundredths of a percent.

describe('CA-2: sell from margin, rounded up to the next $5', () => {
  test('examples', () => {
    expect(sellFromMargin(123_700, 3500)).toBe(167_000); // $1,669.95 → $1,670.00
    expect(sellFromMargin(100_000, 5000)).toBe(150_000); // already a multiple of $5
    expect(sellFromMargin(1, 0)).toBe(500); // $0.01 → $5.00
    expect(sellFromMargin(99_999, 1)).toBe(100_500); // $1,000.09 → $1,005.00
    expect(sellFromMargin(100_000, 0)).toBe(100_000);
  });
});

describe('CA-3: margin from sell, two decimals, halves up', () => {
  test('examples', () => {
    expect(marginFromSell(123_700, 170_000)).toBe(3743); // 37.43 %
    expect(marginFromSell(800, 801)).toBe(13); // 12.5 hundredths → 13 (half up)
    expect(marginFromSell(800, 800)).toBe(0);
    expect(marginFromSell(100, 200)).toBe(10_000);
  });
});

describe('CA-4: from the form', () => {
  test('margin → sell calculated; sell → kept, margin derived', () => {
    expect(priceFromInput({ buyCents: 123_700, marginBp: 3500 })).toEqual({
      ok: true,
      price: { buyCents: 123_700, marginBp: 3500, sellCents: 167_000 },
    });
    expect(priceFromInput({ buyCents: 123_700, sellCents: 170_000 })).toEqual({
      ok: true,
      price: { buyCents: 123_700, marginBp: 3743, sellCents: 170_000 },
    });
  });
  test('both or neither are refused', () => {
    expect(priceFromInput({ buyCents: 100 })).toEqual({
      ok: false,
      reason: 'margin_or_sell_required',
    });
    expect(priceFromInput({ buyCents: 100, marginBp: 10, sellCents: 200 })).toEqual({
      ok: false,
      reason: 'margin_or_sell_required',
    });
  });
});

const part: Price = { buyCents: 123_700, marginBp: 3500, sellCents: 167_000 };

describe('CA-5: change by percentage', () => {
  test('buy +10 %: rounded to the cent; sell from the margin', () => {
    expect(changePrice(part, { field: 'buy', percentBp: 1000 })).toEqual({
      ok: true,
      price: { buyCents: 136_070, marginBp: 3500, sellCents: 184_000 },
    });
  });
  test('buy by a percentage rounds halves up', () => {
    // 1.5 cents → 2 cents
    const r = changePrice(
      { buyCents: 1, marginBp: 0, sellCents: 500 },
      { field: 'buy', percentBp: 5000 },
    );
    expect(r.ok && r.price.buyCents).toBe(2);
  });
  test('sell +10 %: rounded up to $5; margin derived', () => {
    expect(changePrice(part, { field: 'sell', percentBp: 1000 })).toEqual({
      ok: true,
      price: { buyCents: 123_700, marginBp: marginFromSell(123_700, 184_000), sellCents: 184_000 },
    });
  });
  test('range −90 % … +1,000 %', () => {
    expect(changePrice(part, { field: 'buy', percentBp: -9000 }).ok).toBe(true);
    expect(changePrice(part, { field: 'buy', percentBp: 100_000 }).ok).toBe(true);
    expect(changePrice(part, { field: 'buy', percentBp: -9001 })).toEqual({
      ok: false,
      reason: 'percent_out_of_range',
    });
    expect(changePrice(part, { field: 'sell', percentBp: 100_001 })).toEqual({
      ok: false,
      reason: 'percent_out_of_range',
    });
  });
});

describe('CA-6: change by absolute value', () => {
  test('buy value → sell recalculated from the margin', () => {
    expect(changePrice(part, { field: 'buy', valueCents: 130_000 })).toEqual({
      ok: true,
      price: { buyCents: 130_000, marginBp: 3500, sellCents: sellFromMargin(130_000, 3500) },
    });
  });
  test('sell value → kept as given; margin derived', () => {
    expect(changePrice(part, { field: 'sell', valueCents: 171_234 })).toEqual({
      ok: true,
      price: { buyCents: 123_700, marginBp: marginFromSell(123_700, 171_234), sellCents: 171_234 },
    });
  });
});

describe('CA-7: refusals, never clamped', () => {
  test('each reason', () => {
    expect(changePrice(part, { field: 'sell', valueCents: 123_699 })).toEqual({
      ok: false,
      reason: 'sell_below_buy',
    });
    expect(changePrice(part, { field: 'sell', percentBp: -9000 })).toEqual({
      ok: false,
      reason: 'sell_below_buy',
    });
    expect(priceFromInput({ buyCents: 0, marginBp: 10 })).toEqual({
      ok: false,
      reason: 'buy_out_of_range',
    });
    expect(priceFromInput({ buyCents: 100, marginBp: 100_001 })).toEqual({
      ok: false,
      reason: 'margin_out_of_range',
    });
    expect(priceFromInput({ buyCents: 100, marginBp: -1 })).toEqual({
      ok: false,
      reason: 'margin_out_of_range',
    });
    expect(priceFromInput({ buyCents: MAX_PRICE_CENTS + 1, marginBp: 0 })).toEqual({
      ok: false,
      reason: 'buy_out_of_range',
    });
    // A resulting sell price over the limit
    expect(priceFromInput({ buyCents: MAX_PRICE_CENTS, marginBp: 1 })).toEqual({
      ok: false,
      reason: 'sell_out_of_range',
    });
    expect(changePrice(part, { field: 'buy', valueCents: MAX_PRICE_CENTS })).toEqual({
      ok: false,
      reason: 'sell_out_of_range',
    });
    // A derived margin over 1,000 %
    expect(priceFromInput({ buyCents: 100, sellCents: 1_200 })).toEqual({
      ok: false,
      reason: 'margin_out_of_range',
    });
    expect(priceFromInput({ buyCents: 100.5, marginBp: 10 })).toEqual({
      ok: false,
      reason: 'not_integer',
    });
    expect(changePrice(part, { field: 'buy', percentBp: 10.5 })).toEqual({
      ok: false,
      reason: 'not_integer',
    });
  });
  test('validSellPrice', () => {
    expect(validSellPrice(100, 100)).toBe(true);
    expect(validSellPrice(100, 99)).toBe(false);
    expect(validSellPrice(0, 0)).toBe(false);
    expect(validSellPrice(100, 100.5)).toBe(false);
  });
});

test('CA-8: integer arithmetic, 10,000 random cases against BigInt', () => {
  let seed = 20261208;
  const rand = (max: number) => {
    seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648;
    return seed % (max + 1);
  };
  for (let i = 0; i < 10_000; i++) {
    const buy = 1 + rand(9_999_999); // up to $100,000.00
    const margin = rand(100_000);
    const sell = sellFromMargin(buy, margin);
    const exact = BigInt(buy) * (10_000n + BigInt(margin)); // sell × 10,000
    expect(sell % 500).toBe(0);
    expect(BigInt(sell) * 10_000n >= exact).toBe(true);
    expect(BigInt(sell - 500) * 10_000n < exact).toBe(true);
    expect(Number.isSafeInteger(sell)).toBe(true);
  }
});
