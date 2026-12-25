import { useId, type JSX } from 'react';

import { shareOf } from './model';

import { eurosOfMinor, minorOfEuros } from '@/creators/custom-prices/model';
import { Icon } from '@/shell/Icon';

/** One press of « + » or « − » on her price. */
const STEP_MINOR = 500;
const LEAST_MINOR = 100;

/** What she typed, or `null` while it is not a price. */
export function priceTyped(price: string): number | null {
  const typed = minorOfEuros(price);
  return typeof typed === 'number' && typed >= LEAST_MINOR ? typed : null;
}

/** « Ton prix », and what it leaves her, always under it. */
export function PriceField({
  price,
  shareBps,
  hint,
  onChange,
}: {
  price: string;
  shareBps: number | null;
  /** Where the price comes from, said while her share is not known. */
  hint: string;
  onChange: (price: string) => void;
}): JSX.Element {
  const id = useId();
  const priceMinor = priceTyped(price);
  const share = shareOf(priceMinor, shareBps);
  const step = (by: number): void => {
    onChange(eurosOfMinor(Math.max(STEP_MINOR, (priceMinor ?? 0) + by)));
  };
  return (
    <div className="at-price">
      <label htmlFor={id}>
        Ton prix
        <small className="nv-num">{share === null ? hint : `Environ ${share} pour toi`}</small>
      </label>
      <span className="at-price__box">
        <button
          type="button"
          className="nv-iconbtn ah-quiet"
          aria-label="Baisser le prix"
          disabled={(priceMinor ?? 0) <= STEP_MINOR}
          onClick={() => {
            step(-STEP_MINOR);
          }}
        >
          <Icon name="less" />
        </button>
        <span className="nv-field__control at-number">
          <input
            id={id}
            inputMode="decimal"
            autoComplete="off"
            value={price}
            onChange={(event) => {
              onChange(event.target.value);
            }}
          />
          <span aria-hidden="true">€</span>
        </span>
        <button
          type="button"
          className="nv-iconbtn ah-quiet"
          aria-label="Monter le prix"
          onClick={() => {
            step(STEP_MINOR);
          }}
        >
          <Icon name="add" />
        </button>
      </span>
    </div>
  );
}
