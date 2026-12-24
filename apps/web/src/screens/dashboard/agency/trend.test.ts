import type { AgencyInsights } from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import { AGENCY_WEEK } from './fixture';
import {
  cardStanding,
  drawsCurves,
  factsOf,
  goalWordsOf,
  measuresOf,
  periodNames,
  smallCurveOf,
  standingOf,
  stepTitle,
  ticksOf,
} from './trend';

/* Invented figures (fixture, CLAUDE.md § 8 bis). */
type Patch = Partial<Omit<AgencyInsights, 'trend' | 'span'>> & {
  trend?: Partial<AgencyInsights['trend']>;
  span?: Partial<AgencyInsights['span']>;
};
const week = (patch: Patch = {}): AgencyInsights => ({
  ...AGENCY_WEEK,
  ...patch,
  span: { ...AGENCY_WEEK.span, ...patch.span },
  trend: { ...AGENCY_WEEK.trend, ...patch.trend },
});
/** The month under way: six of its days read, thirty in all. */
const month = (patch: Patch = {}): AgencyInsights =>
  week({
    from: '2026-11-01',
    previousFrom: '2026-10-01',
    previousTo: '2026-10-06',
    ...patch,
    span: { unit: 'month', partial: true, end: '2026-11-30' },
    trend: { slots: 30, previousEnd: '2026-10-31', ...patch.trend },
  });
const day = (patch: Patch = {}): AgencyInsights =>
  week({
    from: '2026-11-06',
    previousFrom: '2026-11-05',
    previousTo: '2026-11-05',
    ...patch,
    span: { unit: 'day' },
    trend: { unit: 'hour', slots: 24, previousEnd: '2026-11-05', ...patch.trend },
  });
const [revenue, basket, sales] = measuresOf(AGENCY_WEEK);
if (basket === undefined || sales === undefined) throw new Error('measures');

describe('the words of the Dashboard’s curves (maquette du 24/12)', () => {
  it('names the period and the one before it as a person would', () => {
    expect(periodNames(week())).toEqual({ now: 'cette semaine', before: 'la semaine passée' });
    expect(periodNames(month())).toEqual({ now: 'novembre', before: 'octobre' });
    expect(periodNames(day())).toEqual({ now: 'aujourd’hui', before: 'hier' });
    expect(periodNames(week({ span: { today: '2026-11-20' } })).now).toBe('31 oct. – 6 nov.');
  });

  it('says how far the figure stands from the period before, or why it does not', () => {
    expect(standingOf(week(), revenue)).toEqual({ kind: 'moved', change: 18, text: 'sur la semaine passée' });
    expect(standingOf(month(), revenue)).toMatchObject({ text: 'sur octobre à la même date' });
    const same = { ...revenue, read: { ...AGENCY_WEEK.trend.revenue, previousTotal: 184_600 } };
    expect(standingOf(month(), same)).toEqual({ kind: 'said', text: 'Pareil qu’octobre' });
    const none = { ...revenue, read: { ...AGENCY_WEEK.trend.revenue, total: 0 } };
    expect(standingOf(week(), none).text).toBe('La courbe s’allume à la première vente.');
    expect(standingOf(week({ registerSince: '2026-11-01' }), revenue).text).toBe(
      'Lu depuis le 1er nov., pas de comparaison',
    );
  });

  it('waits: the first day of a month, and one day of few sales', () => {
    const first = month({ trend: { revenue: { ...AGENCY_WEEK.trend.revenue, steps: [5_000] } } });
    expect(standingOf(first, revenue).text).toBe('Trop tôt pour comparer');
    // The 1st is November's first day, never « aujourd’hui » against « hier ».
    const alone = { ...first, to: first.from, span: { ...first.span, today: first.from } };
    expect(periodNames(alone)).toEqual({ now: 'novembre', before: 'octobre' });
    expect(cardStanding(alone, sales, false).text).toBe('trop tôt pour comparer');
    const few = { ...AGENCY_WEEK.totals.current, sales: 4 };
    const quiet = day({ totals: { current: few, previous: few } });
    expect(standingOf(quiet, revenue).text).toBe('Trop peu de ventes pour comparer à hier');
    expect(cardStanding(quiet, sales, false).text).toBe('trop peu pour comparer');
    expect(drawsCurves(quiet)).toBe(false);
  });

  it('says less on a card, and less still on a phone', () => {
    expect(cardStanding(month(), sales, false).text).toBe('sur octobre');
    expect(cardStanding(month(), sales, true).text).toBe('sur oct.');
    expect(cardStanding(week(), sales, true).text).toBe('en 7 jours');
    expect(cardStanding(week(), { ...sales, read: null }, false).text).toBe('pas encore lus');
  });

  it('draws the seven-day means over a month, the days themselves over a week, never the day under way', () => {
    expect(smallCurveOf(month(), AGENCY_WEEK.trend.sales)).toMatchObject({ weekly: true });
    const small = smallCurveOf(week(), AGENCY_WEEK.trend.sales);
    expect([small.weekly, small.now.length, small.before.length]).toEqual([false, 6, 7]);
  });

  it('writes the objective over its line: ahead, short, passed, missed', () => {
    const aim = AGENCY_WEEK.trend.aim;
    const said = (patch: Partial<typeof aim>, projected: number | null = 300_000) =>
      goalWordsOf(
        week({
          trend: {
            aim: { ...aim, goalMinor: 290_000, ...patch },
            revenue: { ...AGENCY_WEEK.trend.revenue, projected },
          },
        }),
      );
    expect(goalWordsOf(week())).toBeNull();
    const ahead = said({ expectedOn: '2026-11-29' });
    expect(ahead?.name).toMatch(/^Objectif 2\s900\s€$/u);
    expect(ahead).toMatchObject({ words: 'atteint vers le 29 nov.', brief: '29 nov.' });
    expect(said({ reachedOn: '2026-11-17' })?.words).toBe('passé le 17 nov.');
    // What lacks reads off the projection as written, « ≈ 2 000 € », never 1 993 €.
    const short = said({ shortMinor: 90_700 }, 199_300);
    expect(short?.words).toMatch(/^il manquera ≈\s900\s€$/u);
    expect(short?.brief).toMatch(/^manque ≈\s900\s€$/u);
    // A projection written at the objective or over it still lacks what it lacks.
    expect(said({ goalMinor: 199_000, shortMinor: 1_000 }, 198_000)?.words).toMatch(/≈\s10\s€$/u);
    expect(said({ shortMinor: 41_200 }, null)?.words).toMatch(/^manqué de 412\s€$/u);
  });

  it('writes a phone’s scale in thousands from ten thousand on', () => {
    expect([750_000, 1_000_000, 1_250_000].map((cents) => revenue.brief(cents).replace(/\s/gu, ' '))).toEqual(
      ['7 500', '10 k', '12,5 k'],
    );
  });

  it('says today and yesterday once, or what each day left must bring', () => {
    const aim = { ...AGENCY_WEEK.trend.aim, neededPerDayMinor: 6_500 };
    expect(factsOf(week(), revenue, false, false).map((fact) => fact.after)).toEqual(['aujourd’hui', 'hier']);
    expect(factsOf(week(), revenue, false, true)).toEqual([]);
    expect(factsOf(week(), sales, false, true)).toHaveLength(2);
    expect(factsOf(week({ trend: { aim } }), revenue, true, true)).toMatchObject([
      { before: 'Il faut', after: 'par jour pour l’objectif' },
    ]);
    expect(factsOf(day(), revenue, false, false)).toEqual([]);
  });

  it('names the steps and writes few dates under them', () => {
    expect(stepTitle(week(), 0)).toBe('Sam. 31 oct.');
    expect(ticksOf(month(), false).map((tick) => tick.text)).toEqual(['1', '5', '10', '15', '20', '30']);
    expect(ticksOf(week(), false).map((tick) => tick.text)[0]).toBe('sam.');
    expect(ticksOf(day(), true)).toHaveLength(5);
    expect(ticksOf(week({ span: { unit: 'custom' }, trend: { slots: 90 } }), true)).toHaveLength(3);
  });

  it('writes a mean without adding it up, a projection never to the unit', () => {
    expect(basket.mean).toBe(true);
    expect(revenue.about(318_734)).toMatch(/^≈\s3\s200\s€$/u);
    expect(sales.about(127)).toMatch(/^≈\s130$/u);
    expect(sales.format(3.27)).toBe('3,3');
  });
});
