import type { PlaygroundAnswer } from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import {
  filedAck,
  handoffReasons,
  waitingReason,
  isCare,
  isHandoff,
  isWaiting,
  unansweredReason,
} from './model';

describe('the playground’s words', () => {
  it('says what a correction became, and in the demo that nothing was filed', () => {
    expect(filedAck(false, true)).toBe('Sa voix s’en sert maintenant d’exemple, ici et avec ses vrais fans.');
    expect(filedAck(false, true, ['Elle se dit IA'])).toBe(
      'Gardée comme correction, mais pas dans sa banque : elle se dit IA.',
    );
    expect(filedAck(false, false)).toBe('Gardée comme correction.');
    expect(filedAck(true, true)).toBe('Démo : rien n’est rangé pour de vrai.');
  });
});

describe('unansweredReason (recette AGT 06/11)', () => {
  const blank: PlaygroundAnswer = {
    bubbles: [],
    isBlocked: true,
    violations: [],
    latencyMs: 0,
    costEur: 0,
    isFallback: false,
  };

  it('says why nothing was written: no model answered, or the day’s budget is spent', () => {
    expect(unansweredReason({ ...blank, failure: 'grok-4.7: unavailable' })).toBe(
      'aucun modèle IA n’a répondu, régénère dans un instant',
    );
    expect(unansweredReason({ ...blank, failure: 'plafond du jour atteint' })).toBe(
      'le budget IA du jour est atteint, rien ne s’écrit avant demain',
    );
  });

  it('leaves a sentence the guards stopped, and a written answer, to « Bloquée avant envoi »', () => {
    expect(unansweredReason(null)).toBeNull();
    expect(unansweredReason({ ...blank, isBlocked: false, failure: 'x' })).toBeNull();
    expect(unansweredReason({ ...blank, failure: 'x', bubbles: ['salut'] })).toBeNull();
    expect(
      unansweredReason({
        ...blank,
        failure: 'x',
        violations: [{ code: 'assistant_output', label: 'Répond comme un assistant', severity: 'blocking' }],
      }),
    ).toBeNull();
  });
});

describe('the risk policy as production runs it (AGE-01)', () => {
  const plain: PlaygroundAnswer = {
    bubbles: [],
    isBlocked: false,
    violations: [],
    latencyMs: 1,
    costEur: 0,
    isFallback: false,
  };

  it('reads a handoff, a wait and the care mode from the code’s decision, not from the brain’s action', () => {
    const minor = { ...plain, hold: { kind: 'handoff' as const, detail: ['minor_suspected'] } };
    expect(isHandoff(minor)).toBe(true);
    expect(handoffReasons(minor)).toHaveLength(1);
    expect(handoffReasons({ ...plain, hold: { kind: 'handoff', detail: ['brain'] } })).toEqual([]);
    expect(isWaiting({ ...plain, hold: { kind: 'no_reply', detail: ['wait'] } })).toBe(true);
    expect(waitingReason({ ...plain, hold: { kind: 'no_reply', detail: ['wait'] } }).title).toContain(
      'revenait',
    );
    expect(
      waitingReason({ ...plain, hold: { kind: 'no_reply', detail: ['short_silence'] } }).title,
    ).toContain('boude');
    expect(handoffReasons({ ...plain, hold: { kind: 'handoff', detail: ['alert_keyword:avocat'] } })).toEqual(
      ['Mot d’alerte de sa fiche, « avocat »'],
    );
    expect(isCare({ ...plain, hold: { kind: 'care', detail: ['distress'] } })).toBe(true);
    expect([isHandoff(plain), isWaiting(plain), isCare(plain)]).toEqual([false, false, false]);
  });
});
