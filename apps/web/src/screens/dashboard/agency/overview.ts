import type { AgencyInsights } from '@impera/contracts';

import type { Pace } from './owner';
import { comparable, spanText } from './period';
import { changeOf, deltaText, euros, shareOf } from './view';

/*
 * The owner's Dashboard as the maquette validated on 04/12/2026 (Nuit pro, lot 2): the answer first, in the title (the
 * verdict), then four figures, each with its change and its small curve. Pure: what the screen says, from the
 * insights.
 */

/** How the verdict's dot reads: on its way, short, or nothing to compare. */
export type VerdictTone = 'up' | 'down' | 'flat';

export interface Verdict {
  readonly text: string;
  readonly tone: VerdictTone;
}

/** « face aux 1er–5 nov. »: the days compared, in the verdict's words. */
function againstShort(insights: Pick<AgencyInsights, 'span' | 'previousFrom' | 'previousTo'>): string {
  const days = spanText(insights.previousFrom, insights.previousTo, insights.span.today);
  return insights.previousFrom === insights.previousTo ? `face au ${days}` : `face aux ${days}`;
}

/**
 * The page's one sentence (the answer in big, Charles's rule): where the month stands against its objective when one
 * is set, and the change against the days compared when the register reaches back to them.
 */
export function verdictOf(
  insights: Pick<AgencyInsights, 'span' | 'previousFrom' | 'previousTo' | 'registerSince' | 'totals'>,
  pace: Pace | null,
  /** The period may conclude (ADR 0092 § 5): before, the change is said but its dot stays grey, as the deltas. */
  settled = true,
): Verdict {
  const { current, previous } = insights.totals;
  const change = comparable(insights) ? changeOf(current.revenueMinor, previous.revenueMinor) : null;
  const against = change === null ? null : `${deltaText(change)} ${againstShort(insights)}`;
  if (pace !== null) {
    return { text: against === null ? pace.word : `${pace.word}, ${against}`, tone: pace.tone };
  }
  if (current.revenueMinor <= 0 && current.sales === 0) {
    return { text: 'Aucune vente sur la période', tone: 'flat' };
  }
  if (change === null || against === null) {
    return { text: `${euros(current.revenueMinor)} de chiffre d’affaires`, tone: 'flat' };
  }
  if (change === 0) return { text: `Stable ${againstShort(insights)}`, tone: 'flat' };
  const word = change > 0 ? 'En hausse' : 'En baisse';
  return {
    text: `${word} de ${String(Math.abs(change))}\u00a0% ${againstShort(insights)}`,
    tone: !settled ? 'flat' : change > 0 ? 'up' : 'down',
  };
}

/** One of the four figures at the top: its value, the one before, a quiet line and its small curve. */
export interface Figure {
  readonly key: 'revenue' | 'agency' | 'creator' | 'sales';
  readonly label: string;
  readonly cents: number | null;
  readonly count: number | null;
  readonly previous: number;
  readonly sub: string;
  /** The days' values, for its small curve; null when it has none. */
  readonly spark: readonly number[] | null;
  /** A gauge under the value instead of a curve: the month's objective, or the sales against the days compared. */
  readonly meter: { readonly percent: number; readonly mark: number | null; readonly label: string } | null;
  /** The series' colour of the money split (`data-part`), for its key and its curve. */
  readonly part: 'agency' | 'creator' | null;
}

/**
 * Whether a part's days draw the revenue's own curve (Design 05/12: three identical curves say nothing more than the
 * first): the same share of each day's revenue, within a point.
 */
export function sameShape(part: readonly number[], whole: readonly number[]): boolean {
  const shares = whole.flatMap((total, i) => (total > 0 ? [(part[i] ?? 0) / total] : []));
  const first = shares[0];
  return first === undefined || shares.every((share) => Math.abs(share - first) <= 0.01);
}

/** The sales against the days compared: the longer of the two fills the track, the other's place is marked. */
function salesMeter(current: number, previous: number): Figure['meter'] {
  const scale = Math.max(current, previous);
  if (scale === 0 || previous === 0) return null;
  return {
    percent: Math.round((current / scale) * 100),
    mark: Math.round((previous / scale) * 100),
    label: `${String(current)} ventes, ${String(previous)} sur la période comparée`,
  };
}

/** The four figures of the maquette: the revenue, the agency's part, the creators' part, the sales. */
export function figuresOf(
  insights: Pick<AgencyInsights, 'totals' | 'days' | 'creators'>,
  pace: Pace | null,
): readonly Figure[] {
  const { current, previous } = insights.totals;
  const several = insights.creators.length >= 2;
  const days = insights.days;
  const curve = (values: readonly number[]): readonly number[] | null => (values.length >= 2 ? values : null);
  const revenue = days.map((day) => day.revenueMinor);
  // A part draws its own curve only when it is not the revenue's again (its share moving from day to day).
  const partCurve = (values: readonly number[]): readonly number[] | null =>
    sameShape(values, revenue) ? null : curve(values);
  const average = current.sales > 0 ? Math.round(current.revenueMinor / current.sales) : null;
  return [
    {
      key: 'revenue',
      label: 'Chiffre d’affaires',
      cents: current.revenueMinor,
      count: null,
      previous: previous.revenueMinor,
      sub: pace === null ? 'TVA comprise' : `${String(pace.fill)} % de l’objectif`,
      spark: pace === null ? curve(revenue) : null,
      meter:
        pace === null
          ? null
          : {
              percent: pace.fill,
              mark: pace.mark,
              label: `${String(pace.fill)} % de l’objectif atteint`,
            },
      part: null,
    },
    {
      key: 'agency',
      label: 'Part de l’agence',
      cents: current.agencyMinor,
      count: null,
      previous: previous.agencyMinor,
      sub: `${String(shareOf(current.agencyMinor, current.netMinor))} % du net`,
      spark: partCurve(days.map((day) => day.agencyMinor)),
      meter: null,
      part: 'agency',
    },
    {
      key: 'creator',
      label: several ? 'Part des créatrices' : 'Part de la créatrice',
      cents: current.creatorMinor,
      count: null,
      previous: previous.creatorMinor,
      sub: `${String(shareOf(current.creatorMinor, current.netMinor))} % du net`,
      spark: partCurve(days.map((day) => day.creatorMinor)),
      meter: null,
      part: 'creator',
    },
    {
      key: 'sales',
      label: 'Ventes',
      cents: null,
      count: current.sales,
      previous: previous.sales,
      sub: average === null ? 'aucune vente' : `${euros(average)} en moyenne`,
      spark: null,
      meter: salesMeter(current.sales, previous.sales),
      part: null,
    },
  ];
}
