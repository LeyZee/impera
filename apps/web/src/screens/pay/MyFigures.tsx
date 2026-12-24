import type { BonusTier, CommissionStatement, Currency, MyFigures, PayrollPeriod } from '@impera/contracts';
import { Link } from '@tanstack/react-router';
import type { JSX } from 'react';

import { useCurrentPeriod } from './data';
import './my-figures.css';

import { useMyFigures, usePayPeriod } from '@/payroll/api';
import { besidesLine, roundAmountText, tierProgress } from '@/payroll/model';
import {
  barHeight,
  barLabelled,
  bestSlot,
  changeText,
  changeWords,
  figuresCurrency,
  fortnightBars,
  fortnightChange,
  hasMoneyKinds,
  hasOtherCurrency,
  hasRecords,
  heatGrid,
  heatSlots,
  hourEndText,
  hourText,
  moneySlices,
  netIn,
  recordToday,
  slotWords,
  tierShare,
  WEEKDAY_NAMES,
  WEEKDAY_SHORT,
  type DayBar,
  type HeatCell,
} from '@/payroll/my-figures';
import { useEstimatedCommission, useReports } from '@/reports/api';
import { amountText, periodLine, periodSums } from '@/reports/model';
import { Medal } from '@/rewards/Medal';
import { tierMedals } from '@/rewards/metals';
import { cityOf, dayNumber, longDay } from '@/scheduling/time';
import { sharesOf } from '@/screens/dashboard/agency/view';
import { Chevron, CountUp } from '@/screens/dashboard/parts';
import { Fold } from '@/shell/Fold';
import { Icon } from '@/shell/Icon';
import { Donut, useLit } from '@/shell/figures/figures';
import { useFloatingTip, type FloatingTip } from '@/shell/figures/tip';
import { Panel } from '@/shell/layout';

/*
 * « Mes chiffres » (CHF-01, ADR 0104 § A): the member's own figures, in the hand of the agency's Dashboard. Their own
 * only: never a ranking, a team's mean, the agency's share nor a fan. A fall is said in neutral ink, never in red
 * (§ 10); the days' list of « Mes ventes lues » is these charts' table.
 *
 * One colour a nature of figure, the same on every card (`my-figures.css`): rose what the member sells, blue the way
 * to a tier, gold a record. The figures themselves stay in ink; every one of them explains itself under the pointer.
 */

/** A card's name with the dot of what it counts. */
function Named({ kind, children }: { kind: 'sales' | 'tier'; children: string }): JSX.Element {
  return (
    <>
      <i className="mf-dot" data-kind={kind} aria-hidden="true" />
      {children}
    </>
  );
}

const counted = (count: number, one: string, many: string): string =>
  `${String(count)}\u00a0${count > 1 ? many : one}`;

/**
 * Where a net comes from (ADR 0118 § 10): the sales read, and the shifts counted from their validated report. A report
 * gives a total, never its sales: it is named for what it is, never added to the sales' count.
 */
function sourceRows(sales: number, reports: number): (readonly [string, string])[] {
  return [
    ...(sales > 0 || reports === 0 ? [['Ventes', String(sales)] as const] : []),
    ...(reports === 0 ? [] : [['Rapports validés', String(reports)] as const]),
  ];
}

const sourceText = (sales: number, reports: number): string =>
  [
    ...(sales > 0 || reports === 0 ? [counted(sales, 'vente', 'ventes')] : []),
    ...(reports === 0 ? [] : [counted(reports, 'rapport validé', 'rapports validés')]),
  ].join(' · ');

/** What a day's bar says under the pointer. */
function dayTip(bar: DayBar, currency: Currency): Parameters<FloatingTip['bind']>[0] {
  const day = longDay(bar.day);
  return {
    title: `${day.charAt(0).toUpperCase()}${day.slice(1)}`,
    rows: [
      ['Net', amountText(bar.netMinor, currency)],
      ...sourceRows(bar.sales, bar.reports),
      ...(bar.refunds === 0 ? [] : [['Remboursements', String(bar.refunds)] as const]),
    ],
    ...(bar.reports === 0 ? {} : { aside: 'Un rapport validé compte au jour de son shift, pour son total.' }),
  };
}

/** The fortnight's days as bars, the days ahead as a floor: `tall` on Commissions, a strip on Aujourd'hui. */
function DayBars({
  bars,
  currency,
  tip,
  tall,
}: {
  bars: readonly DayBar[];
  currency: Currency;
  tip: FloatingTip;
  tall: boolean;
}): JSX.Element {
  const max = Math.max(0, ...bars.map((bar) => bar.netMinor));
  return (
    <div
      className="mf-bars"
      data-tall={tall}
      role="img"
      aria-label="Ton net jour par jour sur la quinzaine en cours"
    >
      {bars.map((bar, index) => (
        <div
          key={bar.day}
          className="mf-bar"
          data-today={bar.today}
          data-ahead={bar.ahead}
          data-best={bar.netMinor === max && max > 0}
          style={{ '--_h': barHeight(bar.netMinor, max), '--nv-i': index }}
          {...(bar.ahead ? {} : tip.bind(dayTip(bar, currency), { beside: true }))}
          tabIndex={bar.ahead ? undefined : 0}
        >
          <span className="mf-bar__col">
            {tall && barLabelled(bars, index) ? (
              <span className="mf-bar__value nv-num">{roundAmountText(bar.netMinor, currency)}</span>
            ) : null}
            <i className="mf-bar__fill" />
          </span>
          {tall ? (
            <span className="mf-bar__day nv-num" aria-hidden="true">
              {dayNumber(bar.day)}
            </span>
          ) : null}
        </div>
      ))}
    </div>
  );
}

/** The change against the fortnight before, stopped at the same day: neutral ink whichever way it goes. */
function Change({ change }: { change: number | null }): JSX.Element | null {
  if (change === null) return null;
  return (
    <p className="mf-change">
      {change === 0 ? null : (
        <>
          <Icon name={change > 0 ? 'up' : 'down'} size={16} className="mf-arrow" />
          <b className="nv-num">{changeText(change)}</b>{' '}
        </>
      )}
      {changeWords(change)}
    </p>
  );
}

/** The tiers his fortnight is counted with: his statement's own, else the period's. */
export const tiersOf = (period: PayrollPeriod | undefined): readonly BonusTier[] =>
  period?.statements[0]?.rules.bonusTiers ?? period?.bonusTiers?.tiers ?? [];

/** The week as a grid of one hue: every hour on a wide screen (`by` 1), eight slots of three hours on a narrow one. */
function HeatGrid({
  grid,
  by,
  currency,
  tip,
}: {
  grid: readonly (readonly HeatCell[])[];
  by: 1 | 3;
  currency: Currency;
  tip: FloatingTip;
}): JSX.Element {
  const max = Math.max(0, ...grid.flat().map((cell) => cell.netMinor));
  const columns = 24 / by;
  return (
    <div className="mf-heat" data-by={by} role="img" aria-label="Ton net par jour de la semaine et par heure">
      <span aria-hidden="true" />
      {Array.from({ length: columns }, (_, column) => (
        <span key={column} className="mf-heat__hour" aria-hidden="true">
          {by === 3 || column % 3 === 0 ? hourText(column * by) : ''}
        </span>
      ))}
      {grid.map((row, day) => (
        <div key={WEEKDAY_NAMES[day]} className="mf-heat__row" role="presentation">
          <span className="mf-heat__day" aria-hidden="true">
            {WEEKDAY_SHORT[day]}
          </span>
          {row.map((cell, column) => (
            <span
              key={column}
              className="mf-heat__cell"
              data-best={cell.netMinor === max && max > 0}
              style={{ '--_h': max <= 0 ? 0 : Math.max(0, cell.netMinor) / max }}
              {...tip.bind(
                {
                  title: `${WEEKDAY_NAMES[day] ?? ''}, de ${hourText(column * by)} à ${hourEndText((column + 1) * by)}`,
                  rows: [
                    ['Net', amountText(cell.netMinor, currency)],
                    ['Ventes', String(cell.sales)],
                  ],
                },
                { above: true },
              )}
            />
          ))}
        </div>
      ))}
    </div>
  );
}

/** « Quand je vends » (§ 5): the last eight weeks by weekday and hour, in the member's own zone. */
function Hours({
  figures,
  currency,
  tip,
}: {
  figures: MyFigures;
  currency: Currency;
  tip: FloatingTip;
}): JSX.Element {
  const grid = heatGrid(figures.hours.cells, currency);
  const slot = bestSlot(grid);
  return (
    <Fold
      title="Quand je vends"
      sum={slot !== null && figures.hours.enough ? slotWords(slot) : 'tes 8 dernières semaines'}
    >
      <div className="mf-sec">
        <p className="mf-lead">
          {figures.hours.enough && slot !== null ? (
            <>
              Tu vends le plus <b>{slotWords(slot)}</b> : {String(slot.share)}&nbsp;% de ton net.
            </>
          ) : (
            <>
              Pas encore assez de ventes pour conclure : {counted(figures.hours.sales, 'vente', 'ventes')} sur
              les 30 qu’il faut.
            </>
          )}
        </p>
        <HeatGrid grid={grid} by={1} currency={currency} tip={tip} />
        <HeatGrid grid={heatSlots(grid)} by={3} currency={currency} tip={tip} />
        <div className="mf-heat__scale" aria-hidden="true">
          <span>moins</span>
          <i />
          <span>plus</span>
        </div>
        <p className="mf-note">Heures de ton fuseau ({cityOf(figures.timeZone)}).</p>
      </div>
    </Fold>
  );
}

/**
 * « D'où vient mon argent » (§ 6): the net of the fortnight under way by what was sold, in the Dashboard's ring. A
 * slice lit by the pointer, the keyboard or a tap shows in the middle with its count of sales, no tip over the legend
 * (avis Design 20/11); at rest the middle says the total, « réparti » while some sales wait for their type. A sale
 * whose statement kept no type yet is said « pas encore comptée », never drawn as a zero.
 */
function Money({ figures, currency }: { figures: MyFigures; currency: Currency }): JSX.Element {
  const { lit, setLit, row } = useLit();
  const slices = moneySlices(figures, currency);
  const total = slices.reduce((sum, slice) => sum + slice.cents, 0);
  // Settled together, so the legend adds up to 100 % where each share rounded alone could say 99 or 101.
  const shares = sharesOf(
    slices.map((slice) => slice.cents),
    total,
  );
  const litSlice = lit === null ? undefined : slices[lit];
  const untyped = figures.kinds.untyped;
  const totalText = roundAmountText(total, currency);
  return (
    <Fold title="D’où vient mon argent" sum={'ta quinzaine par type de vente'}>
      <div className="mf-sec">
        {slices.length === 0 ? (
          <p className="mf-note">
            Pas encore compté : la répartition arrive avec ta prochaine vente relevée.
          </p>
        ) : (
          <div className="mf-money">
            <Donut
              label={`Ton net par type de vente : ${slices
                .map((slice, i) => `${slice.label} ${String(shares[i] ?? 0)} %`)
                .join(', ')}`}
              slices={slices.map((slice) => ({ key: slice.key, colour: slice.colour, value: slice.cents }))}
              lit={lit}
              onLit={setLit}
              tipOf={(i) => {
                const slice = slices[i];
                return slice === undefined
                  ? { title: '' }
                  : {
                      title: slice.label,
                      rows: [
                        ['Net', roundAmountText(slice.cents, currency)],
                        ['Part', `${String(shares[i] ?? 0)}\u00a0%`],
                        ['Ventes', String(slice.sales)],
                      ],
                    };
              }}
            >
              {litSlice === undefined ? (
                <>
                  <b
                    className={
                      totalText.length > 7 ? 'nv-donut__value nv-num is-long' : 'nv-donut__value nv-num'
                    }
                  >
                    {totalText}
                  </b>
                  <span className="nv-donut__sub">{untyped > 0 ? 'de net réparti' : 'de net'}</span>
                </>
              ) : (
                <>
                  <b className="nv-donut__value nv-num">{String(shares[lit ?? 0] ?? 0)}&nbsp;%</b>
                  <span className="nv-donut__sub">{litSlice.label}</span>
                  <span className="nv-donut__sub">{counted(litSlice.sales, 'vente', 'ventes')}</span>
                </>
              )}
            </Donut>
            <ul className="nv-breakdown mf-kinds">
              {slices.map((slice, i) => {
                return (
                  <li key={slice.key}>
                    <button
                      type="button"
                      className={lit === i ? 'nv-breakdown__row is-on' : 'nv-breakdown__row'}
                      {...row(i)}
                    >
                      <span className="nv-key" style={{ '--_c': slice.colour }} aria-hidden="true" />
                      <span className="nv-breakdown__label">{slice.label}</span>
                      <span className="nv-breakdown__value nv-num">
                        {roundAmountText(slice.cents, currency)}
                      </span>
                      <span className="nv-breakdown__share nv-num">{String(shares[i] ?? 0)}&nbsp;%</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
        {untyped > 0 && slices.length > 0 ? (
          <p className="mf-note">
            {untyped === 1
              ? '1 vente pas encore comptée par type : elle arrive avec ta prochaine vente relevée.'
              : `${String(untyped)} ventes pas encore comptées par type : elles arrivent avec ta prochaine vente relevée.`}
          </p>
        ) : null}
      </div>
    </Fold>
  );
}

/** « Mes records » (§ 8): the best day and the best fortnight, and what today still lacks to take the first. */
function Records({ figures, tip }: { figures: MyFigures; tip: FloatingTip }): JSX.Element {
  const { bestDay, bestPeriod } = figures.records;
  const today =
    bestDay === null
      ? 0
      : netIn(figures.days.find((day) => day.day === figures.today)?.nets ?? [], bestDay.currency);
  return (
    <Fold
      title="Mes records"
      sum={bestDay === null ? '' : `${amountText(bestDay.netMinor, bestDay.currency)} en un jour`}
    >
      <div className="mf-sec mf-records">
        {bestDay === null ? null : (
          <div
            className="mf-record"
            data-now={recordToday(figures)}
            tabIndex={0}
            {...tip.bind(
              {
                title: 'Ton meilleur jour',
                rows: [
                  ['Record', amountText(bestDay.netMinor, bestDay.currency)],
                  ['Aujourd’hui', amountText(today, bestDay.currency)],
                  ...(recordToday(figures)
                    ? []
                    : [['Il manque', amountText(bestDay.netMinor - today, bestDay.currency)] as const]),
                ],
                text: 'En net vendu, sur une journée.',
              },
              { above: true },
            )}
          >
            <p className="mf-record__label">Meilleur jour, en net vendu</p>
            <p className="mf-record__value nv-num">{amountText(bestDay.netMinor, bestDay.currency)}</p>
            <p className="mf-record__when">
              {recordToday(figures) ? 'Aujourd’hui, et ça continue' : `Le ${longDay(bestDay.day)}`}
            </p>
          </div>
        )}
        {bestPeriod === null ? null : (
          <div
            className="mf-record"
            data-now={bestPeriod.period === figures.period}
            tabIndex={0}
            {...tip.bind(
              {
                title: 'Ta meilleure quinzaine',
                rows: [
                  ['Record', amountText(bestPeriod.netMinor, bestPeriod.currency)],
                  [
                    'Celle en cours',
                    amountText(netIn(figures.nets, bestPeriod.currency), bestPeriod.currency),
                  ],
                ],
                text: 'En net vendu, sur une quinzaine entière.',
              },
              { above: true },
            )}
          >
            <p className="mf-record__label">Meilleure quinzaine, en net vendu</p>
            <p className="mf-record__value nv-num">{amountText(bestPeriod.netMinor, bestPeriod.currency)}</p>
            <p className="mf-record__when">
              {bestPeriod.period === figures.period
                ? 'Celle-ci, en cours'
                : `Quinzaine ${periodLine(bestPeriod.period)}`}
            </p>
          </div>
        )}
        {bestDay !== null && !recordToday(figures) && today > 0 ? (
          <p className="mf-note mf-records__left">
            Aujourd’hui : encore{' '}
            <b className="nv-num">{amountText(bestDay.netMinor - today, bestDay.currency)}</b> pour battre ton
            meilleur jour.
          </p>
        ) : null}
      </div>
    </Fold>
  );
}

/**
 * Commissions › « Ma quinzaine, jour par jour » (ADR 0104 § 3): the fortnight under way against the one before, in
 * the column of the member's statement. Nothing shows without a day of theirs.
 */
export function MyDaysCard(): JSX.Element | null {
  const figures = useMyFigures().data;
  const tip = useFloatingTip();
  if (figures === undefined || figures.days.length === 0) return null;
  const currency = figuresCurrency(figures);
  const net = netIn(figures.nets, currency);
  const sales = figures.days.reduce((sum, day) => sum + day.sales, 0);
  const refunds = figures.days.reduce((sum, day) => sum + day.refunds, 0);
  const reports = figures.days.reduce((sum, day) => sum + day.reports, 0);
  const before = figures.previous === null ? null : netIn(figures.previous.toDateNets, currency);
  return (
    <Panel
      className="nv-enter mf mf-days"
      eyebrow={<Named kind="sales">Ma quinzaine, jour par jour</Named>}
      actions={
        <span
          className="mf-total nv-num"
          tabIndex={0}
          {...tip.bind({
            title: 'Ta quinzaine à ce jour',
            rows: [
              ['Net vendu', amountText(net, currency)],
              ...sourceRows(sales, reports),
              ...(refunds === 0 ? [] : [['Remboursements', String(refunds)] as const]),
              ...(before === null
                ? []
                : [['Au même jour, quinzaine d’avant', amountText(before, currency)] as const]),
            ],
          })}
        >
          {amountText(net, currency)} de net · {sourceText(sales, reports)}
        </span>
      }
    >
      <div className="mf-sec">
        <Change change={fortnightChange(figures, currency)} />
        <DayBars bars={fortnightBars(figures, currency)} currency={currency} tip={tip} tall />
        {hasOtherCurrency(figures, currency) ? (
          <p className="mf-note">
            En {currency} seulement : tes ventes dans une autre devise sont dans «&nbsp;Mes ventes
            lues&nbsp;».
          </p>
        ) : null}
      </div>
      {tip.element}
    </Panel>
  );
}

/**
 * Commissions › « Mes records », « D'où vient mon argent » and « Quand je vends » (ADR 0104 § 5, § 6, § 8), a line each in the card of what
 * he comes for now and then. Each card shows only once it has something of theirs to say.
 */
export function MyFiguresAside(): JSX.Element | null {
  const figures = useMyFigures().data;
  const tip = useFloatingTip();
  if (figures === undefined) return null;
  const hours = figures.hours.sales > 0;
  const records = hasRecords(figures);
  const currency = figuresCurrency(figures);
  const money = hasMoneyKinds(figures, currency);
  if (!hours && !records && !money) return null;
  return (
    <>
      {records ? <Records figures={figures} tip={tip} /> : null}
      {money ? <Money figures={figures} currency={currency} /> : null}
      {hours ? <Hours figures={figures} currency={currency} tip={tip} /> : null}
      {tip.element}
    </>
  );
}
