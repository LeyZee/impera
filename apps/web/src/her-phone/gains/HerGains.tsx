import type { CreatorEarnings, CreatorEarningsTotal, EarningsPeriod } from '@impera/contracts';
import { useState, type JSX } from 'react';

import { HerHead, Row, Rows } from '../parts';

import { Bars } from './Bars';
import { barsAround, endAround, type Bar } from './scale';

import { addDays, dayOf, longDay } from '@/scheduling/time';
import { useNow } from '@/scheduling/useNow';
import { EarningRing } from '@/screens/sales/EarningRing';
import { Lines, PATH_COLOURS, PeriodChoice, useAgainst } from '@/screens/sales/EarningsPage';
import { useCreatorEarnings } from '@/screens/sales/api';
import {
  countsOf,
  daysOf,
  kindsOf,
  partOf,
  pathOf,
  periodName,
  SALES_ZONE,
  shareText,
  stepAmount,
  stepDay,
} from '@/screens/sales/earnings-view';
import '@/screens/sales/earnings.css';
import { Dialog } from '@/shell/Dialog';
import { Icon } from '@/shell/Icon';
import { Page } from '@/shell/layout';
import { Failure, Skeleton, SkeletonCard } from '@/shell/states';

/**
 * Gains on her phone (ADR 0157; maquette validée par Charles le 24/12): one figure, her part; its days in bars her
 * finger reads; then where her fans' money went. What earned it, her fans and each sale open from there. Every amount
 * is Reveal's, never who sold.
 */
export function HerGains(): JSX.Element {
  const [period, setPeriod] = useState<EarningsPeriod>('month');
  const [day, setDay] = useState<string | null>(null);
  const earnings = useCreatorEarnings(period, day);
  const today = dayOf(useNow(), SALES_ZONE);
  // Never the last period's figures under the name of one that could not be read (recette L08-E22).
  const stale = earnings.data === undefined || earnings.isPlaceholderData;
  const failed = stale && (earnings.isError || earnings.fetchStatus === 'paused');
  const read = failed ? undefined : earnings.data;
  return (
    <Page className="hp-page hp-gains">
      <HerHead title="Tes gains" />
      <PeriodChoice
        period={period}
        onPick={(next) => {
          setPeriod(next);
          setDay(null);
        }}
      />
      {read !== undefined ? (
        <Shown key={read.period} read={read} today={today} onDay={setDay} />
      ) : failed ? (
        <>
          <Failure
            onRetry={() => {
              void earnings.refetch();
            }}
          />
          {day === null ? null : (
            <button
              type="button"
              className="nv-btn nv-btn--plain"
              onClick={() => {
                setDay(null);
              }}
            >
              Revenir à aujourd’hui
            </button>
          )}
        </>
      ) : (
        <Skeleton label="Chargement de ta part…">
          <SkeletonCard lines={3} />
          <SkeletonCard lines={5} />
        </Skeleton>
      )}
    </Page>
  );
}

/** The bars of what is shown: the period's own days, or the week around a day alone. */
function useBars(read: CreatorEarnings, today: string): { bars: readonly Bar[]; lit: number | null } {
  const alone = read.period === 'day';
  const end = endAround(read.from, today);
  const month = useCreatorEarnings('month', alone ? end : null);
  const before = useCreatorEarnings('month', alone ? addDays(`${end.slice(0, 7)}-01`, -1) : null);
  if (alone) {
    if (month.data === undefined || month.isPlaceholderData) return { bars: [], lit: null };
    const months =
      before.data === undefined || before.isPlaceholderData ? [month.data] : [before.data, month.data];
    const bars = barsAround(months, end);
    return { bars, lit: bars.findIndex((bar) => bar.day === read.from) };
  }
  const bars = daysOf(read, today);
  return { bars, lit: read.latest ? bars.length - 1 : null };
}

function Shown({
  read,
  today,
  onDay,
}: {
  read: CreatorEarnings;
  today: string;
  onDay: (day: string | null) => void;
}): JSX.Element {
  const [at, setAt] = useState<number | null>(null);
  const [open, setOpen] = useState<'kinds' | 'sales' | null>(null);
  const against = useAgainst(read, today, true);
  const { bars, lit } = useBars(read, today);
  const bar = at === null ? undefined : bars[at];
  const kinds = kindsOf(read);
  const counts = countsOf(read);
  const name = periodName(read, today);
  return (
    <>
      <section className="hp-big" aria-label="Ta part">
        <div className="hp-big__period" role="group" aria-label="Changer de période">
          <button
            type="button"
            className="hp-round"
            aria-label="Période précédente"
            onClick={() => {
              onDay(stepDay(read, -1));
            }}
          >
            <Icon name="back" size={20} />
          </button>
          <p aria-live={bar === undefined ? 'polite' : 'off'}>
            Ta part, {bar === undefined ? name.toLowerCase() : longDay(bar.day)}
          </p>
          <button
            type="button"
            className="hp-round"
            aria-label="Période suivante"
            disabled={read.latest}
            onClick={() => {
              onDay(stepDay(read, 1));
            }}
          >
            <Icon name="next" size={20} />
          </button>
        </div>
        <strong className="hp-big__value nv-num" data-long={partOf(read).length > 10 || undefined}>
          {bar === undefined ? partOf(read) : stepAmount(bar.minor, bar.currency)}
        </strong>
        {against === null && !read.estimated ? null : (
          // The words are the period's: a day under her finger has none, and nothing moves.
          <p className="hp-big__note">
            {bar === undefined ? (against ?? 'Estimé, la période court encore') : '\u00a0'}
          </p>
        )}
        {bars.length < 2 ? null : <Bars bars={bars} lit={lit} at={at} onRead={setAt} />}
      </section>
      {read.totals.map((total) => (
        <Split key={total.currency} total={total} />
      ))}
      <Rows label="Le détail">
        {kinds === null ? null : (
          <Row
            icon="money"
            title="Ce qui te rapporte"
            onOpen={() => {
              setOpen('kinds');
            }}
          />
        )}
        <Row icon="fans" title="Tes fans" link={{ to: '/chiffres/fans' }} />
        <Row
          icon="sales"
          title="Tes ventes"
          end={counts?.split(' · ')[0] ?? null}
          onOpen={() => {
            setOpen('sales');
          }}
        />
      </Rows>
      {open === 'kinds' && kinds !== null ? (
        <Dialog
          title="Ce qui te rapporte"
          lead={name}
          onClose={() => {
            setOpen(null);
          }}
        >
          <EarningRing
            title="Ce qui te rapporte"
            parts={kinds.parts}
            middle={{ value: partOf(read), words: 'pour toi' }}
            format={(minor) => stepAmount(minor, kinds.currency)}
          />
        </Dialog>
      ) : open === 'sales' ? (
        <Dialog
          title="Tes ventes"
          lead={name}
          onClose={() => {
            setOpen(null);
          }}
        >
          <Lines earnings={read} />
        </Dialog>
      ) : null}
    </>
  );
}

/** Where her fans' money went, in one line and its four words: her in ink, the agency, Reveal and the VAT beside. */
function Split({ total }: { total: CreatorEarningsTotal }): JSX.Element {
  const steps = [...pathOf(total)].reverse();
  const colour = (part: (typeof steps)[number]['part']): string =>
    part === 'creator' ? 'var(--nv-ink)' : PATH_COLOURS[part];
  // More given back than came in: the parts are said, never drawn.
  const drawn = total.grossInclVatMinor > 0 && steps.every((step) => step.minor >= 0);
  const share = { creator: total.shareOfNetBp, agency: total.agencyShareOfNetBp, platform: null, vat: null };
  return (
    <section className="hp-card hp-split" aria-label="Où va l’argent de tes fans">
      <h2 className="nv-h3">Sur {stepAmount(total.grossInclVatMinor, total.currency)} payés par tes fans</h2>
      {drawn ? (
        <div className="hp-split__bar" aria-hidden="true">
          {steps
            .filter((step) => step.minor > 0)
            .map((step) => (
              <i key={step.part} style={{ flexGrow: step.minor, background: colour(step.part) }} />
            ))}
        </div>
      ) : null}
      <ul>
        {steps.map((step) => (
          <li key={step.part}>
            <i style={{ background: colour(step.part) }} aria-hidden="true" />
            <span>
              {step.label}
              {share[step.part] === null ? null : (
                <small className="nv-num"> {shareText(share[step.part])} du net</small>
              )}
            </span>
            <b className="nv-num">{stepAmount(step.minor, total.currency)}</b>
          </li>
        ))}
      </ul>
    </section>
  );
}
