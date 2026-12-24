import { describe, expect, it } from 'vitest';

import { AGENCY_WEEK } from './fixture';
import {
  bestSlot,
  busiest,
  byWeek,
  changeOf,
  ppvRate,
  readAtLabel,
  signedCount,
  dayStacks,
  deltaText,
  euros,
  eurosAlike,
  hourLabel,
  hoursLabel,
  kindLead,
  kindSlices,
  ringSlices,
  exactEuros,
  moneyParts,
  moneyShares,
  moneyTip,
  percentText,
  OTHER,
  KINDS,
  sellerRanking,
  sharesOf,
  shortEuros,
  slotLabel,
  STACKS,
  zoneLabel,
} from './view';

describe('the agency’s figures as the screen says them (ADR 0078)', () => {
  it('writes euros from cents, the cents only when there are some', () => {
    expect(euros(184_600)).toBe('1\u00a0846 €');
    expect(euros(1_050)).toBe('10,50 €');
    expect(shortEuros(184_600)).toBe('1,8 k€');
    expect(shortEuros(4_000)).toBe('40 €');
  });

  it('compares with the period before, nothing when there was nothing before', () => {
    expect(changeOf(184_600, 156_000)).toBe(18);
    expect(changeOf(100, 0)).toBeNull();
    expect(deltaText(18)).toBe('+18 %');
    expect(deltaText(-4)).toBe('−4 %');
    expect(deltaText(0)).toBe('0\u00a0%');
  });

  it('folds the rare kinds in « Autres ventes », each kind in its fixed colour', () => {
    const slices = kindSlices(AGENCY_WEEK.kinds);
    expect(slices.map((slice) => [slice.label, slice.cents, slice.colour])).toEqual([
      ['Abonnements', 42_000, KINDS[1]],
      ['PPV en privé', 112_600, KINDS[0]],
      ['Tips', 28_000, KINDS[2]],
      ['Autres ventes', 2_000, OTHER],
    ]);
  });

  it('lays the ring in the kinds’ fixed order, « Autres » last, and says which kind leads (Design 10/12)', () => {
    const slices = ringSlices(AGENCY_WEEK.kinds);
    expect(slices.map((slice) => slice.label)).toEqual([
      'PPV en privé',
      'Abonnements',
      'Tips',
      'Autres ventes',
    ]);
    expect(kindLead(slices)).toBe('PPV en privé en tête, 61\u00a0%');
    expect(kindLead(slices.slice(0, 1))).toBe('Tout vient de : PPV en privé');
    expect(kindLead([])).toBeUndefined();
  });

  it('ranks the sellers by revenue, then the sales of no seller, unranked, at the bottom (PIL-03)', () => {
    const [theo, agent, none] = AGENCY_WEEK.sellers;
    if (theo === undefined || agent === undefined || none === undefined) throw new Error('fixture');
    const unlinked = { ...none, seller: { kind: 'unlinked' as const }, revenueMinor: 500_000 };
    const big = { ...none, revenueMinor: 900_000 };
    const { ranked, rest } = sellerRanking([big, agent, unlinked, theo]);
    expect(ranked).toEqual([theo, agent]);
    // However big, a sale of no seller never heads the ranking.
    expect(rest).toEqual([unlinked, big]);
  });

  it('cuts a day by kind, in the ring’s order and colours', () => {
    const day = AGENCY_WEEK.days[0];
    if (day === undefined) throw new Error('fixture');
    expect(dayStacks(day)).toEqual([6_000, 10_000, 0, 4_000, 0, 0]);
    expect(STACKS.map((stack) => stack.colour)).toEqual([
      KINDS[1],
      KINDS[0],
      KINDS[3],
      KINDS[2],
      KINDS[4],
      OTHER,
    ]);
  });

  it('reads three months a week a column on a phone, the last week shorter', () => {
    const days = Array.from({ length: 9 }, (_, i) => ({
      key: `d${String(i)}`,
      label: String(i),
      title: `jour ${String(i)}`,
      parts: [100, 1],
      total: 101,
    }));
    expect(byWeek(days)).toEqual([
      { key: 'd0', label: '0', title: 'Semaine du jour 0', parts: [700, 7], total: 707 },
      { key: 'd7', label: '7', title: 'Semaine du jour 7', parts: [200, 2], total: 202 },
    ]);
  });

  it('names the hours’ zone by its city', () => {
    expect(zoneLabel('Europe/Paris')).toBe('heure de Paris');
    expect(zoneLabel('America/New_York')).toBe('heure de New York');
  });

  it('finds when it sells: the busiest cell and the best slot of three hours', () => {
    expect(busiest(AGENCY_WEEK.hours)).toEqual({ day: 6, hour: 0, cents: 2_700 });
    expect(bestSlot(AGENCY_WEEK.hours)?.from).toBe(21);
    // The CRM's way of writing the hour, never cut between two lines (ADM-08).
    expect(slotLabel(21)).toBe('21\u00a0h\u00a0–\u00a00\u00a0h');
    expect(hoursLabel(18)).toBe('18\u00a0h\u00a0–\u00a019\u00a0h');
    expect(hourLabel(0)).toBe('0\u00a0h');
    expect(busiest(Array.from({ length: 7 }, () => Array.from({ length: 24 }, () => 0)))).toBeNull();
  });
});

describe('subscribers helpers', () => {
  it('says when the statistics were read, the day only when it is not today', () => {
    const now = new Date('2026-11-06T15:00:00Z');
    expect(readAtLabel('2026-11-06T13:05:00Z', 'Europe/Paris', now)).toBe('14 h 05');
    expect(readAtLabel('2026-11-05T13:05:00Z', 'Europe/Paris', now)).toBe('5 nov., 14 h 05');
  });

  it('gives the PPV purchase rate only when there is something to divide', () => {
    expect(ppvRate(40, 10)).toBe(25);
    expect(ppvRate(0, 0)).toBeNull();
    expect(ppvRate(null, 3)).toBeNull();
  });

  it('signs a change in subscribers', () => {
    expect(signedCount(12)).toBe('+12');
    expect(signedCount(-3)).toBe('−3');
    expect(signedCount(0)).toBe('0');
  });

  it('splits the revenue in four, in the order money leaves, never a negative block (ADR 0106 § 5)', () => {
    const figures = {
      revenueMinor: 12_000,
      revenueExclVatMinor: 10_000,
      netMinor: 8_000,
      agencyMinor: 3_200,
      creatorMinor: 4_800,
    };
    const before = { ...figures, agencyMinor: 1_600, creatorMinor: 2_400, netMinor: 4_000 };
    expect(moneyParts(figures, before, false).map((part) => [part.key, part.label, part.cents])).toEqual([
      ['fansVat', 'TVA payée par les fans', 2_000],
      ['commission', 'Commission de la plateforme', 2_000],
      ['creator', 'Part de la créatrice', 4_800],
      ['agency', 'Part de l’agence', 3_200],
    ]);
    expect(moneyParts(figures, before, true)[2]?.label).toBe('Part des créatrices');
    const refunded = {
      ...figures,
      revenueMinor: -600,
      revenueExclVatMinor: -500,
      netMinor: -400,
      agencyMinor: -160,
      creatorMinor: -240,
    };
    expect(moneyParts(refunded, refunded, false).every((part) => part.cents >= 0)).toBe(true);
  });

  it('explains a money figure to the cent, beside the period before, its share of the revenue and of the net (ADR 0106 § 12)', () => {
    expect(exactEuros(184_600)).toBe('1\u00a0846,00\u00a0€');
    const tip = moneyTip({
      title: 'Part de l’agence',
      cents: 3_200,
      previousCents: 1_600,
      revenueMinor: 12_000,
      netMinor: 8_000,
      text: 'Ce que la plateforme verse à l’agence.',
    });
    expect(tip.rows).toEqual([
      ['Montant', '32,00\u00a0€'],
      ['Période d’avant', '16,00\u00a0€ (+100\u00a0%)'],
      ['Part du chiffre d’affaires', '27\u00a0%'],
      ['Part du net', '40\u00a0%'],
    ]);
    // Nothing before: the amount alone, no change made up.
    const first = moneyTip({
      title: 'Net',
      cents: 100,
      previousCents: 0,
      revenueMinor: 0,
      netMinor: null,
      text: '',
    });
    expect(first.rows).toEqual([
      ['Montant', '1,00\u00a0€'],
      ['Période d’avant', '0,00\u00a0€'],
    ]);
  });
});

describe('sharesOf', () => {
  it('adds up to 100 where rounding each share alone made 101 (recette du 13/11)', () => {
    // 16,7 + 16,7 + 41,7 + 24,9: rounded alone, 17 + 17 + 42 + 25 = 101.
    const shares = sharesOf([1_670, 1_670, 4_170, 2_490], 10_000);
    expect(shares).toEqual([17, 17, 41, 25]);
    expect(shares.reduce((sum, one) => sum + one, 0)).toBe(100);
  });

  it('gives the points left to the largest fractions, the first one on a tie', () => {
    expect(sharesOf([1, 1, 1], 3)).toEqual([34, 33, 33]);
    expect(sharesOf([5, 5], 10)).toEqual([50, 50]);
  });

  it('adds up to the rounded share of the sum when the parts do not make the whole', () => {
    expect(sharesOf([2_500, 2_500], 10_000)).toEqual([25, 25]);
    expect(sharesOf([333, 333], 1_000)).toEqual([34, 33]);
  });

  it('says zero for an empty whole and never counts a negative part', () => {
    expect(sharesOf([100, 200], 0)).toEqual([0, 0]);
    expect(sharesOf([-100, 1_000], 1_000)).toEqual([0, 100]);
  });

  it('adds up to 100 on any split of a whole', () => {
    for (let seed = 1; seed < 500; seed += 1) {
      const parts = [seed * 7, seed * 13 + 1, (seed * 31) % 97, seed + 3];
      const whole = parts.reduce((sum, one) => sum + one, 0);
      expect(sharesOf(parts, whole).reduce((sum, one) => sum + one, 0)).toBe(100);
    }
  });
});

describe('percentText (PAY-16)', () => {
  it('says a share with its tenth only when it has one', () => {
    expect(percentText(37.5)).toBe('37,5\u00a0%');
    expect(percentText(62)).toBe('62\u00a0%');
  });
});

describe('moneyShares', () => {
  it('splits the revenue and the net to 100 % each, the amounts untouched', () => {
    const figures = {
      revenueMinor: 10_000,
      revenueExclVatMinor: 8_330,
      netMinor: 6_660,
      agencyMinor: 2_490,
      creatorMinor: 4_170,
    };
    const shares = moneyShares(figures);
    expect(shares.ofRevenue).toEqual({ fansVat: 17, commission: 17, creator: 41, agency: 25 });
    expect(shares.ofNet.creator + shares.ofNet.agency).toBe(100);
    // To the tenth of a point: 37,5 % of the net is never said « 37 % » (PAY-16).
    expect(
      moneyShares({ ...figures, netMinor: 8_000, agencyMinor: 3_000, creatorMinor: 5_000 }).ofNet,
    ).toEqual({ creator: 62.5, agency: 37.5 });
    expect(figures.agencyMinor).toBe(2_490);
  });
});

describe('figures read side by side (audit des dashboards, 21/12)', () => {
  it('say their cents all or none', () => {
    expect([54_100, 90_183].map(eurosAlike([54_100, 90_183]))).toEqual(['541,00\u00a0€', '901,83\u00a0€']);
    expect([54_100, 90_200].map(eurosAlike([54_100, 90_200]))).toEqual(['541\u00a0€', '902\u00a0€']);
  });
});
