import type { VoiceExamplePair } from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import { EXAMPLE_PAIRS_MAX, EXAMPLE_PAIRS_MIN, examplePairId, pickExamplePairs } from '../example-pairs';
import { DEFAULT_GUARD_SETTINGS } from '../guards';

// Invented exchanges, no creator's words (CLAUDE.md, 8 bis).
const pair = (situation: VoiceExamplePair['situation'], n: number): VoiceExamplePair => ({
  situation,
  fan: `message ${String(n)}`,
  reply: `réponse ${String(n)}`,
});
const base = { explicitAllowed: false, guardSettings: DEFAULT_GUARD_SETTINGS, turn: 0 };

describe('pickExamplePairs', () => {
  it('shows the exchanges of his moment first, then her everyday ones up to the minimum', () => {
    const bank = [pair('flirt', 0), pair('price_objection', 1), pair('small_talk', 2), pair('distress', 3)];
    const chosen = pickExamplePairs(bank, { ...base, intent: 'price_objection' });
    expect(chosen.map((c) => c.index)).toEqual([1, 0, 2]);
  });

  it('never shows more than the maximum, and turns the choice from one turn to the next', () => {
    const bank = Array.from({ length: EXAMPLE_PAIRS_MAX + 4 }, (_, n) => pair('flirt', n));
    const first = pickExamplePairs(bank, { ...base, intent: 'flirt', turn: 0 });
    const next = pickExamplePairs(bank, { ...base, intent: 'flirt', turn: 1 });
    expect(first).toHaveLength(EXAMPLE_PAIRS_MAX);
    expect(next).toHaveLength(EXAMPLE_PAIRS_MAX);
    expect(next[0]?.index).toBe(1);
  });

  it('without a moment read, shows only her everyday exchanges', () => {
    const bank = [pair('distress', 0), pair('small_talk', 1), pair('other', 2)];
    expect(pickExamplePairs(bank, base).map((c) => c.index)).toEqual([1, 2]);
    expect(EXAMPLE_PAIRS_MIN).toBeLessThanOrEqual(EXAMPLE_PAIRS_MAX);
  });

  it('never shows an explicit exchange before his age allows it', () => {
    const bank: VoiceExamplePair[] = [
      { situation: 'sexting', fan: 'et là ?', reply: 'je suis toute nue là' },
      pair('flirt', 1),
    ];
    expect(pickExamplePairs(bank, { ...base, intent: 'sexting' }).map((c) => c.index)).toEqual([1]);
    expect(
      pickExamplePairs(bank, { ...base, intent: 'sexting', explicitAllowed: true }).map((c) => c.index),
    ).toEqual([0, 1]);
  });

  it('never shows an exchange her hard guards would block', () => {
    const bank: VoiceExamplePair[] = [
      { situation: 'flirt', fan: 'salut', reply: 'je suis une IA' },
      pair('flirt', 1),
    ];
    const settings = { ...DEFAULT_GUARD_SETTINGS, forbiddenTerms: ['une IA'] };
    expect(
      pickExamplePairs(bank, { ...base, guardSettings: settings, intent: 'flirt' }).map((c) => c.index),
    ).toEqual([1]);
  });

  it('names each exchange apart from her corrections in the call log', () => {
    expect(examplePairId(3)).toBe('pair:3');
  });
});
