import type { AgencyInsights } from '@impera/contracts';
import type { JSX } from 'react';

import { underName } from './CreatorsTable';
import { wholeEuros } from './Objectives';
import type { CreatorLine } from './creator-lines';
import { shortDate } from './period';
import { euros } from './view';

import { Avatar } from '@/shell/Avatar';
import { Icon } from '@/shell/Icon';
import { Meter } from '@/shell/figures/figures';
import type { FloatingTip } from '@/shell/figures/tip';

/**
 * A line per creator on the Dashboard, the way into her page (maquette « façon Reveal », Charles 24/12): who waits, her
 * sales of the last fourteen days whatever the period read, her revenue over it and how far her objective is.
 */
export function CreatorRows({
  lines,
  days,
  today,
  period,
  tip,
  onCreator,
}: {
  lines: readonly CreatorLine[];
  days: AgencyInsights['trend']['lastDays'];
  today: string;
  /** « décembre »: what her revenue covers, when no objective says it. */
  period: string;
  tip: FloatingTip;
  onCreator: (creatorId: string) => void;
}): JSX.Element {
  const sold = (day: (typeof days)[number], creatorId: string): number =>
    day.byCreator.find((one) => one.creatorId === creatorId)?.revenueMinor ?? 0;
  // One scale for all: a small seller's columns are small.
  const most = Math.max(1, ...lines.flatMap((line) => days.map((day) => sold(day, line.creatorId))));
  const [first, last] = [days[0], days.at(-1)];
  return (
    <ul className="cnl-rows14">
      {lines.map((line) => (
        <li key={line.creatorId}>
          <button
            type="button"
            className="cnl-row14"
            onClick={() => {
              onCreator(line.creatorId);
            }}
          >
            <Avatar kind="creator" name={line.name} size={36} tint={line.tint} />
            <span className="cnl-crew__who">
              <span className="cnl-crew__name">{line.name}</span>
              <span className="cnl-crew__under">{underName(line)}</span>
            </span>
            <span className="cnl-row14__days" aria-hidden="true">
              <span className="cnl-row14__bars">
                {days.map((day, i) => {
                  const cents = sold(day, line.creatorId);
                  return (
                    <span
                      key={day.day}
                      className="cnl-row14__bar"
                      style={{ '--_h': Math.max(0.04, cents / most), '--_i': i }}
                      {...tip.bind({ title: shortDate(day.day), text: euros(cents) }, { above: true })}
                    />
                  );
                })}
              </span>
              <span className="cnl-row14__ends nv-num">
                <span>{first === undefined ? '' : shortDate(first.day)}</span>
                <span>{last === undefined ? '' : last.day === today ? 'auj.' : shortDate(last.day)}</span>
              </span>
            </span>
            <span className="cnl-row14__money">
              <b className="nv-num">{wholeEuros(line.revenueMinor)}</b>
              <span className="nv-num">
                {line.objective === null
                  ? period
                  : line.objective >= 100
                    ? 'objectif passé'
                    : `${String(line.objective)}\u00a0% de l’objectif`}
              </span>
              {line.objective === null ? null : <Meter percent={Math.min(100, line.objective)} />}
            </span>
            <Icon name="next" />
          </button>
        </li>
      ))}
    </ul>
  );
}
