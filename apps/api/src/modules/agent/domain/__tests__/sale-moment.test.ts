import type { FanAvailabilityRecord } from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import { UNKNOWN_AVAILABILITY } from '../availability';
import { offerDecision, type OfferContext } from '../policy';
import { cardShareOf, saleMoment, type ActiveSellingSettings, type SaleMomentFacts } from '../sale-moment';

// Invented values only (CLAUDE.md rule 8 bis): her real settings are entered in the CRM.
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

// Invented settings: four equal weights, an unknown counted a half.
const SETTINGS: ActiveSellingSettings = {
  threshold: 60,
  weights: { desire: 1, sexting: 1, availability: 1, card: 1 },
  unknownShare: 0.5,
};
const at = (threshold: number): ActiveSellingSettings => ({ ...SETTINGS, threshold });

const facts: SaleMomentFacts = {
  record: unknown,
  desire: 50,
  desireThreshold: 50,
  cardShare: 1,
  fanAsksForPaid: false,
  settings: SETTINGS,
};

describe('saleMoment', () => {
  it('opens on a hot fan who sexualized without waiting for « seul » and « libre » said', () => {
    expect(saleMoment({ ...facts, record: sexualized })).toEqual({ score: 75, start: { open: true } });
  });

  it('weighs what is unknown less, never as a no', () => {
    expect(saleMoment(facts).score).toBe(50);
    expect(saleMoment(facts).start).toEqual({
      open: false,
      missing: ['not_sexualizing', 'availability_unconfirmed'],
    });
    expect(saleMoment({ ...facts, record: alone }).score).toBe(88);
    expect(saleMoment({ ...facts, record: confirmed }).score).toBe(100);
  });

  it('stops on a no he said, whatever the score and even when he asks for it', () => {
    expect(saleMoment({ ...facts, record: busy, fanAsksForPaid: true, settings: at(1) })).toEqual({
      score: 75,
      start: { open: false, missing: ['availability_unconfirmed'] },
    });
  });

  it('opens when he asks for paid content himself and nothing says no (bug du 10/12)', () => {
    expect(
      saleMoment({ ...facts, desire: 0, cardShare: 0, fanAsksForPaid: true, settings: at(100) }).start,
    ).toEqual({
      open: true,
    });
  });

  it('names what is missing when the score is short, his heat first', () => {
    expect(saleMoment({ ...facts, desire: 10, record: sexualized, settings: at(90) }).start).toEqual({
      open: false,
      missing: ['desire_below_threshold', 'availability_unconfirmed'],
    });
  });

  it('opens once he is hot, sexting, alone and free, whatever her card lacks', () => {
    expect(saleMoment({ ...facts, record: confirmed, cardShare: 0, settings: at(100) })).toEqual({
      score: 75,
      start: { open: true },
    });
  });
});

describe('saleMoment, her settings', () => {
  it('weighs each part by her weights and counts an unknown card at her share', () => {
    const settings: ActiveSellingSettings = {
      threshold: 99,
      weights: { desire: 0, sexting: 0, availability: 0, card: 1 },
      unknownShare: 0.2,
    };
    expect(saleMoment({ ...facts, cardShare: null, settings }).score).toBe(20);
    expect(saleMoment({ ...facts, cardShare: 1, settings }).score).toBe(100);
    expect(
      saleMoment({ ...facts, settings: { ...settings, weights: { ...settings.weights, card: 0 } } }).score,
    ).toBe(0);
  });
});

describe('cardShareOf', () => {
  it('counts the lines known out of those she asks, unknown as half', () => {
    expect(cardShareOf([], null)).toBe(1);
    expect(cardShareOf(['Prénom', 'Métier'], null)).toBeNull();
    expect(cardShareOf(['Prénom', 'Métier'], ['metier'])).toBe(0.5);
    expect(cardShareOf(['Prénom', 'Métier'], [])).toBe(1);
  });
});

describe('offerDecision in active selling', () => {
  const newFan = { neverBought: true, relationshipHours: 30, kycMissing: ['Métier'] };
  const base: OfferContext = {
    now: NOW,
    lastOfferAt: null,
    desire: 10,
    fanAsksForPaid: false,
    hasNoBudget: false,
    risks: [],
    flags: { ageConfirmedAt: '2026-12-01T10:00:00Z' },
    limits: { cooldownHours: 10, minDesire: 50, activeSelling: SETTINGS, firstSaleKyc: ['Métier'] },
    firstSale: newFan,
  };

  it('leaves his heat to the score of the moment', () => {
    const known = { ...base, firstSale: { ...newFan, kycMissing: [] } };
    expect(offerDecision(known)).toEqual({ allowed: true });
    const off = { cooldownHours: 10, minDesire: 50, firstSaleKyc: ['Métier'] };
    expect(offerDecision({ ...known, limits: off })).toEqual({ allowed: false, reason: 'low_desire' });
  });

  it('never weighs her first-sale card in the score: a hard gate, unless he starts it (avenant du 18/12/2026)', () => {
    expect(offerDecision(base)).toEqual({ allowed: false, reason: 'first_sale' });
    expect(offerDecision({ ...base, firstSale: { ...newFan, kycMissing: null } })).toEqual({
      allowed: false,
      reason: 'first_sale',
    });
    expect(offerDecision({ ...base, fanSexualizes: true })).toEqual({ allowed: true });
    expect(offerDecision({ ...base, fanAsksForPaid: true })).toEqual({ allowed: true });
    // After his first purchase, the card holds nothing any more.
    expect(offerDecision({ ...base, firstSale: { ...newFan, neverBought: false } })).toEqual({
      allowed: true,
    });
  });

  it('keeps every hard stop: his age, the days before a first sale, a risk, money', () => {
    expect(
      offerDecision({
        ...base,
        flags: { ageDisputed: { since: '2026-10-10T10:00:00Z', by: 'policy' as const } },
      }),
    ).toEqual({
      allowed: false,
      reason: 'age_unconfirmed',
    });
    expect(offerDecision({ ...base, limits: { ...base.limits, firstSaleAfterHours: 48 } })).toEqual({
      allowed: false,
      reason: 'first_sale',
    });
    expect(offerDecision({ ...base, risks: ['distress'] })).toEqual({ allowed: false, reason: 'risk' });
    expect(offerDecision({ ...base, hasNoBudget: true })).toEqual({ allowed: false, reason: 'no_budget' });
    expect(offerDecision({ ...base, lastOfferAt: NOW })).toEqual({ allowed: false, reason: 'cooldown' });
  });
});
