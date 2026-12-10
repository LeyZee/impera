import type { FanAvailabilityRecord } from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import { UNKNOWN_AVAILABILITY } from '../availability';
import { offerDecision, type OfferContext } from '../policy';
import { cardShareOf, saleMoment, type SaleMomentFacts } from '../sale-moment';

// Invented values only (CLAUDE.md rule 8 bis): her real thresholds are entered in the CRM.
const NOW = new Date('2026-12-10T21:00:00Z');
const later = new Date(NOW.getTime() + 3_600_000);
const unknown: FanAvailabilityRecord = UNKNOWN_AVAILABILITY;
const sexualized: FanAvailabilityRecord = { ...unknown, sexualizedAt: NOW };
const alone: FanAvailabilityRecord = {
  ...sexualized,
  state: 'unknown',
  signal: 'alone',
  at: NOW,
  expiresAt: later,
  seen: ['alone'],
};
const confirmed: FanAvailabilityRecord = { ...alone, state: 'confirmed', seen: ['alone', 'free_now'] };
const busy: FanAvailabilityRecord = {
  ...sexualized,
  state: 'no',
  signal: 'busy_now',
  at: NOW,
  expiresAt: later,
};

const facts: SaleMomentFacts = {
  record: unknown,
  desire: 50,
  desireThreshold: 50,
  cardShare: 1,
  fanAsksForPaid: false,
  threshold: 60,
};

describe('saleMoment', () => {
  it('opens on a hot fan who sexualized without waiting for « seul » and « libre » said', () => {
    expect(saleMoment({ ...facts, record: sexualized })).toEqual({ score: 80, start: { open: true } });
  });

  it('weighs what is unknown less, never as a no', () => {
    expect(saleMoment(facts).score).toBe(55);
    expect(saleMoment(facts).start).toEqual({
      open: false,
      missing: ['not_sexualizing', 'availability_unconfirmed'],
    });
    expect(saleMoment({ ...facts, record: alone }).score).toBe(90);
    expect(saleMoment({ ...facts, record: confirmed }).score).toBe(100);
  });

  it('stops on a no he said, whatever the score and even when he asks for it', () => {
    expect(saleMoment({ ...facts, record: busy, fanAsksForPaid: true, threshold: 1 })).toEqual({
      score: 80,
      start: { open: false, missing: ['availability_unconfirmed'] },
    });
  });

  it('opens when he asks for paid content himself and nothing says no (bug du 10/12)', () => {
    expect(
      saleMoment({ ...facts, desire: 0, cardShare: 0, fanAsksForPaid: true, threshold: 100 }).start,
    ).toEqual({
      open: true,
    });
  });

  it('names what is missing when the score is short, his heat first', () => {
    expect(saleMoment({ ...facts, desire: 10, record: sexualized, threshold: 90 }).start).toEqual({
      open: false,
      missing: ['desire_below_threshold', 'availability_unconfirmed'],
    });
  });

  it('fires once he is hot, sexualizing, alone and free, whatever her card lacks', () => {
    expect(saleMoment({ ...facts, record: confirmed, cardShare: 0, threshold: 100 })).toEqual({
      score: 85,
      start: { open: true },
    });
  });
});

describe('cardShareOf', () => {
  it('counts the lines known out of those she asks, unknown as half', () => {
    expect(cardShareOf([], null)).toBe(1);
    expect(cardShareOf(['Prénom', 'Métier'], null)).toBe(0.5);
    expect(cardShareOf(['Prénom', 'Métier'], ['metier'])).toBe(0.5);
    expect(cardShareOf(['Prénom', 'Métier'], [])).toBe(1);
  });
});

describe('offerDecision in active selling', () => {
  const base: OfferContext = {
    now: NOW,
    lastOfferAt: null,
    desire: 10,
    fanAsksForPaid: false,
    hasNoBudget: false,
    risks: [],
    flags: { ageConfirmedAt: '2026-12-01T10:00:00Z' },
    limits: { cooldownHours: 10, minDesire: 50, momentThreshold: 60, firstSaleKyc: ['Métier'] },
    firstSale: { neverBought: true, relationshipHours: 30, kycMissing: ['Métier'] },
  };

  it('leaves his heat and her card to the score of the moment', () => {
    expect(offerDecision(base)).toEqual({ allowed: true });
    const off = { cooldownHours: 10, minDesire: 50, firstSaleKyc: ['Métier'] };
    expect(offerDecision({ ...base, limits: off })).toEqual({ allowed: false, reason: 'first_sale' });
  });

  it('keeps every hard stop: his age, the days before a first sale, a risk, money', () => {
    expect(offerDecision({ ...base, flags: {} })).toEqual({ allowed: false, reason: 'age_unconfirmed' });
    expect(offerDecision({ ...base, limits: { ...base.limits, firstSaleAfterHours: 48 } })).toEqual({
      allowed: false,
      reason: 'first_sale',
    });
    expect(offerDecision({ ...base, risks: ['distress'] })).toEqual({ allowed: false, reason: 'risk' });
    expect(offerDecision({ ...base, hasNoBudget: true })).toEqual({ allowed: false, reason: 'no_budget' });
    expect(offerDecision({ ...base, lastOfferAt: NOW })).toEqual({ allowed: false, reason: 'cooldown' });
  });
});
