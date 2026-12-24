import type { JSX } from 'react';

import { wholeEuros } from './Objectives';
import { changeOf, deltaText } from './view';

import { Donut, useLit } from '@/shell/figures/figures';

/** One part of an amount: its name, its euros, its share of the whole, its colour and what it was before. */
export interface MoneyPart {
  readonly key: string;
  readonly label: string;
  readonly cents: number;
  readonly share: number;
  readonly colour: string;
  /** Null when the period before is not compared. */
  readonly previousCents: number | null;
  /** What the part holds, for a name that does not say it; read with the part, under the ring. */
  readonly note?: string;
}

/**
 * An amount and its parts as a ring (« ça soit des donuts avec des beaux hovers », Charles 23/12): at rest the middle
 * says what the whole is; the part under the hand, on the ring or in its legend, comes out and takes the middle, with
 * how it moved. The legend says every amount without a hand.
 */
export function MoneyDonut({
  title,
  parts,
  middle,
  against,
  format = wholeEuros,
  rest = '',
}: {
  title: string;
  parts: readonly MoneyPart[];
  /** What the middle says at rest: a figure and its words. */
  middle: { readonly value: string; readonly words: string };
  /** « par rapport à novembre »: said under the ring while a part shows how it moved. */
  against: string;
  /** Another currency than the euro, or the cents. */
  format?: (cents: number) => string;
  /** What the ring does not hold, said while no part is lit. */
  rest?: string;
}): JSX.Element {
  const { lit, setLit, row } = useLit();
  const shown = parts.filter((part) => part.cents > 0);
  const part = lit === null ? undefined : shown[lit];
  const change =
    part === undefined || part.previousCents === null ? null : changeOf(part.cents, part.previousCents);
  return (
    <div className="cnl-money">
      <Donut
        label={`${title} : ${shown.map((one) => `${one.label} ${String(one.share)} %`).join(', ')}`}
        slices={shown.map((one) => ({ key: one.key, colour: one.colour, value: one.cents }))}
        lit={lit}
        onLit={setLit}
      >
        <span className="cnl-money__middle" key={part?.key ?? 'rest'}>
          <b
            className={
              middle.value.length > 9 && part === undefined ? 'nv-donut__value is-long' : 'nv-donut__value'
            }
          >
            {part === undefined ? middle.value : format(part.cents)}
          </b>
          <span className="nv-donut__sub">{part === undefined ? middle.words : part.label}</span>
          {change === null ? null : (
            <span className="nv-donut__sub nv-num" data-up={change > 0}>
              {deltaText(change)}
            </span>
          )}
        </span>
      </Donut>
      <ul className="nv-breakdown cnl-money__list" data-lit={part === undefined ? undefined : ''}>
        {shown.map((one, i) => (
          <li key={one.key}>
            <button
              type="button"
              className={lit === i ? 'nv-breakdown__row is-on' : 'nv-breakdown__row'}
              {...row(i)}
            >
              <span className="nv-key" style={{ '--_c': one.colour }} aria-hidden="true" />
              <span className="nv-breakdown__label">{one.label}</span>
              <span className="nv-breakdown__value">{format(one.cents)}</span>
              <span className="nv-breakdown__share">{one.share}&nbsp;%</span>
            </button>
          </li>
        ))}
      </ul>
      {/* Always in the page, so its line never moves the card; a part's note, or what its change is read against. */}
      <p className="cnl-money__against">
        {part === undefined ? rest : (part.note ?? (change === null ? '' : against))}
      </p>
    </div>
  );
}
