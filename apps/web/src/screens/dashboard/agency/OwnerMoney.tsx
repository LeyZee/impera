import type { AgencyInsights } from '@impera/contracts';
import { chartPoints, linePath } from '@impera/design-system';
import {
  useId,
  useRef,
  useState,
  type JSX,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';

import { firstDrawn } from './AgencyInsights';
import { objectiveEuros, wholeEuros } from './Objectives';
import { cumulative, type MoneyThird, type Pace } from './owner';
import { comparable, shortDate } from './period';
import { dayLabel, euros, eurosAlike, hoursLabel, moneyTip, shortDay, shortEuros } from './view';

import { readoutNext, readoutStep, useReadoutRelease } from '@/shell/figures/readout';
import { useFloatingTip, type FloatingTip, type TipContent } from '@/shell/figures/tip';

/*
 * « L'argent » on the owner's Dashboard (maquette du 27/11, D1 and D2 of the audit): one figure, the period's revenue,
 * against the month's objective when one is set, with the mark of where the month should be by now; one curve, the
 * running total, against the objective's pace and the period compared; then today, where the money goes in one bar
 * that makes 100, and the change against the period compared. Every figure here is said once on the screen.
 */

export interface Point {
  readonly key: string;
  readonly title: string;
  readonly brief: string;
  /** The day's (or the hour's) revenue. */
  readonly cents: number;
  /** The running total at its end. */
  readonly total: number;
}

/** The period's points from the register's first day, one per day, or one per hour when the period is one day. */
export function pointsOf(insights: AgencyInsights): Point[] {
  const oneDay = insights.from === insights.to;
  const raw = oneDay
    ? insights.hourly.map((hour) => ({
        key: String(hour.hour),
        title: hoursLabel(hour.hour),
        brief: hoursLabel(hour.hour),
        cents: hour.revenueMinor,
      }))
    : insights.days.slice(firstDrawn(insights)).map((day) => ({
        key: day.day,
        title: dayLabel(day.day),
        brief: shortDay(day.day),
        cents: day.revenueMinor,
      }));
  const totals = cumulative(raw.map((one) => one.cents));
  return raw.map((one, i) => ({ ...one, total: totals[i] ?? 0 }));
}

/** The period compared, day for day, as a running total; nothing when the register does not reach back to it. */
export function comparedTotals(insights: AgencyInsights, length: number): number[] | null {
  if (insights.from === insights.to || !comparable(insights)) return null;
  const first = firstDrawn(insights);
  const before = insights.previousDays.slice(first, first + length).map((one) => one.revenueMinor);
  return before.length < 2 ? null : cumulative(before);
}

/**
 * The running total of the period, drawn in; the objective's pace dashed from zero to the objective at the month's
 * end; the period compared dotted behind. The pointer, the finger or the arrows read a day in the one floating tip,
 * beside the day's marker and inside the chart (« un seul survol », Charles 11/12, Design 11/12).
 */
export function TotalCurve({
  insights,
  pace,
  monthDays,
}: {
  insights: AgencyInsights;
  pace: Pace | null;
  /** The month's days when the objective's pace is drawn: the curve stops at today, the pace runs to the month's end. */
  monthDays: number | null;
}): JSX.Element | null {
  const [at, setAt] = useState<number | null>(null);
  const fill = useId();
  const plot = useRef<HTMLDivElement>(null);
  const tip = useFloatingTip();
  const points = pointsOf(insights);
  if (points.length < 2 || points.every((one) => one.cents === 0)) return null;
  const span = Math.max(points.length, monthDays ?? 0);
  const compared = comparedTotals(insights, span);
  const top = Math.max(
    1,
    points.at(-1)?.total ?? 0,
    pace?.goalMinor ?? 0,
    ...(compared === null ? [] : [compared.at(-1) ?? 0]),
  );
  const frame = { width: 600, height: 180, padTop: 8, padBottom: 4 };
  const xOf = (i: number): number => (span <= 1 ? 0 : (i / (span - 1)) * frame.width);
  const scale = (values: readonly number[]) =>
    chartPoints(values, frame, { min: 0, max: top }).map((point, i) => ({ ...point, x: xOf(i) }));
  const line = scale(points.map((one) => one.total));
  const behind = compared === null ? null : scale(compared);
  const goal =
    pace === null || monthDays === null
      ? null
      : scale(Array.from({ length: span }, (_, i) => Math.round((pace.goalMinor * (i + 1)) / span)));
  const last = line.at(-1);
  const first = line[0];
  const area =
    last === undefined || first === undefined
      ? ''
      : `${linePath(line)} L${String(last.x)},${String(frame.height)} L${String(first.x)},${String(frame.height)} Z`;
  const lit = at === null ? undefined : line[at];
  const dot = lit ?? last;
  const tone = pace?.tone ?? 'up';
  // The day read says itself in the floating tip, beside its marker and inside the chart; nothing read, no tip.
  const read = (index: number | null): void => {
    setAt(index);
    const element = plot.current;
    const point = index === null ? undefined : line[index];
    const day = index === null ? undefined : points[index];
    if (index === null || element === null || point === undefined || day === undefined) {
      tip.hide();
      return;
    }
    const box = element.getBoundingClientRect();
    tip.show(reading(index, day), element, { marker: box.left + (point.x / frame.width) * box.width });
  };
  const pick = (event: ReactPointerEvent<HTMLDivElement>): void => {
    const box = event.currentTarget.getBoundingClientRect();
    const share = (event.clientX - box.left) / Math.max(1, box.width);
    const index = Math.round(share * (span - 1));
    read(Math.min(points.length - 1, Math.max(0, Number.isFinite(index) ? index : 0)));
  };
  const onKey = (event: ReactKeyboardEvent<HTMLDivElement>): void => {
    const step = readoutStep(event.key, points.length);
    if (step === null) return;
    event.preventDefault();
    read(readoutNext(at, step, points.length));
  };
  useReadoutRelease(plot, at !== null, () => {
    read(null);
  });
  const paceAt = (i: number): number | null =>
    pace === null || monthDays === null ? null : Math.round((pace.goalMinor * (i + 1)) / span);
  const reading = (index: number, one: Point): TipContent => {
    const expected = paceAt(index);
    const gap = expected === null ? null : one.total - expected;
    const was = behind === null ? undefined : compared?.[index];
    const keyed: [string, string][] = [['Cumul', euros(one.total)]];
    const keys: ('solid' | 'dashed')[] = ['solid'];
    if (expected !== null) {
      keyed.push(['Rythme de l’objectif', wholeEuros(expected)]);
      keys.push('dashed');
    }
    if (was !== undefined) {
      keyed.push(['Période comparée', euros(was)]);
      keys.push('dashed');
    }
    const plain: [string, string][] = [['Ce jour-là', euros(one.cents)]];
    if (gap !== null) plain.push(['Face au rythme', `${gap >= 0 ? '+' : '−'}${wholeEuros(Math.abs(gap))}`]);
    return { title: one.title, rows: [...keyed, ...plain], rowKeys: keys };
  };
  return (
    <div className={`own-curve ins-curve ins-curve--${tone}`}>
      <p className="own-curve__read">
        <span className="own-curve__key own-curve__key--line">Cumul</span>
        {goal === null ? null : (
          <span className="own-curve__key own-curve__key--pace">Rythme de l’objectif</span>
        )}
        {behind === null ? null : (
          <span className="own-curve__key own-curve__key--before">Période comparée</span>
        )}
      </p>
      <div
        className="ins-curve__plot own-curve__plot"
        ref={plot}
        role="img"
        tabIndex={0}
        onKeyDown={onKey}
        onBlur={() => {
          read(null);
        }}
        aria-label={`Chiffre d’affaires cumulé, de ${points[0]?.title ?? ''} à ${points.at(-1)?.title ?? ''} : ${euros(points.at(-1)?.total ?? 0)}${pace === null ? '' : `, objectif ${objectiveEuros(pace.goalMinor)}`}`}
      >
        <svg
          viewBox={`0 0 ${String(frame.width)} ${String(frame.height)}`}
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id={fill} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0" className="ins-curve__fill-top" />
              <stop offset="1" className="ins-curve__fill-bottom" />
            </linearGradient>
          </defs>
          {[0, 0.5, 1].map((share) => {
            const y = frame.padTop + (1 - share) * (frame.height - frame.padTop - frame.padBottom);
            return (
              <line
                key={share}
                className="nv-chart__grid"
                x1="0"
                x2={frame.width}
                y1={y}
                y2={y}
                vectorEffect="non-scaling-stroke"
              />
            );
          })}
          {behind === null ? null : (
            <path className="own-curve__before" d={linePath(behind)} vectorEffect="non-scaling-stroke" />
          )}
          {goal === null ? null : (
            <path className="own-curve__pace" d={linePath(goal)} vectorEffect="non-scaling-stroke" />
          )}
          <path className="ins-curve__area" d={area} fill={`url(#${fill})`} />
          <path className="ins-curve__line" d={linePath(line)} vectorEffect="non-scaling-stroke" />
        </svg>
        {[1, 0.5].map((share) => (
          <span
            key={share}
            className="own-curve__tick"
            style={{
              '--_y': `${String(((frame.padTop + (1 - share) * (frame.height - frame.padTop - frame.padBottom)) / frame.height) * 100)}%`,
            }}
            aria-hidden="true"
          >
            {shortEuros(Math.round(top * share))}
          </span>
        ))}
        {last === undefined || at !== null ? null : (
          <span
            className="own-curve__end"
            style={{
              '--_x': `${String((last.x / frame.width) * 100)}%`,
              '--_y': `${String((last.y / frame.height) * 100)}%`,
            }}
            aria-hidden="true"
          >
            {shortEuros(points.at(-1)?.total ?? 0)}
          </span>
        )}
        {lit === undefined ? null : (
          <span
            className="ins-curve__hair"
            style={{ '--_x': `${String((lit.x / frame.width) * 100)}%` }}
            aria-hidden="true"
          />
        )}
        {dot === undefined ? null : (
          <span
            className="ins-curve__dot"
            style={{
              '--_x': `${String((dot.x / frame.width) * 100)}%`,
              '--_y': `${String((dot.y / frame.height) * 100)}%`,
            }}
            aria-hidden="true"
          />
        )}
        <div
          className="ins-curve__hits"
          aria-hidden="true"
          onPointerMove={pick}
          onPointerDown={pick}
          onPointerLeave={(event) => {
            if (event.pointerType === 'mouse') read(null);
          }}
        />
      </div>
      {tip.element}
      <div className="own-curve__axis" aria-hidden="true">
        <span>{points[0]?.brief}</span>
        <span>{monthDays === null ? points.at(-1)?.brief : shortDate(lastDayOf(insights.from, span))}</span>
      </div>
    </div>
  );
}

/** The month's last day from its first and its length. */
function lastDayOf(from: string, days: number): string {
  const day = new Date(`${from}T12:00:00Z`);
  day.setUTCDate(day.getUTCDate() + days - 1);
  return day.toISOString().slice(0, 10);
}

/** Where the period's money goes, one bar that makes 100: the agency, the creators, the platform and the VAT. */
export function Split({
  insights,
  thirds,
  tip,
}: {
  insights: AgencyInsights;
  thirds: readonly MoneyThird[];
  tip: FloatingTip;
}): JSX.Element {
  const { current, previous } = insights.totals;
  const before: Record<MoneyThird['key'], number> = {
    agency: previous.agencyMinor,
    creator: previous.creatorMinor,
    rest: Math.max(0, previous.revenueMinor - previous.agencyMinor - previous.creatorMinor),
  };
  const amount = eurosAlike(thirds.map((third) => third.cents));
  const notes: Record<MoneyThird['key'], string> = {
    agency: 'Ce que la plateforme verse à l’agence, son propre chiffre.',
    creator: 'Ce que la plateforme verse aux créatrices, son propre chiffre.',
    rest: 'La TVA payée par les fans, reversée à l’État, et la commission que garde la plateforme.',
  };
  const tipOf = (third: MoneyThird): ReturnType<typeof moneyTip> =>
    moneyTip({
      title: third.label,
      cents: third.cents,
      previousCents: before[third.key],
      revenueMinor: current.revenueMinor,
      netMinor: null,
      text: notes[third.key],
      revenueShare: third.share,
    });
  return (
    <div className="own-split">
      <div
        className="own-split__bar"
        role="img"
        aria-label={thirds
          .map((one) => `${one.label} ${euros(one.cents)}, ${String(one.share)} %`)
          .join(' ; ')}
      >
        {thirds.map((third) =>
          third.cents <= 0 ? null : (
            <span
              key={third.key}
              className="own-split__part"
              data-part={third.key}
              style={{ flexGrow: third.cents }}
              {...tip.bind(tipOf(third), { inside: true, still: true })}
            />
          ),
        )}
      </div>
      <ul className="nv-keys own-split__keys">
        {thirds.map((third) => (
          <li key={third.key} tabIndex={0} {...tip.bind(tipOf(third), { inside: true, still: true })}>
            <span className="nv-key" data-part={third.key} aria-hidden="true" />
            {third.label} <b>{amount(third.cents)}</b> {String(third.share)}&nbsp;%
          </li>
        ))}
      </ul>
    </div>
  );
}
