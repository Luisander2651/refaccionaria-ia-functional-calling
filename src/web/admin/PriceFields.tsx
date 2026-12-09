import { formatPercent, formatPesos, parsePercent, parsePesos } from '../../../shared/money';
import type { PriceInput } from '../../../shared/parts';
import {
  MAX_MARGIN_BP,
  MAX_PRICE_CENTS,
  MIN_PRICE_CENTS,
  type PriceError,
  type PriceResult,
  priceFromInput,
} from '../../../shared/pricing';

/**
 * Price fields shared by the quick edit of the list and the part form (spec 008). All price
 * arithmetic is `shared/pricing.ts`: the preview here is the same calculation the server redoes.
 */

export const MSG_STALE =
  'Alguien más cambió esta refacción mientras la editabas. Recarga para ver la versión actual.';
export const MSG_SAVE_ERROR = 'No se pudo guardar. Intenta de nuevo.';
export const MSG_BAD_NUMBER = 'Revisa los importes: usa solo números, con hasta dos decimales.';
export const ROUNDING_NOTE =
  'El precio de venta se redondea hacia arriba al siguiente múltiplo de $5 cuando lo calcula el margen.';

export const PRICE_REASONS: Record<PriceError, string> = {
  not_integer: 'Revisa los importes: usa solo números.',
  buy_out_of_range: `El precio de compra debe estar entre ${formatPesos(MIN_PRICE_CENTS)} y ${formatPesos(MAX_PRICE_CENTS)}.`,
  sell_out_of_range: `El precio de venta debe estar entre ${formatPesos(MIN_PRICE_CENTS)} y ${formatPesos(MAX_PRICE_CENTS)}.`,
  margin_out_of_range: `El margen debe estar entre 0 % y ${formatPercent(MAX_MARGIN_BP)}.`,
  sell_below_buy: 'El precio de venta no puede ser menor que el de compra.',
  percent_out_of_range: 'El porcentaje está fuera del rango permitido.',
  margin_or_sell_required: 'Escribe el margen o el precio de venta, pero no los dos.',
};

/** What the three inputs hold; `last` is the one of margin and sell the admin typed last. */
export type PriceState = {
  buy: string;
  margin: string;
  sell: string;
  last: 'margin' | 'sell';
  touched: boolean;
};

export const EMPTY_PRICE: PriceState = {
  buy: '',
  margin: '',
  sell: '',
  last: 'margin',
  touched: false,
};

const centsText = (c: number) => (c / 100).toFixed(2);
const percentText = (bp: number) => String(bp / 100);

/** The stored price of a part, shown as is until the admin types something. */
export function priceStateOf(p: {
  buyCents: number;
  marginBp: number;
  sellCents: number;
}): PriceState {
  return {
    buy: centsText(p.buyCents),
    margin: percentText(p.marginBp),
    sell: centsText(p.sellCents),
    last: 'margin',
    touched: false,
  };
}

export type PriceView = {
  /** What each input shows: what was typed, or the calculated value of the other one. */
  buy: string;
  margin: string;
  sell: string;
  /** Message to show under the fields (a refusal or a bad number), if any. */
  error: string | null;
  /** The result to show before saving, if the price is complete and valid. */
  result: { sellCents: number; marginBp: number } | null;
  /** What to send: buy + margin OR sell (the last typed), only when touched and valid. */
  payload: PriceInput | null;
};

export function priceView(s: PriceState): PriceView {
  const base: PriceView = {
    buy: s.buy,
    margin: s.margin,
    sell: s.sell,
    error: null,
    result: null,
    payload: null,
  };
  if (!s.touched) return base;
  const typed = (s.last === 'margin' ? s.margin : s.sell).trim();
  if (s.buy.trim() === '' || typed === '') return base;
  const buyCents = parsePesos(s.buy);
  const marginBp = s.last === 'margin' ? parsePercent(s.margin) : null;
  const sellCents = s.last === 'sell' ? parsePesos(s.sell) : null;
  if (buyCents === null || (s.last === 'margin' ? marginBp === null : sellCents === null)) {
    return { ...base, error: MSG_BAD_NUMBER };
  }
  const payload: PriceInput =
    s.last === 'margin'
      ? { buyCents, marginBp: marginBp as number }
      : { buyCents, sellCents: sellCents as number };
  const r: PriceResult = priceFromInput(payload);
  if (!r.ok) {
    return {
      ...base,
      [s.last === 'margin' ? 'sell' : 'margin']: '',
      error: PRICE_REASONS[r.reason],
    };
  }
  const { sellCents: sell, marginBp: margin } = r.price;
  return {
    ...base,
    ...(s.last === 'margin' ? { sell: centsText(sell) } : { margin: percentText(margin) }),
    result: { sellCents: sell, marginBp: margin },
    payload,
  };
}

export function PriceFields({
  idPrefix,
  state,
  onChange,
  buyLabel = 'Precio de compra (MXN)',
  marginLabel = 'Margen (%)',
  sellLabel = 'Precio de venta (MXN)',
}: {
  idPrefix: string;
  state: PriceState;
  onChange?: (next: PriceState) => void;
  buyLabel?: string;
  marginLabel?: string;
  sellLabel?: string;
}) {
  const v = priceView(state);
  return (
    <>
      <div className="panel-fields part-price-fields">
        <div className="panel-field">
          <label htmlFor={`${idPrefix}-buy`}>{buyLabel}</label>
          <input
            id={`${idPrefix}-buy`}
            inputMode="decimal"
            autoComplete="off"
            value={v.buy}
            onChange={(e) => onChange?.({ ...state, buy: e.target.value, touched: true })}
          />
        </div>
        <div className="panel-field">
          <label htmlFor={`${idPrefix}-margin`}>{marginLabel}</label>
          <input
            id={`${idPrefix}-margin`}
            inputMode="decimal"
            autoComplete="off"
            value={v.margin}
            onChange={(e) =>
              onChange?.({ ...state, margin: e.target.value, last: 'margin', touched: true })
            }
          />
        </div>
        <div className="panel-field">
          <label htmlFor={`${idPrefix}-sell`}>{sellLabel}</label>
          <input
            id={`${idPrefix}-sell`}
            inputMode="decimal"
            autoComplete="off"
            value={v.sell}
            onChange={(e) =>
              onChange?.({ ...state, sell: e.target.value, last: 'sell', touched: true })
            }
          />
        </div>
      </div>
      {v.error ? (
        <p role="alert" className="panel-error">
          {v.error}
        </p>
      ) : null}
      {v.result ? (
        <p className="part-price-result">
          Quedará en {formatPesos(v.result.sellCents)} de venta, con margen de{' '}
          {formatPercent(v.result.marginBp)}.
        </p>
      ) : null}
    </>
  );
}
