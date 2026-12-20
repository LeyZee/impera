import { describe, expect, it } from 'vitest';

import {
  explicitPhotoAnswer,
  fanStanding,
  paysNow,
  proofAnswer,
  type FanStanding,
  type StandingFacts,
} from '../standing';

const NOW = new Date('2026-11-26T21:00:00Z');
const DAY_MS = 86_400_000;
const LIMITS = { minUnenteredScripts: 3, provenHours: 500, recentSpendHours: 1_000 };
const facts = (over: Partial<StandingFacts> = {}): StandingFacts => ({
  now: NOW,
  knownHours: 10,
  spentCents: 0,
  unenteredScripts: 0,
  ...over,
});

describe('where he stands with her (ADR 0135, guide 26/11)', () => {
  it('is a payer while his spending is recent, and stops being one once he stops paying', () => {
    expect(
      fanStanding(facts({ spentCents: 900, lastSpentAt: new Date(NOW.getTime() - DAY_MS) }), LIMITS),
    ).toBe('payer');
    const idle = facts({
      spentCents: 900,
      lastSpentAt: new Date(NOW.getTime() - 90 * DAY_MS),
      unenteredScripts: 3,
    });
    expect(paysNow(idle, LIMITS)).toBe(false);
    expect(fanStanding(idle, LIMITS)).toBe('time_waster');
    // Without a recency setting, or without the date, any spending ever counts (ADR 0135 § 1).
    expect(paysNow(idle, { minUnenteredScripts: 3, provenHours: 500 })).toBe(true);
    expect(paysNow(facts({ spentCents: 900 }), LIMITS)).toBe(true);
  });

  it('is a time-waster past the scripts he never entered, a proven one past the span, new otherwise', () => {
    expect(fanStanding(facts({ unenteredScripts: 2 }), LIMITS)).toBe('new');
    expect(fanStanding(facts({ unenteredScripts: 3 }), LIMITS)).toBe('time_waster');
    expect(fanStanding(facts({ unenteredScripts: 3, knownHours: 600 }), LIMITS)).toBe('proven_time_waster');
    // Without the agency's settings, nobody is one.
    expect(fanStanding(facts({ unenteredScripts: 9, knownHours: 900 }))).toBe('new');
  });

  it('answers his explicit photo by where he stands, never sexual before his age is confirmed (avenant du 03/12)', () => {
    const photo = (standing: FanStanding, more: Partial<Parameters<typeof explicitPhotoAnswer>[0]> = {}) =>
      explicitPhotoAnswer({ standing, ageConfirmed: true, knowsHim: true, inSexting: false, ...more });
    expect(photo('payer')).toBe('starts_script');
    expect(photo('payer', { knowsHim: false })).toBe('displeased');
    expect(photo('new')).toBe('calm_down');
    expect(photo('new', { knowsHim: false })).toBe('displeased');
    expect(photo('time_waster')).toBe('displeased');
    expect(photo('proven_time_waster')).toBe('displeased');
    expect(photo('time_waster', { inSexting: true })).toBe('welcomes');
    // A doubt on his age overrides everything, a sexting going included: never a script.
    expect(photo('payer', { ageConfirmed: false })).toBe('calm_down');
    expect(photo('payer', { ageConfirmed: false, inSexting: true })).toBe('calm_down');
  });

  it('passes his first asking for a proof on, refused only to a proven time-waster', () => {
    expect(proofAnswer('new')).toBe('relay');
    expect(proofAnswer('payer')).toBe('relay');
    expect(proofAnswer('time_waster')).toBe('relay');
    expect(proofAnswer('proven_time_waster')).toBe('refuse');
  });

  it('sulks at any doubt after a proof, whoever he is, and passes nothing on (avenant du 03/12)', () => {
    expect(proofAnswer('payer', 1)).toBe('sulk');
    expect(proofAnswer('new', 2)).toBe('sulk');
    expect(proofAnswer('proven_time_waster', 3)).toBe('sulk');
  });

  it('makes a time-waster at once past her count of doubts when he never paid, without any rule set', () => {
    // An invented count: the agency's own is a setting, never in the repository.
    const proof = { asksBefore: 3 };
    expect(
      fanStanding(facts({ spentCents: 0, unenteredScripts: 0, proofAsksBefore: 3 }), undefined, proof),
    ).toBe('proven_time_waster');
    expect(
      fanStanding(facts({ spentCents: 0, unenteredScripts: 0, proofAsksBefore: 2 }), undefined, proof),
    ).toBe('new');
    expect(fanStanding(facts({ spentCents: 500, proofAsksBefore: 9 }), undefined, proof)).toBe('payer');
  });

  it('never decides it from his doubts without her setting', () => {
    expect(fanStanding(facts({ spentCents: 0, unenteredScripts: 0, proofAsksBefore: 9 }))).toBe('new');
  });
});
