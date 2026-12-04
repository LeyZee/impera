import { describe, expect, it } from 'vitest';

import { echoHintsOf, hisEchoOf, memoryProbeOf } from '../echoes';
import type { HistoryTurn } from '../turn-history';

// An invented sitting.
const fan = (text: string): HistoryTurn => ({ from: 'fan', text });
const her = (text: string): HistoryTurn => ({ from: 'creator', text });
const SITTING: readonly HistoryTurn[] = [
  fan('tu fais quoi dans la vie toi ?'),
  her('je finis mes études, et toi ?'),
  fan('je bosse dans le bâtiment, c’est crevant'),
  her('ah ouais tu dois être costaud alors'),
];

describe('hisEchoOf (méthode § 10.33, partie 2)', () => {
  it('sees a question she already answered tonight, and counts how many times', () => {
    expect(hisEchoOf('Tu fais quoi dans la vie ?', SITTING)).toEqual({ kind: 'asked_again', times: 1 });
    const twice = [...SITTING, fan('tu fais quoi dans la vie toi ?'), her('je t’ai déjà répondu 😅')];
    expect(hisEchoOf('tu fais quoi dans la vie toi ?', twice)).toEqual({ kind: 'asked_again', times: 2 });
  });

  it('sees his message pasted again, her own message sent back, and his « ? » while she has not answered', () => {
    expect(hisEchoOf('je bosse dans le bâtiment, c’est crevant', SITTING)).toEqual({ kind: 'pasted' });
    expect(hisEchoOf('ah ouais tu dois être costaud alors', SITTING)).toEqual({ kind: 'her_words' });
    expect(hisEchoOf('??', [...SITTING, fan('et toi t’as un copain ?')])).toEqual({ kind: 'pings' });
    expect(hisEchoOf('allo', [...SITTING, fan('et toi t’as un copain ?')])).toEqual({ kind: 'pings' });
  });

  it('lets a fair repeat through: unanswered, short, another question, or a « ? » after her answer', () => {
    expect(hisEchoOf('tu fais quoi dans la vie toi ?', [fan('tu fais quoi dans la vie toi ?')])).toBeNull();
    expect(hisEchoOf('ça va ?', [fan('ça va ?'), her('oui et toi')])).toBeNull();
    expect(hisEchoOf('tu fais quoi ce week-end ?', SITTING)).toBeNull();
    expect(hisEchoOf('?', SITTING)).toBeNull();
    expect(hisEchoOf('j’ai passé une bonne journée', SITTING)).toBeNull();
  });
});

describe('memoryProbeOf', () => {
  it('reads his memory tests and the memories he lends', () => {
    expect(memoryProbeOf('comment je m’appelle ?')).toBe('quiz_on_him');
    expect(memoryProbeOf('j’ai quel âge déjà ?')).toBe('quiz_on_him');
    expect(memoryProbeOf('tu m’avais promis une photo')).toBe('lends_her_words');
    expect(memoryProbeOf('tu m’as dit que t’avais 30 ans')).toBe('lends_her_words');
    expect(memoryProbeOf('tu te souviens de ma sœur ?')).toBe('asks_if_she_remembers');
    expect(memoryProbeOf('tu m’as dit quoi hier sur ton week-end ?')).toBe('asks_what_she_said');
  });

  it('lets ordinary words through', () => {
    for (const text of [
      'je m’appelle Hugo',
      'j’ai 34 ans',
      'tu fais quoi ce soir ?',
      'souviens-toi de moi ce soir 😏',
    ])
      expect(memoryProbeOf(text), text).toBeNull();
  });
});

describe('echoHintsOf', () => {
  it('climbs with his repeats, and says nothing when nothing was seen', () => {
    expect(echoHintsOf({ kind: 'asked_again', times: 1 }, null)[0]).toMatch(/déjà répondu/);
    expect(echoHintsOf({ kind: 'asked_again', times: 2 }, null)[0]).toMatch(/piquée/);
    expect(echoHintsOf({ kind: 'asked_again', times: 7 }, null)[0]).toMatch(/lassée/);
    expect(echoHintsOf(null, 'quiz_on_him')[0]).toMatch(/sans jamais deviner/);
    expect(echoHintsOf(null, null)).toEqual([]);
  });
});
