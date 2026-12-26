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
const base = {
  explicitAllowed: false,
  language: 'french',
  defaultLanguage: 'french',
  guardSettings: DEFAULT_GUARD_SETTINGS,
  turn: 0,
} as const;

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

  it('within his moment, shows first the exchanges that share his words, the rotation after them (Charles 23/12/2026)', () => {
    const bank: VoiceExamplePair[] = [
      ...Array.from({ length: EXAMPLE_PAIRS_MAX }, (_, n) => pair('small_talk', n)),
      {
        situation: 'small_talk',
        fan: 'ma voiture est encore tombée en panne ce matin',
        reply: 'réponse panne',
      },
      { situation: 'small_talk', fan: 'grosse journée au boulot, je suis lessivé', reply: 'réponse journée' },
    ];
    const chosen = pickExamplePairs(bank, {
      ...base,
      intent: 'small_talk',
      fanText: 'Encore une panne de voiture, la galère',
    });
    expect(chosen).toHaveLength(EXAMPLE_PAIRS_MAX);
    expect(chosen[0]?.reply).toBe('réponse panne');
    // Beyond it, the rotation as before: the turn still turns the rest.
    expect(chosen.slice(1).map((c) => c.index)).toEqual([0, 1, 2, 3, 4, 5, 6]);
    // Nothing shared, or no message: the rotation alone.
    const none = pickExamplePairs(bank, { ...base, intent: 'small_talk', fanText: 'ok' });
    expect(none.map((c) => c.index)).toEqual(
      pickExamplePairs(bank, { ...base, intent: 'small_talk' }).map((c) => c.index),
    );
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

  it('shows only exchanges in the language she writes, hers first by default (ADR 0168 § 3)', () => {
    const bank: VoiceExamplePair[] = [
      pair('flirt', 0),
      { situation: 'flirt', language: 'english', fan: 'hey you', reply: 'hey there' },
    ];
    expect(
      pickExamplePairs(bank, { ...base, intent: 'flirt', language: 'english' }).map((c) => c.index),
    ).toEqual([1]);
    expect(pickExamplePairs(bank, { ...base, intent: 'flirt' }).map((c) => c.index)).toEqual([0]);
    expect(pickExamplePairs(bank, { ...base, intent: 'flirt', language: 'italian' })).toEqual([]);
  });

  it('never shows an exchange whose fan side names a minor, whatever she answered', () => {
    const bank: VoiceExamplePair[] = [
      { situation: 'small_talk', fan: 'je suis encore au lycée moi, lycéen', reply: 'ah oui ?' },
      { situation: 'asks_personal_contact', fan: 'donne moi ton snap', reply: 'je reste ici moi' },
    ];
    expect(pickExamplePairs(bank, { ...base, intent: 'asks_personal_contact' }).map((c) => c.index)).toEqual([
      1,
    ]);
  });

  it('names each exchange apart from her corrections in the call log', () => {
    expect(examplePairId(3)).toBe('pair:3');
  });
});
