import type { Me, PayPeriod, PayPeriodSummary } from '@impera/contracts';
import { niceTicks } from '@impera/design-system';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, type JSX } from 'react';

import { PayNav } from './PayNav';
import { Chip, Empty, Loading } from './parts';

import { PAYROLL_KEY, PeriodCursorInvalid, usePayPeriods } from '@/payroll/api';
import {
  countsLine,
  dayMonthText,
  dayShortMonth,
  opensOn,
  periodAmount,
  phaseChip,
  phaseOf,
  roundAmountText,
} from '@/payroll/model';
import '@/payroll/pay.css';
import '@/reports/reports.css';
import { amountText, periodTitle } from '@/reports/model';
import '@/scheduling/scheduling.css';
import '@/screens/team/team.css';
import { Columns } from '@/shell/figures/figures';
import { useFloatingTip } from '@/shell/figures/tip';
import { Page, PageHeader, Panel } from '@/shell/layout';
import { Failure } from '@/shell/states';

/**
 * Paie › Relevés (EQ-05; « Historique » from 29/10 to 21/11, « Relevés » again everywhere by Charles's choice of 21/11):
 * the periods, the most recent first, each with its state and one amount — what was paid, or
 * what is left to pay — and its net and statements beneath, the last ones side by side on top. One opens in Quinzaine.
 */
export function PeriodsPage({
  user,
  period = null,
  onOpen,
}: {
  user: Me;
  /** The quinzaine the other tabs showed, kept for them (GES-02): this screen lists them all. */
  period?: PayPeriod | null;
  onOpen: (period: PayPeriod) => void;
}): JSX.Element {
  const periods = usePayPeriods();
  const client = useQueryClient();

  // A cursor the server no longer knows: the list reads again from its start, nothing to say.
  const lost = periods.error instanceof PeriodCursorInvalid;
  useEffect(() => {
    if (lost) void client.resetQueries({ queryKey: [...PAYROLL_KEY, 'periods'] });
  }, [lost, client]);

  const items = periods.data?.pages.flatMap((page) => page.items) ?? [];

  return (
    <Page className="py-page">
      <PageHeader eyebrow="Paie" title="Relevés" tabs={<PayNav user={user} period={period} />} />
      <div className="py-board">
        <PeriodColumns items={items} />
        <Panel className="nv-enter" {...(items.length > 1 ? { title: 'Par quinzaine' } : {})}>
          {periods.isError && !lost && items.length === 0 ? (
            <div className="rp-sec">
              <Failure inline onRetry={() => void periods.refetch()} />
            </div>
          ) : periods.data === undefined ? (
            <Loading rows={4} />
          ) : items.length === 0 ? (
            <Empty
              icon="document"
              whisper="Aucune quinzaine pour l’instant."
              text="Elle arrive avec le premier rapport de fin de shift validé."
            />
          ) : (
            <div className="rp-sec">
              <ul className="py-periods">
                {items.map((summary, index) => (
                  <li
                    key={summary.window.period}
                    className="nv-enter"
                    style={{ '--nv-i': Math.min(index, 8) }}
                  >
                    <PeriodRow
                      summary={summary}
                      onOpen={() => {
                        onOpen(summary.window.period);
                      }}
                    />
                  </li>
                ))}
              </ul>
              {periods.hasNextPage ? (
                <button
                  type="button"
                  className="nv-btn nv-btn--plain nv-btn--sm"
                  disabled={periods.isFetchingNextPage}
                  aria-busy={periods.isFetchingNextPage}
                  onClick={() => {
                    void periods.fetchNextPage();
                  }}
                >
                  {periods.isFetchingNextPage ? 'Lecture…' : 'Quinzaines plus anciennes'}
                </button>
              ) : null}
              {periods.isError && !lost && items.length > 0 ? (
                <Failure inline onRetry={() => void periods.fetchNextPage()}>
                  Les quinzaines plus anciennes n’ont pas pu être lues : réessaie dans un instant.
                </Failure>
              ) : null}
            </div>
          )}
        </Panel>
      </div>
    </Page>
  );
}

/** How many quinzaines the columns show: three months. */
const COLUMNS = 6;

/**
 * « Ce que l'équipe a touché »: the last quinzaines side by side, what each pays the team, the one still moving
 * hatched. Nothing under two of them: one column compares with nothing.
 */
function PeriodColumns({ items }: { items: readonly PayPeriodSummary[] }): JSX.Element | null {
  const tip = useFloatingTip();
  const shown = items.slice(0, COLUMNS).toReversed();
  if (shown.length < 2) return null;
  const ticks = niceTicks(Math.max(100, ...shown.map((one) => one.payableMinor)) / 100, 3).map(
    (euros) => euros * 100,
  );
  return (
    <Panel className="nv-enter py-months" title="Ce que l’équipe touche">
      <div className="rp-sec">
        <Columns
          label={`Ce que l’équipe touche sur ${String(shown.length)} quinzaines : flèches pour passer de l’une à l’autre`}
          top={ticks.at(-1) ?? 100}
          ticks={ticks.map((value) => ({ value, text: roundAmountText(value, 'EUR') }))}
          columns={shown.map((one) => {
            const title = periodTitle(one.window.period);
            const state = phaseChip(one).label;
            const amount = amountText(one.payableMinor, 'EUR');
            return {
              key: one.window.period,
              label: dayShortMonth(one.window.period),
              says: `${title} : ${amount}, ${state.toLowerCase()}`,
              parts: [
                {
                  key: 'pay',
                  value: one.payableMinor,
                  colour: 'var(--nv-ink-muted)',
                  hatched: phaseOf(one) === 'running' || phaseOf(one) === 'to_validate',
                },
              ],
              handlers: tip.bind({ title, text: `${amount} · ${state}` }),
            };
          })}
        />
        {tip.element}
      </div>
    </Panel>
  );
}

/** One period: its name, net and statements on the line beneath; its state; one amount. */
function PeriodRow({ summary, onOpen }: { summary: PayPeriodSummary; onOpen: () => void }): JSX.Element {
  const { window } = summary;
  const amount = periodAmount(summary);
  const net = `${amountText(summary.netMinor, 'EUR')} de net`;
  const counts = countsLine(summary.statements);
  const sub = !summary.ended
    ? [`${net} à ce jour`, `se valide à partir du ${dayMonthText(opensOn(window))}`]
    : [
        // The pill says its state, and Quinzaine who closed it and when: the line repeats neither (GES-20).
        net,
        counts,
        // What is left to pay is said apart from what already went: never one sum of both.
        summary.paidMinor > 0 && phaseOf(summary) !== 'paid'
          ? `déjà versé ${amountText(summary.paidMinor, 'EUR')}`
          : '',
      ];
  return (
    <button type="button" className="py-period nv-tap" onClick={onOpen}>
      <span>
        <span className="py-period__name nv-num">{periodTitle(window.period)}</span>
        <span className="py-period__sub nv-num">{sub.filter((part) => part !== '').join(' · ')}</span>
      </span>
      <Chip chip={phaseChip(summary)} />
      <span className="py-period__amount nv-num">
        {amountText(amount.minor, 'EUR')}
        <small>{amount.what}</small>
      </span>
      <span className="py-period__go" aria-hidden="true" />
    </button>
  );
}
