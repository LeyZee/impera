import {
  EARNINGS_PERIODS,
  type CreatorEarnings,
  type CreatorEarningsLine,
  type CreatorEarningsTotal,
  type EarningsPeriod,
} from '@impera/contracts';
import { useId, useRef, useState, type JSX, type KeyboardEvent } from 'react';

import { EarningRing } from './EarningRing';
import { FiguresNav } from './FiguresNav';
import { useCreatorEarnings } from './api';
import {
  countsOf,
  lineAmount,
  partOf,
  pathOf,
  daysOf,
  kindsOf,
  PERIOD_LABELS,
  periodName,
  refundOf,
  SALE_TYPE_WORDS,
  SALES_ZONE,
  shareText,
  stepAmount,
  stepDay,
  type PathPart,
} from './earnings-view';
import './earnings.css';

import { addDays, clockAt, dayOf, longDay } from '@/scheduling/time';
import '@/scheduling/scheduling.css';
import { useNow } from '@/scheduling/useNow';
import { herMonth } from '@/screens/today/day/money';
import { Icon } from '@/shell/Icon';
import { Answer } from '@/shell/answer/Answer';
import { Columns } from '@/shell/figures/figures';
import { useFloatingTip } from '@/shell/figures/tip';
import { Page, PageHeader, Panel, PanelSection } from '@/shell/layout';
import { Empty, Failure, Skeleton, SkeletonCard } from '@/shell/states';

/** « ven. 20 nov. »: a sale's day, short, so every line's label starts at the same place. */
const SALE_DAY = new Intl.DateTimeFormat('fr-FR', {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  timeZone: SALES_ZONE,
});
const DAY_MONTH = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const dayMonth = (day: string): string => DAY_MONTH.format(new Date(`${day}T00:00:00Z`));
const dayOfSale = (at: string): string => SALE_DAY.format(new Date(at));

const STEPS: Readonly<Record<string, 1 | -1>> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };

/**
 * Chiffres › Gains, the creator's (CR-04, ADR 0157, Charles: « transparence à fond »; « ok maquette » du 23/12): what she
 * earns over a day, a fortnight or a month, large, against the month before and day by day; then where her fans' money
 * went and what earned it, a ring each; then each sale, whose own path unfolds. Every amount is Reveal's. Never who
 * sold: the server sends none of it. While the period runs, the amounts are « estimés ».
 */
export function EarningsPage(): JSX.Element {
  const [period, setPeriod] = useState<EarningsPeriod>('month');
  const [day, setDay] = useState<string | null>(null);
  const earnings = useCreatorEarnings(period, day);
  const today = dayOf(useNow(), SALES_ZONE);
  // The period she picked could not be read (recette L08-E22): never the last one's figures under its name. Offline,
  // the read waits (`paused`) rather than fails: the page says so rather than loading for ever (recette L04-12), with
  // the choice kept so she can go back.
  const stale = earnings.data === undefined || earnings.isPlaceholderData;
  const failed = stale && (earnings.isError || earnings.fetchStatus === 'paused');
  const read = failed ? undefined : earnings.data;
  return (
    <Page>
      <PageHeader
        title="Gains"
        tabs={<FiguresNav />}
        controls={
          <div className="vt-earn__bar">
            {read === undefined ? null : <PeriodSteps read={read} today={today} onDay={setDay} />}
            <PeriodChoice
              period={period}
              onPick={(next) => {
                setPeriod(next);
                setDay(null);
              }}
            />
          </div>
        }
      />
      {read !== undefined ? (
        <Earnings key={`${read.period}${read.from}`} read={read} today={today} />
      ) : failed ? (
        <Failure
          onRetry={() => {
            void earnings.refetch();
          }}
        />
      ) : (
        <Skeleton label="Chargement de ta part…">
          <SkeletonCard lines={3} />
          <SkeletonCard lines={5} />
        </Skeleton>
      )}
    </Page>
  );
}

/** The period shown, a step before, a step after, and the way back to now. */
function PeriodSteps({
  read,
  today,
  onDay,
}: {
  read: CreatorEarnings;
  today: string;
  onDay: (day: string | null) => void;
}): JSX.Element {
  return (
    <div className="sc-week" role="group" aria-label="Changer de période">
      <button
        type="button"
        className="sc-arrow"
        aria-label="Période précédente"
        title="Période précédente"
        onClick={() => {
          onDay(stepDay(read, -1));
        }}
      >
        <Icon name="back" />
      </button>
      <p className="sc-week__label nv-swap" key={`${read.period}${read.from}`} aria-live="polite">
        {periodName(read, today)}
      </p>
      <button
        type="button"
        className="sc-arrow"
        aria-label="Période suivante"
        title="Période suivante"
        disabled={read.latest}
        onClick={() => {
          onDay(stepDay(read, 1));
        }}
      >
        <Icon name="next" />
      </button>
      {read.latest ? null : (
        <button
          type="button"
          className="nv-btn nv-btn--plain nv-btn--sm sc-week__back nv-swap"
          onClick={() => {
            onDay(null);
          }}
        >
          Revenir à aujourd’hui
        </button>
      )}
    </div>
  );
}

/** One period of hers, read. */
function Earnings({ read, today }: { read: CreatorEarnings; today: string }): JSX.Element {
  const against = useAgainst(read, today);
  const meta = [countsOf(read), read.estimated ? 'estimé, la période court encore' : null]
    .filter((part) => part !== null)
    .join(' · ');
  const kinds = kindsOf(read);
  return (
    <div className="vt-earn nv-enter">
      <Answer
        label={read.period === 'day' ? 'Ta part de la journée' : 'Ta part'}
        value={partOf(read)}
        beside={
          read.period === 'day' || read.days.length === 0 ? null : <DayColumns read={read} today={today} />
        }
      >
        {against === null && meta === '' ? null : (
          <>
            {against === null ? null : <span className="vt-earn__against">{against}</span>}
            {meta}
          </>
        )}
      </Answer>
      {read.totals.length === 0 ? null : (
        <div className="vt-earn__rings">
          {read.totals.map((total) => (
            <Path key={total.currency} total={total} several={read.totals.length > 1} />
          ))}
          {kinds === null ? null : (
            <EarningRing
              title="Ce qui te rapporte"
              parts={kinds.parts}
              middle={{ value: partOf(read), words: 'pour toi' }}
              format={(minor) => stepAmount(minor, kinds.currency)}
            />
          )}
        </div>
      )}
      <Panel title={read.lines.length === 0 ? undefined : 'Tes ventes'}>
        <PanelSection>
          <Lines earnings={read} />
        </PanelSection>
      </Panel>
    </div>
  );
}

/** « 86 € de plus qu'octobre au même jour »: only for the month under way, whose month before is read too. */
export function useAgainst(read: CreatorEarnings, today: string, plain = false): string | null {
  const months = read.period === 'month' && read.latest;
  const previous = useCreatorEarnings('month', months ? addDays(read.from, -1) : null);
  if (!months || previous.data === undefined || previous.isPlaceholderData) return null;
  const { against, before } = herMonth(read, previous.data, today);
  // Her phone says a comparison, or nothing: never why there is none (Design, 25/12).
  return against === null || (plain && before === null)
    ? null
    : [against.gap, against.text].filter((one) => one !== null).join(' ');
}

/** Her part, day by day, in the currency she sold most in; the day under her finger says its amount. */
function DayColumns({ read, today }: { read: CreatorEarnings; today: string }): JSX.Element {
  const tip = useFloatingTip();
  const all = daysOf(read, today);
  // Today before its first sale has no bar yet: the axis ends under the last one drawn.
  const days = all.length > 1 && all.at(-1)?.minor === 0 ? all.slice(0, -1) : all;
  return (
    <div className="vt-earn__days">
      <Columns
        label="Ta part jour par jour : flèches pour passer d’un jour à l’autre"
        top={Math.max(1, ...days.map((one) => one.minor))}
        ticks={[]}
        columns={days.map((one, index) => {
          const amount = stepAmount(one.minor, one.currency);
          return {
            key: one.day,
            label: index === 0 || index === days.length - 1 ? dayMonth(one.day) : '',
            says: `${longDay(one.day)} : ${amount} pour toi`,
            parts: [{ key: 'her', colour: 'var(--nv-money-creator)', value: one.minor }],
            handlers: tip.bind({ title: longDay(one.day), text: `${amount} pour toi` }),
          };
        })}
      />
      {tip.element}
    </div>
  );
}

/** Jour, Quinzaine, Mois: one choice, the arrows walking it as a radio group. */
export function PeriodChoice({
  period,
  onPick,
}: {
  period: EarningsPeriod;
  onPick: (period: EarningsPeriod) => void;
}): JSX.Element {
  const group = useRef<HTMLDivElement>(null);
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    const step = STEPS[event.key];
    if (step === undefined) return;
    event.preventDefault();
    const at = EARNINGS_PERIODS.indexOf(period);
    const next = EARNINGS_PERIODS[(at + step + EARNINGS_PERIODS.length) % EARNINGS_PERIODS.length];
    if (next === undefined) return;
    group.current?.querySelector<HTMLButtonElement>(`[data-value="${next}"]`)?.focus();
    onPick(next);
  };
  return (
    <div
      ref={group}
      className="nv-seg nv-glass nv-glass--thin vt-earn__seg"
      role="radiogroup"
      aria-label="Période"
      style={{
        '--nv-seg-count': EARNINGS_PERIODS.length,
        '--nv-seg-index': EARNINGS_PERIODS.indexOf(period),
      }}
      onKeyDown={onKeyDown}
    >
      <span className="nv-seg__thumb nv-glass nv-glass--thin" aria-hidden="true" />
      {EARNINGS_PERIODS.map((value) => (
        <button
          key={value}
          type="button"
          role="radio"
          className="nv-seg__opt"
          data-value={value}
          aria-checked={value === period}
          tabIndex={value === period ? 0 : -1}
          onClick={() => {
            onPick(value);
          }}
        >
          {PERIOD_LABELS[value]}
        </button>
      ))}
    </div>
  );
}

export const PATH_COLOURS: Readonly<Record<PathPart, string>> = {
  vat: 'var(--nv-series-other)',
  platform: 'color-mix(in oklab, var(--nv-series-other) 50%, var(--nv-plate))',
  agency: 'var(--nv-money-agency)',
  creator: 'var(--nv-money-creator)',
};

/**
 * Where the money of her fans went over the period, in one currency: the VAT and Reveal in greys, the agency, her, the
 * agency's part and hers with their share of the net. A period where more was given back than came in has no ring: its
 * steps are said in lines.
 */
function Path({ total, several }: { total: CreatorEarningsTotal; several: boolean }): JSX.Element {
  const title = several ? `Ce que tes fans ont payé, en ${total.currency}` : 'Ce que tes fans ont payé';
  const steps = pathOf(total);
  if (total.grossInclVatMinor > 0 && steps.every((step) => step.minor >= 0))
    return (
      <EarningRing
        title={title}
        middle={{ value: stepAmount(total.grossInclVatMinor, total.currency), words: 'payés' }}
        format={(minor) => stepAmount(minor, total.currency)}
        parts={[...steps].reverse().map((step) => {
          const share = step.part === 'creator' ? total.shareOfNetBp : total.agencyShareOfNetBp;
          return {
            key: step.part,
            label: step.label,
            colour: PATH_COLOURS[step.part],
            minor: step.minor,
            ...((step.part === 'creator' || step.part === 'agency') && share !== null
              ? { note: `${shareText(share)} du net` }
              : {}),
          };
        })}
      />
    );
  return (
    <section className="nv-plate nv-plate--pad vt-ring" aria-label={title}>
      <h2 className="nv-h3 vt-ring__title">{title}</h2>
      <dl className="vt-path">
        {[{ part: 'paid', label: 'Payé', minor: total.grossInclVatMinor }, ...steps].map((step) => (
          <div key={step.part}>
            <dt>{step.label}</dt>
            <dd className="nv-num">{stepAmount(step.minor, total.currency)}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/** How many sales show before she asks for the rest: a month holds hundreds. */
const FIRST_LINES = 8;

/** Each sale of the period, the newest first: when, what, the fan when Impera knows him, what he paid and her part. */
export function Lines({ earnings }: { earnings: CreatorEarnings }): JSX.Element {
  const [all, setAll] = useState(false);
  if (earnings.lines.length === 0) {
    return <Empty icon={<Icon name="money" size={20} />} title="Aucune vente sur cette période." />;
  }
  const many = earnings.period !== 'day';
  const shown = all ? earnings.lines : earnings.lines.slice(0, FIRST_LINES);
  return (
    <>
      <ul className={many ? 'vt-earn__lines is-dated' : 'vt-earn__lines'}>
        {shown.map((line, index) => (
          <Line key={`${line.occurredAt}-${String(index)}`} line={line} dated={many} />
        ))}
      </ul>
      {shown.length === earnings.lines.length ? null : (
        <button
          type="button"
          className="nv-btn nv-btn--plain nv-btn--sm vt-earn__all"
          onClick={() => {
            setAll(true);
          }}
        >
          Tout voir
        </button>
      )}
      {earnings.linesOmitted === 0 || shown.length < earnings.lines.length ? null : (
        <p className="vt-earn__none">
          Et {String(earnings.linesOmitted)} ventes plus anciennes, comptées dans ta part.
        </p>
      )}
    </>
  );
}

/** One sale: a press unfolds its own path, its share of the net beside her part. */
function Line({ line, dated }: { line: CreatorEarningsLine; dated: boolean }): JSX.Element {
  const [open, setOpen] = useState(false);
  const detail = useId();
  const refund = line.event === 'refund';
  const from = refundOf(line, dayOf(line.occurredAt, SALES_ZONE));
  return (
    <li className={refund ? 'vt-earn__line is-refund' : 'vt-earn__line'}>
      <button
        type="button"
        className="vt-earn__row"
        aria-expanded={open}
        aria-controls={detail}
        onClick={() => {
          setOpen((before) => !before);
        }}
      >
        <span className="vt-earn__when nv-num">
          {dated ? `${dayOfSale(line.occurredAt)} · ` : ''}
          {clockAt(line.occurredAt, SALES_ZONE)}
        </span>
        <span className="vt-earn__what">
          <b>{refund ? 'Remboursement' : SALE_TYPE_WORDS[line.saleType]}</b>
          {from === null ? null : <span className="vt-earn__fan">{from}</span>}
          {line.fanName === null ? null : <span className="vt-earn__fan">{line.fanName}</span>}
        </span>
        <span className="vt-earn__paid nv-num">
          {refund ? 'rendu ' : 'payé '}
          {stepAmount(line.grossInclVatMinor, line.currency)}
        </span>
        <span className="vt-earn__amount nv-num">{lineAmount(line)}</span>
        <Icon name="expand" className="vt-earn__chev" />
      </button>
      {open ? (
        <ul id={detail} className="vt-earn__detail nv-swap">
          {pathOf(line).map((step) => (
            <li key={step.part}>
              <span className="nv-key" style={{ '--_c': PATH_COLOURS[step.part] }} aria-hidden="true" />
              {step.label}
              <span className="nv-num">
                {/* The same signs as the period's path: what goes elsewhere with « − », hers bare (L04-21). */}
                {step.part === 'creator' ? '' : '−'}
                {stepAmount(step.minor, line.currency)}
                {step.part === 'creator' && line.shareOfNetBp !== null
                  ? ` · ${shareText(line.shareOfNetBp)} du net`
                  : ''}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
    </li>
  );
}
