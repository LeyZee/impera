import type { AgencyInsights } from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import { AGENCY_WEEK } from './fixture';
import type { Pace } from './owner';
import { figuresOf, unreadOf, verdictOf } from './verdict';
import { euros } from './view';

const pace = (over: Partial<Pace>): Pace => ({
  goalMinor: 500_000,
  revenueMinor: 184_600,
  fill: 37,
  mark: 50,
  projectedMinor: 400_000,
  tone: 'down',
  word: 'En retard',
  ...over,
});

const withTotals = (revenue: number, before: number, sales = 10): AgencyInsights => ({
  ...AGENCY_WEEK,
  totals: {
    current: { ...AGENCY_WEEK.totals.current, revenueMinor: revenue, sales },
    previous: { ...AGENCY_WEEK.totals.previous, revenueMinor: before },
  },
});

describe('the verdict of the owner’s Dashboard', () => {
  it('leads with the month against its objective, then the change against the days compared', () => {
    const verdict = verdictOf(AGENCY_WEEK, pace({}));
    expect(verdict).toEqual({ text: 'En retard, +18 % face aux 24–30 oct.', tone: 'down' });
  });

  it('says the objective alone when the register does not reach back to the days compared', () => {
    const young = { ...AGENCY_WEEK, registerSince: '2026-10-28' };
    expect(verdictOf(young, pace({ tone: 'up', word: 'Dans les clous' }))).toEqual({
      text: 'Dans les clous',
      tone: 'up',
    });
  });

  it('says the change in words without an objective: up, down or the same', () => {
    expect(verdictOf(withTotals(120_000, 100_000), null)).toEqual({
      text: 'En hausse de 20 % face aux 24–30 oct.',
      tone: 'up',
    });
    expect(verdictOf(withTotals(90_000, 100_000), null)).toEqual({
      text: 'En baisse de 10 % face aux 24–30 oct.',
      tone: 'down',
    });
    expect(verdictOf(withTotals(100_000, 100_000), null)).toEqual({
      text: 'Stable face aux 24–30 oct.',
      tone: 'flat',
    });
  });

  it('keeps the dot grey while the period may not conclude yet (ADR 0092 § 5)', () => {
    expect(verdictOf(withTotals(120_000, 100_000), null, false)).toEqual({
      text: 'En hausse de 20\u00a0% face aux 24–30 oct.',
      tone: 'flat',
    });
  });

  it('says the revenue when nothing is compared, and the absence of sales plainly', () => {
    expect(verdictOf(withTotals(120_000, 0), null).text).toBe(`${euros(120_000)} de chiffre d’affaires`);
    expect(verdictOf(withTotals(0, 0, 0), null)).toEqual({
      text: 'Aucune vente sur la période',
      tone: 'flat',
    });
  });
});

describe('the four figures at the top', () => {
  it('gives the revenue, the two parts of the net and the sales, each with what it is compared to', () => {
    const figures = figuresOf(AGENCY_WEEK, null);
    expect(figures.map((one) => one.label)).toEqual([
      'Chiffre d’affaires',
      'Part de l’agence',
      'Part des créatrices',
      'Ventes',
    ]);
    expect(figures.map((one) => one.previous)).toEqual([156_000, 49_920, 74_880, 81]);
    expect(figures[1]?.sub).toBe('40 % du net');
    expect(figures[2]?.sub).toBe('60 % du net');
    expect(figures[3]?.count).toBe(96);
    expect(figures[3]?.sub).toMatch(/en moyenne$/u);
  });

  it('draws the revenue’s days, and gives it its objective’s gauge instead when one is set', () => {
    const plain = figuresOf(AGENCY_WEEK, null);
    expect(plain[0]?.spark).toHaveLength(7);
    expect(plain[0]?.meter).toBeNull();
    const aimed = figuresOf(AGENCY_WEEK, pace({ fill: 68 }));
    expect(aimed[0]?.sub).toBe('68 % de l’objectif');
    expect(aimed[0]?.spark).toBeNull();
    expect(aimed[0]?.meter).toMatchObject({ percent: 68, mark: 50, caption: null });
  });

  it('gives each part of the net its gauge in its colour, never a curve that repeats the revenue’s (Design 05/12)', () => {
    const [, agency, creator] = figuresOf(AGENCY_WEEK, null);
    expect(agency?.spark).toBeNull();
    expect(agency?.meter).toMatchObject({ percent: 40, colour: 'var(--nv-series-2)', caption: null });
    expect(creator?.meter).toMatchObject({ percent: 60, colour: 'var(--nv-series-3)' });
  });

  it('sets the sales against the days compared on a gauge, the longer filling it', () => {
    const sales = figuresOf(AGENCY_WEEK, null)[3]?.meter;
    expect(sales).toEqual({
      percent: 100,
      mark: 84,
      label: '96 contre 81 sur 24–30 oct.',
      caption: '96 contre 81 sur 24–30 oct.',
      colour: null,
    });
  });
});

describe('unreadOf: the sales the revenue does not count (audit UX P1)', () => {
  const feed = (state: 'connected' | 'needs_reconnect', quarantined: number) => ({
    platform: 'reveal' as const,
    state,
    capabilities: [],
    verifiedAt: null,
    lastReadAt: null,
    lastErrorKind: null,
    message: 'Lecture en cours.',
    quarantined,
    webhook: null,
  });
  const name = () => 'Reveal';

  it('says a stopped read first, in red', () => {
    expect(unreadOf([feed('connected', 3), feed('needs_reconnect', 0)], name)).toEqual({
      text: 'Les ventes Reveal ne remontent plus',
      tone: 'bad',
    });
  });

  it('counts the sales kept aside, in amber', () => {
    expect(unreadOf([feed('connected', 139)], name)).toEqual({
      text: '139 ventes pas comptées : un modèle à relier',
      tone: 'warn',
    });
    expect(unreadOf([feed('connected', 1)], name)?.text).toBe('1 vente pas comptée : un modèle à relier');
  });

  it('is null when all is counted', () => {
    expect(unreadOf([feed('connected', 0)], name)).toBeNull();
    expect(unreadOf([], name)).toBeNull();
  });
});
