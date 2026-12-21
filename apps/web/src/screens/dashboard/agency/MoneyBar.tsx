import type { JSX } from 'react';

import { wholeEuros } from './Objectives';

import type { FloatingTip, TipContent } from '@/shell/figures/tip';

/** One part of an amount: its name, its euros, its share of the whole and its colour. */
export interface MoneyPart {
  readonly key: string;
  readonly label: string;
  readonly cents: number;
  readonly share: number;
  readonly colour: string;
  readonly tip: TipContent;
}

/**
 * An amount and its parts (« Le canal », flat): one thin bar that makes the whole, then a line per part, its euros and
 * its share. The lines say everything; the bar only shows it, and a part's tip says how it moved.
 */
export function MoneyBar({ parts, tip }: { parts: readonly MoneyPart[]; tip: FloatingTip }): JSX.Element {
  const shown = parts.filter((part) => part.cents > 0);
  return (
    <div className="cnl-money">
      <div className="cnl-money__bar" aria-hidden="true">
        {shown.map((part) => (
          <span
            key={part.key}
            className="cnl-money__part"
            style={{ '--_c': part.colour, flexGrow: part.cents }}
            {...tip.bind(part.tip, { inside: true, still: true })}
          />
        ))}
      </div>
      <ul className="cnl-money__list">
        {parts.map((part) => (
          <li
            key={part.key}
            className="cnl-money__line"
            tabIndex={0}
            {...tip.bind(part.tip, { inside: true, still: true })}
          >
            <span className="cnl-money__dot" style={{ '--_c': part.colour }} aria-hidden="true" />
            <span className="cnl-money__label">{part.label}</span>
            <b className="nv-num">{wholeEuros(part.cents)}</b>
            <span className="cnl-money__share nv-num">{part.share}&nbsp;%</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
