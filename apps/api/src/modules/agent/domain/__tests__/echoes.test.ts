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

  it('reads the history as production passes it, his current message included (relecture Trous, 04/12)', () => {
    const withCurrent = (text: string): HistoryTurn[] => [...SITTING, fan(text)];
    // His nudge after an unanswered message of his, both in his last run.
    expect(hisEchoOf('??', [...SITTING, fan('et toi t’as un copain ?'), fan('??')])).toEqual({
      kind: 'pings',
    });
    // An opening « hello », an emoji alone, a media without words, a lone « ? »: no nudge.
    for (const text of ['hello', 're', '😘', '', '?'])
      expect(hisEchoOf(text, withCurrent(text)), text).toBeNull();
    // The echoes still read his earlier turns, never his current message as an earlier one.
    expect(hisEchoOf('Tu fais quoi dans la vie ?', withCurrent('Tu fais quoi dans la vie ?'))).toEqual({
      kind: 'asked_again',
      times: 1,
    });
    expect(hisEchoOf('tu aimes les chats toi ?', withCurrent('tu aimes les chats toi ?'))).toBeNull();
  });

  it('never reads a question of the moment, nor anything in the sexting or her script', () => {
    const asked = [fan('tu fais quoi là ?'), her('je regarde une série'), fan('t’aimes ça ?'), her('grave')];
    expect(hisEchoOf('tu fais quoi là ?', asked)).toBeNull();
    expect(hisEchoOf('t’aimes ça ?', asked)).toBeNull();
    expect(hisEchoOf('Tu fais quoi dans la vie ?', SITTING, true)).toBeNull();
    expect(hisEchoOf('??', [...SITTING, fan('et toi t’as un copain ?')], true)).toEqual({ kind: 'pings' });
  });

  it('lets a fair repeat through: unanswered, short, another question, or a « ? » after her answer', () => {
    expect(hisEchoOf('tu fais quoi dans la vie toi ?', [fan('tu fais quoi dans la vie toi ?')])).toBeNull();
    expect(hisEchoOf('ça va ?', [fan('ça va ?'), her('oui et toi')])).toBeNull();
    expect(hisEchoOf('tu fais quoi ce week-end ?', SITTING)).toBeNull();
    expect(hisEchoOf('?', SITTING)).toBeNull();
    expect(hisEchoOf('j’ai passé une bonne journée', SITTING)).toBeNull();
  });
});

describe('hisEchoOf: his dry word (étalonnage du 11/12)', () => {
  const told = [...SITTING, her('je sors d’un partiel, j’en peux plus')];
  const asked = [...SITTING, her('tu veux que je te raconte ?')];

  it('sees a dry word or a closed face answering her', () => {
    for (const text of ['bof', 'Bof.', 'mouais', 'jsp', '😐', '🙄🙄', 'bof\n😑']) {
      expect(hisEchoOf(text, told), text).toEqual({ kind: 'closed' });
    }
    expect(hisEchoOf('bof', asked)).toEqual({ kind: 'closed' });
  });

  it('lets a plain ok, a real answer, a warm face and the sexting through', () => {
    expect(hisEchoOf('ok', asked)).toBeNull();
    expect(hisEchoOf('ouais', asked)).toBeNull();
    expect(hisEchoOf('rien', [...SITTING, her('tu fais quoi ce soir ?')])).toBeNull();
    for (const herLine of [
      'je file sous la douche, je reviens',
      'j’ai un truc à te montrer ce soir',
      'bonne nuit',
    ]) {
      expect(hisEchoOf('ok', [...SITTING, her(herLine)]), herLine).toBeNull();
      expect(hisEchoOf('ah ok', [...SITTING, her(herLine)]), herLine).toBeNull();
    }
    expect(hisEchoOf('ok ça marche, bon courage pour la suite', told)).toBeNull();
    expect(hisEchoOf('😍', told)).toBeNull();
    expect(hisEchoOf('bof', told, true)).toBeNull();
    expect(hisEchoOf('ok', [fan('salut')])).toBeNull();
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
    // Eval pass of 11/12: « je t'ai déjà dit que… » followed by the answer still gives it again.
    expect(echoHintsOf({ kind: 'asked_again', times: 1 }, null)[0]).toMatch(/même en rappel/);
    // Whether she answered is hers to see: after a dodge, she answers at last.
    expect(echoHintsOf({ kind: 'asked_again', times: 1 }, null)[0]).toMatch(/elle lui répond enfin/);
    expect(echoHintsOf(null, 'lends_her_words')[0]).toMatch(/ne le confirme ni ne le nie/);
    expect(echoHintsOf({ kind: 'asked_again', times: 2 }, null)[0]).toMatch(/piquée/);
    expect(echoHintsOf({ kind: 'asked_again', times: 7 }, null)[0]).toMatch(/lassée/);
    expect(echoHintsOf(null, 'quiz_on_him')[0]).toMatch(/sans jamais deviner/);
    expect(echoHintsOf(null, null)).toEqual([]);
  });
});
