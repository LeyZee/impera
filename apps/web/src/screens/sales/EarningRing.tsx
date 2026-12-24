import type { JSX } from 'react';

import { Donut, useLit } from '@/shell/figures/figures';

export interface RingPart {
  readonly key: string;
  readonly label: string;
  /** A CSS colour, a meaning token most often. */
  readonly colour: string;
  readonly minor: number;
  /** « 61,3 % du net »: what the part is of what is shared, said with it. */
  readonly note?: string;
}

const PERCENT = new Intl.NumberFormat('fr-FR', { style: 'percent', maximumFractionDigits: 0 });

/**
 * An amount of hers cut into its parts: the whole in the middle at rest, the part under her finger once she touches it,
 * on the ring or on its word. The legend says every amount without a touch.
 */
export function EarningRing({
  title,
  parts,
  middle,
  format,
}: {
  title: string;
  parts: readonly RingPart[];
  middle: { readonly value: string; readonly words: string };
  format: (minor: number) => string;
}): JSX.Element {
  const { lit, setLit, row } = useLit();
  const shown = parts.filter((part) => part.minor > 0);
  const whole = shown.reduce((sum, part) => sum + part.minor, 0);
  const share = (part: RingPart): string => PERCENT.format(whole === 0 ? 0 : part.minor / whole);
  const part = lit === null ? undefined : shown[lit];
  const value = part === undefined ? middle.value : format(part.minor);
  return (
    <section className="nv-plate nv-plate--pad vt-ring" aria-label={title}>
      <h2 className="nv-h3 vt-ring__title">{title}</h2>
      <div className="vt-ring__body">
        <Donut
          label={`${title} : ${shown.map((one) => `${one.label} ${share(one)}`).join(', ')}`}
          slices={shown.map((one) => ({ key: one.key, colour: one.colour, value: one.minor }))}
          lit={lit}
          onLit={setLit}
        >
          <b className={value.length > 7 ? 'nv-donut__value is-long' : 'nv-donut__value'}>{value}</b>
          <span className="nv-donut__sub">{part === undefined ? middle.words : part.label}</span>
        </Donut>
        <ul className="nv-breakdown vt-ring__legend">
          {shown.map((one, index) => (
            <li key={one.key}>
              <button
                type="button"
                className={lit === index ? 'nv-breakdown__row is-on' : 'nv-breakdown__row'}
                {...row(index)}
              >
                <span className="nv-key" style={{ '--_c': one.colour }} aria-hidden="true" />
                <span className="vt-ring__name">
                  {one.label}
                  {one.note === undefined ? null : <small className="nv-num">{one.note}</small>}
                </span>
                <b className="nv-breakdown__value">{format(one.minor)}</b>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
