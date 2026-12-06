import type { AgencyInsights, SalesFeedStatus } from '@impera/contracts';

import type { Pace } from './owner';
import { comparable, spanText } from './period';
import { changeOf, deltaText, euros, frNumber, shareOf } from './view';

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
  readonly meter: {
    readonly percent: number;
    readonly mark: number | null;
    readonly label: string;
    /** Its words under it when the gauge does not read alone (Design 05/12); null when the figure's line says it. */
    readonly caption: string | null;
    /** The colour of its part (`data-part`), else the ink. */
    readonly colour: string | null;
  } | null;
  /** The series' colour of the money split (`data-part`), for its key and its curve. */
  readonly part: 'agency' | 'creator' | null;
}

/** The sales against the days compared: the longer of the two fills the track, the other's place is marked. */
function salesMeter(current: number, previous: number, days: string): Figure['meter'] {
  const scale = Math.max(current, previous);
  if (scale === 0 || previous === 0) return null;
  const caption = `${frNumber(current)} contre ${frNumber(previous)} ${days}`;
  return {
    percent: Math.round((current / scale) * 100),
    mark: Math.round((previous / scale) * 100),
    label: caption,
    caption,
    colour: null,
  };
}

/** A part of the net in its colour: its share, the gauge filled as far (Design 05/12). */
function partMeter(part: number, net: number, colour: string): Figure['meter'] {
  const share = shareOf(part, net);
  return { percent: share, mark: null, label: `${String(share)} % du net`, caption: null, colour };
}

/** The four figures of the maquette: the revenue, the agency's part, the creators' part, the sales. */
export function figuresOf(
  insights: Pick<AgencyInsights, 'totals' | 'days' | 'creators' | 'span' | 'previousFrom' | 'previousTo'>,
  pace: Pace | null,
): readonly Figure[] {
  const { current, previous } = insights.totals;
  const several = insights.creators.length >= 2;
  const days = insights.days;
  const curve = (values: readonly number[]): readonly number[] | null => (values.length >= 2 ? values : null);
  const revenue = days.map((day) => day.revenueMinor);
  const compared = spanText(insights.previousFrom, insights.previousTo, insights.span.today);
  const on = insights.previousFrom === insights.previousTo ? `le ${compared}` : `sur ${compared}`;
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
              caption: null,
              colour: null,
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
      spark: null,
      meter: partMeter(current.agencyMinor, current.netMinor, 'var(--nv-series-2)'),
      part: 'agency',
    },
    {
      key: 'creator',
      label: several ? 'Part des créatrices' : 'Part de la créatrice',
      cents: current.creatorMinor,
      count: null,
      previous: previous.creatorMinor,
      sub: `${String(shareOf(current.creatorMinor, current.netMinor))} % du net`,
      spark: null,
      meter: partMeter(current.creatorMinor, current.netMinor, 'var(--nv-series-3)'),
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
      meter: salesMeter(current.sales, previous.sales, on),
      part: null,
    },
  ];
}

/** Sales the money does not count yet, said on the revenue (audit UX P1, 06/12): what it is and where it is mended. */
export interface Unread {
  readonly text: string;
  readonly tone: 'bad' | 'warn';
}

/**
 * A read stopped (the key refused) first, in red: nothing new comes in. Else the sales of models no creator is linked
 * to, in amber: read, kept aside, counted nowhere until the owner links them (ADR 0050 § 3). Null when all is counted.
 */
export function unreadOf(
  feeds: readonly SalesFeedStatus[],
  nameOf: (platform: SalesFeedStatus['platform']) => string,
): Unread | null {
  const stopped = feeds.find((feed) => feed.state === 'needs_reconnect');
  if (stopped !== undefined)
    return { text: `Les ventes ${nameOf(stopped.platform)} ne remontent plus`, tone: 'bad' };
  const waiting = feeds.reduce((sum, feed) => sum + (feed.state === 'connected' ? feed.quarantined : 0), 0);
  if (waiting === 0) return null;
  return {
    text:
      waiting > 1
        ? `${frNumber(waiting)} ventes pas comptées : un modèle à relier`
        : '1 vente pas comptée : un modèle à relier',
    tone: 'warn',
  };
}
