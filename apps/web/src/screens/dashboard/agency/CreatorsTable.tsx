import type { AgencyInsights } from '@impera/contracts';
import { Link } from '@tanstack/react-router';
import type { JSX } from 'react';

import { wholeEuros } from './Objectives';
import { lastDaysOf, type CreatorLine } from './creator-lines';
import { shortDate } from './period';
import { euros, frNumber } from './view';

import type { CreatorsSearch } from '@/creators/search';
import { Avatar } from '@/shell/Avatar';
import { Icon } from '@/shell/Icon';
import { Meter } from '@/shell/figures/figures';
import type { FloatingTip } from '@/shell/figures/tip';

/** What stands under a name, and its colour: amber for what waits, red for what nobody can answer. */
export interface UnderName {
  readonly text: string;
  readonly tone?: 'warn' | 'bad';
}

/** A line of the table; without her money while it is not read, or not the reader's. */
export type TableLine = Omit<CreatorLine, 'revenueMinor' | 'previousRevenueMinor'> & {
  readonly revenueMinor: number | null;
  readonly under?: UnderName;
};

/** What stands under her name: who waits, and Lyah only when someone stopped her; what she lacks is on Lyah's card. */
function underName(line: TableLine): string {
  const words: string[] = [];
  if (line.waiting !== null)
    words.push(
      line.waiting === 0
        ? 'à jour'
        : `${frNumber(line.waiting)} ${line.waiting > 1 ? 'fans attendent' : 'fan attend'}`,
    );
  const kind = line.lyah?.kind;
  if (kind === 'paused' || kind === 'off' || kind === 'outage') words.push(`Lyah ${line.lyah?.does ?? ''}`);
  return words.join(' · ');
}

/**
 * One line per creator, the way into her page: who waits, her last days, her revenue, how far her objective is. The
 * same table on the Dashboard, whose click keeps the period (`onCreator`), and in Créatrices, a list of links (`to`).
 */
export function CreatorsTable({
  lines,
  days,
  monthly,
  tip,
  onCreator,
  to,
}: {
  lines: readonly TableLine[];
  days: AgencyInsights['days'];
  /** A month is read: the objective column has a meaning. */
  monthly: boolean;
  tip: FloatingTip;
  onCreator?: (creatorId: string) => void;
  /** Where each line leads. */
  to?: (creatorId: string) => CreatorsSearch;
}): JSX.Element {
  const aims = monthly && lines.some((line) => line.objective !== null);
  // One day has no shape to show.
  const count = days.length < 2 ? 0 : lastDaysOf(days, '').length;
  return (
    <div className="cnl-crew" data-days={count > 0} data-aims={aims}>
      <div className="cnl-crew__line cnl-crew__head" aria-hidden="true">
        <span className="cnl-crew__days">{count > 0 ? `${String(count)} derniers jours` : ''}</span>
        <span className="cnl-crew__goal">{aims ? 'Objectif' : ''}</span>
      </div>
      <ul className="cnl-crew__list">
        {lines.map((line) => {
          const mine = count > 0 ? lastDaysOf(days, line.creatorId) : [];
          const most = Math.max(1, ...mine.map((one) => one.cents));
          const inside = (
            <>
              <Avatar kind="creator" name={line.name} size={36} tint={line.tint} />
              <span className="cnl-crew__who">
                <span className="cnl-crew__name">{line.name}</span>
                <span className="cnl-crew__under" data-tone={line.under?.tone}>
                  {line.under?.text ?? underName(line)}
                </span>
              </span>
              <span className="cnl-crew__days" aria-hidden="true">
                {mine.map((one, i) => (
                  <span
                    key={one.day}
                    className="cnl-crew__day"
                    style={{ '--_h': Math.max(0.05, one.cents / most), '--_i': i }}
                    {...tip.bind({ title: shortDate(one.day), text: euros(one.cents) }, { above: true })}
                  />
                ))}
              </span>
              <b className="cnl-crew__money nv-num">
                {line.revenueMinor === null ? '' : wholeEuros(line.revenueMinor)}
              </b>
              <span className="cnl-crew__goal">
                {!aims ? null : line.objective === null ? (
                  'pas fixé'
                ) : (
                  <>
                    <Meter
                      percent={Math.min(100, line.objective)}
                      label={`${String(line.objective)} % de son objectif`}
                    />
                    <span className="nv-num">{line.objective}&nbsp;%</span>
                  </>
                )}
              </span>
              <Icon name="next" />
            </>
          );
          return (
            <li key={line.creatorId}>
              {to === undefined ? (
                <button
                  type="button"
                  className="cnl-crew__line cnl-crew__row"
                  onClick={() => {
                    onCreator?.(line.creatorId);
                  }}
                >
                  {inside}
                </button>
              ) : (
                <Link to="/creatrices" search={to(line.creatorId)} className="cnl-crew__line cnl-crew__row">
                  {inside}
                </Link>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
