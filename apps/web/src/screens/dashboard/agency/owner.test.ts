import type { AgencyInsights } from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import { AGENCY_WEEK } from './fixture';
import {
  cumulative,
  dependencyLine,
  dependencyTile,
  detailLine,
  goesParts,
  moneyThirds,
  paceOf,
  refundsLine,
  refundsTile,
  sellerTile,
  subscribersTile,
  todayAndYesterday,
  trafficLine,
  trafficTile,
} from './owner';
import { STEERING } from './steering-fixture';

type Objectives = NonNullable<AgencyInsights['objectives']>;

/** An invented month: 30 days, the 15th today. Tests only. */
const month = (over: Partial<Objectives>): Objectives => ({
  month: '2026-11-01',
  daysGone: 15,
  days: 30,
  creators: [],
  objectiveMinor: 1_000_000,
  revenueMinor: 520_000,
  projectedMinor: 1_040_000,
  ...over,
});

describe('the owner’s money band (maquette du 27/11)', () => {
  it('draws the running total', () => {
    expect(cumulative([3, 0, 5, 2])).toEqual([3, 3, 8, 10]);
    expect(cumulative([])).toEqual([]);
  });

  it('says no pace without an objective, never « en retard » against nothing', () => {
    expect(paceOf(null)).toBeNull();
    expect(paceOf(month({ objectiveMinor: null }))).toBeNull();
  });

  it('reads the month on its way, its mark where it should be by now', () => {
    const pace = paceOf(month({}));
    expect(pace).toMatchObject({ fill: 52, mark: 50, tone: 'up', word: 'Dans les clous' });
    expect(paceOf(month({ projectedMinor: 900_000 }))).toMatchObject({ tone: 'down', word: 'En retard' });
  });

  it('never fills the bar past its end, and drops the mark once the month is over', () => {
    expect(paceOf(month({ revenueMinor: 1_300_000, projectedMinor: 2_600_000 }))?.fill).toBe(100);
    expect(paceOf(month({ daysGone: 30, projectedMinor: null, revenueMinor: 1_020_000 }))).toMatchObject({
      mark: null,
      word: 'Objectif atteint',
      tone: 'up',
    });
    expect(paceOf(month({ daysGone: 30, projectedMinor: null, revenueMinor: 800_000 }))).toMatchObject({
      word: 'Objectif manqué',
      tone: 'down',
    });
  });

  it('splits the revenue in three parts that add up to it', () => {
    const current = AGENCY_WEEK.totals.current;
    const thirds = moneyThirds(current, true);
    expect(thirds.map((third) => third.label)).toEqual(['Agence', 'Créatrices', 'Plateforme et TVA']);
    expect(thirds.reduce((sum, third) => sum + third.cents, 0)).toBe(current.revenueMinor);
    expect(moneyThirds(current, false)[1]?.label).toBe('Créatrice');
  });

  it('reads today and yesterday in the steering’s last days', () => {
    expect(todayAndYesterday(undefined)).toBeNull();
    expect(todayAndYesterday(STEERING)).toEqual({ today: 18_450, yesterday: 30_600 });
  });
});

describe('the answers of « Pour creuser »', () => {
  it('says the traffic in buyers, and nothing when nobody bought', () => {
    expect(trafficLine(STEERING.traffic)).toBe('38 premiers achats sur 30 jours, dont 14 déjà revenus');
    expect(trafficLine({ ...STEERING.traffic, firstPurchase: 0 })).toBeNull();
    expect(trafficLine({ ...STEERING.traffic, firstPurchase: 1, regular: 0 })).toBe(
      '1 premier achat sur 30 jours',
    );
  });

  it('says what the money hangs on, and who stopped', () => {
    expect(dependencyLine(STEERING.dependency)).toMatch(/^5 fans font 51 % du chiffre · \d+ ont décroché$/u);
    expect(dependencyLine({ ...STEERING.dependency, payingFans: 1, lapsed: [] })).toBe(
      '1 fan fait tout le chiffre',
    );
    expect(dependencyLine({ ...STEERING.dependency, totalMinor: 0 })).toBeNull();
  });

  it('says the refunds only when there are some, and the detail in one line', () => {
    expect(refundsLine({ refundList: [] })).toBeNull();
    expect(detailLine(AGENCY_WEEK.totals.current)).toMatch(/^Net 1\s476,80\s€ · 96 ventes$/u);
    // Recette L08-M08: one sale was « 1 ventes ».
    expect(detailLine({ ...AGENCY_WEEK.totals.current, sales: 1 })).toMatch(/ · 1 vente$/u);
  });
});

describe('the tiles of « Pour creuser » (« ok maquette », 23/12)', () => {
  it('puts the figure first, then the words that make it a sentence', () => {
    expect(sellerTile(AGENCY_WEEK)).toEqual({ value: 'Théo', words: '53\u00a0% des ventes' });
    expect(sellerTile({ ...AGENCY_WEEK, sellers: [] })).toBeNull();
    expect(trafficTile(STEERING.traffic)).toEqual({
      value: '38 premiers achats',
      words: 'sur 30 jours, dont 14 déjà revenus',
    });
    expect(trafficTile({ ...STEERING.traffic, firstPurchase: 0 })).toBeNull();
    expect(dependencyTile(STEERING.dependency)).toEqual({
      value: '5 fans',
      words: 'font 51\u00a0% du chiffre, 3 ont décroché',
    });
    expect(dependencyTile({ ...STEERING.dependency, payingFans: 1, lapsed: [] })).toEqual({
      value: '1 fan',
      words: 'fait tout le chiffre',
    });
    expect(dependencyTile({ ...STEERING.dependency, totalMinor: 0 })).toBeNull();
    expect(subscribersTile(null)).toBeNull();
    expect(refundsTile(AGENCY_WEEK)?.words).toBe('en 3 fois');
    expect(refundsTile({ refundList: [] })).toBeNull();
  });

  it('gives each destination what it was, and nothing when the period before is not compared', () => {
    const parts = goesParts(AGENCY_WEEK, true, true);
    expect(parts[0]?.previousCents).toBe(AGENCY_WEEK.totals.previous.agencyMinor);
    expect(parts.filter((part) => part.note !== undefined)).toHaveLength(1);
    expect(goesParts(AGENCY_WEEK, true, false).every((part) => part.previousCents === null)).toBe(true);
  });
});
