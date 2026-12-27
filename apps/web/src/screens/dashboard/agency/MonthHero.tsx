import type { AgencyInsights } from '@impera/contracts';
import { Link } from '@tanstack/react-router';
import { useState, type JSX } from 'react';

import { CountUp } from '../parts';

import { Change } from './Change';
import {
  beforeTitle,
  factsOf,
  goalWordsOf,
  measuresOf,
  periodNames,
  standingOf,
  stepTitle,
  ticksOf,
  type MeasureKey,
} from './trend';
import type { Unread } from './unread';
import { useNarrow } from './useNarrow';

import { Segment } from '@/creators/persona/fields';
import { Icon } from '@/shell/Icon';
import { PeriodChart } from '@/shell/figures/period/PeriodChart';

/**
 * The large chart of the Dashboard (maquette « façon Reveal », Charles 24/12): the period's figure in ink and how it
 * stands against the one before, over its running total in neon, its projection and the whole of the period before. The
 * same frame reads step by step, and draws, flat and in ink, the figure of the card the hand picked.
 */
export function MonthHero({
  insights,
  shown,
  onShow,
  daySaid,
  unread,
}: {
  insights: AgencyInsights;
  /** The figure drawn: the revenue, or a card's. */
  shown: MeasureKey;
  onShow: (key: MeasureKey) => void;
  /** The morning's point says today and yesterday under the chart: not twice. */
  daySaid: boolean;
  /** Sales the revenue does not count yet, the owner's to mend; null when all is counted or for anyone else. */
  unread: Unread | null;
}): JSX.Element {
  const [picked, setPicked] = useState<'total' | 'step'>('total');
  const narrow = useNarrow();
  const { trend, span } = insights;
  const measures = measuresOf(insights);
  const measure = measures.find((one) => one.key === shown && one.read !== null) ?? measures[0];
  const read = measure.read ?? trend.revenue;
  const revenue = measure.key === 'revenue';
  const mode = measure.mean ? 'step' : picked;
  const names = periodNames(insights);
  const standing = standingOf(insights, measure);
  const total = read.total ?? 0;
  // Half a period before is not one to compare with: its curve stays out as its change does.
  const before = read.previousSteps.every((one) => one === null) ? null : read.previousSteps;
  const compared = mode === 'total' && before?.includes(null) === true ? null : before;
  return (
    <section className="cnl-chart nv-plate" aria-label="Le chiffre d’affaires de la période">
      <div className="cnl-chart__head">
        <div className="cnl-chart__figure">
          <span className="cnl-chart__label">
            {measure.label}, {names.now}
            {revenue ? null : (
              <button
                type="button"
                className="nv-btn nv-btn--soft nv-btn--sm"
                onClick={() => {
                  onShow('revenue');
                }}
              >
                <Icon name="back" />
                Chiffre d’affaires
              </button>
            )}
          </span>
          <CountUp className="cnl-chart__value" value={total} format={measure.format} />
          <span className="cnl-chart__versus">
            {standing.kind === 'moved' ? <Change change={standing.change} /> : null}
            {standing.text}
          </span>
          {unread === null ? null : (
            <Link to="/reglages/ventes" className="cnl-chart__unread" data-tone={unread.tone}>
              <span className={`nv-dot nv-tone--${unread.tone}`} aria-hidden="true" />
              <span>{unread.text}</span>
            </Link>
          )}
        </div>
        {measure.mean ? null : (
          <div className="cnl-chart__mode">
            <Segment<'total' | 'step'>
              label="Lecture du graphique"
              value={picked}
              options={[
                { value: 'total', label: 'Cumulé' },
                { value: 'step', label: trend.unit === 'hour' ? 'Par heure' : 'Par jour' },
              ]}
              onChange={setPicked}
            />
          </div>
        )}
        <p className="cnl-chart__facts nv-num">
          {factsOf(insights, measure, mode === 'step', daySaid).map((fact) => (
            <span key={fact.after}>
              {fact.before} <b>{fact.value}</b> {fact.after}
            </span>
          ))}
        </p>
      </div>
      <PeriodChart
        // A new period or figure draws in; the same one read again does not.
        key={`${insights.from}-${insights.to}-${measure.key}-${mode}`}
        label={`${measure.label}${mode === 'total' ? ' cumulé' : trend.unit === 'hour' ? ' par heure' : ' par jour'}, ${names.now} : ${measure.format(total)}${
          read.projected === null ? '' : `, projection ${measure.about(read.projected)}`
        }${read.previousWhole === null ? '' : `. ${names.before} : ${measure.format(read.previousWhole)}`}`}
        mode={mode}
        slots={trend.slots}
        now={read.steps}
        total={total}
        before={compared}
        projected={read.projected}
        goal={revenue ? trend.aim.goalMinor : null}
        goalWords={revenue ? goalWordsOf(insights) : null}
        average={trend.unit === 'hour' ? null : read.average}
        unit={measure.unit}
        names={names}
        format={measure.format}
        brief={measure.brief}
        about={measure.about}
        title={(index) => stepTitle(insights, index)}
        beforeTitle={(index) => beforeTitle(insights, index)}
        within={trend.unit === 'hour' ? 'dont cette heure' : 'dont ce jour'}
        ticks={ticksOf(insights, narrow)}
        tickRoom={trend.unit === 'hour' ? 62 : span.unit === 'month' || trend.slots <= 7 ? 38 : 64}
        nowWord={insights.to !== span.today ? null : trend.unit === 'hour' ? 'maintenant' : 'auj.'}
        tone={revenue ? 'neon' : 'ink'}
      />
      {insights.dollarsLeftOut ? (
        <p className="cnl-chart__note" role="note">
          Des ventes en dollars sont laissées de côté : aucun taux de change n’est encore connu (Équipe ›
          Paie).
        </p>
      ) : null}
    </section>
  );
}
