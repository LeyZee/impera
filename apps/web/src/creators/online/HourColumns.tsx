import type { JSX } from 'react';

import { HOURS, hourWord } from './model';

import { Icon } from '@/shell/Icon';
import { useFloatingTip } from '@/shell/figures/tip';

/** A day hour by hour, one column each: the hours in ink are what the sentence over it says. */
export function HourColumns({
  label,
  title,
  values,
  told,
  most,
  lit,
  massDm = null,
}: {
  /** What it shows, for a screen reader, before each hour's figure. */
  label: string;
  /** The tip's title: the hour, with its day. */
  title: (hour: number) => string;
  /** `null`: an hour that was not counted. */
  values: readonly (number | null)[];
  told: (value: number) => string;
  /** The full height, shared by the days one goes through. */
  most: number;
  lit: (hour: number) => boolean;
  /** The hour the Mass DM leaves at. */
  massDm?: { readonly hour: number; readonly words: string } | null;
}): JSX.Element {
  const tip = useFloatingTip();
  const said = (hour: number): string => {
    const value = values[hour] ?? null;
    return value === null ? 'Pas compté' : told(value);
  };
  return (
    <div
      className="fo-hours"
      role="img"
      data-readout=""
      aria-label={`${label} : ${HOURS.map((hour) => `${hourWord(hour)}, ${said(hour)}`).join(' ; ')}`}
    >
      {HOURS.map((hour) => {
        const { onPointerMove, onPointerDown, onPointerLeave } = tip.bind(
          {
            title: title(hour),
            text: said(hour),
            ...(massDm?.hour === hour ? { note: massDm.words } : {}),
          },
          { above: true },
        );
        const value = values[hour] ?? null;
        return (
          <span
            key={hour}
            className="fo-hour"
            data-lit={lit(hour) ? '' : undefined}
            data-hole={value === null ? '' : undefined}
            onPointerMove={onPointerMove}
            onPointerDown={onPointerDown}
            onPointerLeave={onPointerLeave}
          >
            <i style={{ '--_h': most === 0 ? 0 : (value ?? 0) / most, '--_i': hour }} />
            <u>{massDm?.hour === hour ? <Icon name="message" /> : null}</u>
            <span>{hour % 6 === 0 ? hourWord(hour) : null}</span>
          </span>
        );
      })}
      {tip.element}
    </div>
  );
}
