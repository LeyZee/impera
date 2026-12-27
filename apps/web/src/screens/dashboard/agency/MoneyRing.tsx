import type { JSX } from 'react';

import { Change } from './Change';
import type { MoneyPart } from './MoneyDonut';
import { wholeEuros } from './Objectives';
import { changeOf } from './view';

import { Donut, useLit } from '@/shell/figures/figures';

/**
 * The Dashboard's rings (maquette « façon Reveal », Charles 24/12): a share in the middle, the part's name under it, the
 * one read or, at rest, `home`; the legend says each part's amount, its share and how it moved.
 */
export function MoneyRing({
  title,
  parts,
  home,
  layout,
  note,
}: {
  title: string;
  parts: readonly MoneyPart[];
  /** The part the middle says at rest; the largest without one. */
  home?: string;
  /** The ring over its legend, or beside it. */
  layout: 'tall' | 'wide';
  /** Under the ring: what the changes are read against, or what the middle says. */
  note: string;
}): JSX.Element {
  const { lit, setLit, row } = useLit();
  const shown = parts.filter((part) => part.cents > 0);
  const largest = shown.reduce<MoneyPart | undefined>(
    (best, one) => (best === undefined || one.cents > best.cents ? one : best),
    undefined,
  );
  const rest = shown.find((part) => part.key === home) ?? largest;
  const held = lit === null ? undefined : shown[lit];
  const middle = held ?? rest;
  return (
    <div className="cnl-ring" data-layout={layout}>
      <Donut
        label={`${title} : ${shown.map((one) => `${one.label} ${String(one.share)} %`).join(', ')}`}
        slices={shown.map((one) => ({ key: one.key, colour: one.colour, value: one.cents }))}
        lit={lit}
        onLit={setLit}
      >
        {middle === undefined ? null : (
          <span className="cnl-money__middle" key={middle.key}>
            <b className="nv-donut__value">{middle.share}&nbsp;%</b>
            <span className="nv-donut__sub">{middle.label}</span>
          </span>
        )}
      </Donut>
      <ul className="nv-breakdown cnl-ring__list" data-lit={held === undefined ? undefined : ''}>
        {shown.map((one, i) => {
          const change = one.previousCents === null ? null : changeOf(one.cents, one.previousCents);
          return (
            <li key={one.key}>
              <button
                type="button"
                className={lit === i ? 'nv-breakdown__row is-on' : 'nv-breakdown__row'}
                {...row(i)}
              >
                <span className="nv-key" style={{ '--_c': one.colour }} aria-hidden="true" />
                <span className="cnl-ring__label">
                  {one.label}
                  {layout === 'wide' ? null : <small className="nv-num">{one.share}&nbsp;%</small>}
                </span>
                {layout === 'wide' ? null : (
                  <span className="cnl-ring__change">
                    {change === null || change === 0 ? null : <Change change={change} bare />}
                  </span>
                )}
                <span className="nv-breakdown__value">
                  {wholeEuros(one.cents)}
                  {layout === 'wide' ? <small>{one.share}&nbsp;%</small> : null}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <p className="cnl-ring__note">{held?.note ?? note}</p>
    </div>
  );
}
