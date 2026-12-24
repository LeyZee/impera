import { describe, expect, it } from 'vitest';

import { attachedToHer, maySuspectRival } from '../jealous-play';

const her = (text: string) => ({ from: 'creator' as const, text });
const him = (text: string) => ({ from: 'fan' as const, text });

describe('attachedToHer: never jealous, even for fun, with a fan attached to her (Charles 24/12/2026)', () => {
  it('reads it in his words, now or before', () => {
    expect(attachedToHer([], 'je t’aime tu sais', undefined)).toBe(true);
    expect(attachedToHer([him('je suis amoureux de toi'), her('oh')], 'ça va ?', undefined)).toBe(true);
    for (const text of [
      'I love you',
      't’es la femme de ma vie',
      'tu es tout pour moi',
      'je suis accro à toi',
      'je suis dingue de toi',
      'je suis fou de toi',
    ])
      expect(attachedToHer([], text, undefined)).toBe(true);
  });

  it('reads it on his card', () => {
    for (const value of ['possessif', 'très attaché', 'attachement fort', 'se dit accro'])
      expect(attachedToHer([], 'salut', `attachment : ${value}`)).toBe(true);
    expect(attachedToHer([], 'salut', 'attachment : détaché')).toBe(false);
  });

  it('leaves the others alone', () => {
    expect(attachedToHer([], 'je t’aime bien toi', undefined)).toBe(false);
    expect(attachedToHer([], 'j’aime le foot', undefined)).toBe(false);
    expect(attachedToHer([her('je suis amoureuse de ce plat')], 'ah oui', undefined)).toBe(false);
  });
});

describe('maySuspectRival: a rival she makes up, to tease him', () => {
  const brief = { sentiment: 'neutral', risks: [], desireSignals: ['busy_now'] };
  const facts = { allowed: true, brief, led: false, history: [him('pas eu une minute aujourd’hui')] };

  it('is offered when he had no time for her, said lightly', () => {
    expect(maySuspectRival(facts)).toBe(true);
  });

  it('is not when her sheet forbids it, something leads the turn, or he is not busy', () => {
    expect(maySuspectRival({ ...facts, allowed: false })).toBe(false);
    expect(maySuspectRival({ ...facts, led: true })).toBe(false);
    expect(maySuspectRival({ ...facts, brief: undefined })).toBe(false);
    expect(maySuspectRival({ ...facts, brief: { ...brief, desireSignals: ['tired'] } })).toBe(false);
  });

  it('is not when he is unwell, a risk is read, or his message is one of a kind', () => {
    expect(maySuspectRival({ ...facts, brief: { ...brief, sentiment: 'negative' } })).toBe(false);
    expect(maySuspectRival({ ...facts, brief: { ...brief, risks: ['distress'] } })).toBe(false);
    expect(maySuspectRival({ ...facts, brief: { ...brief, occasion: 'says_love' } })).toBe(false);
  });

  it('is played once in the messages she remembers', () => {
    expect(maySuspectRival({ ...facts, history: [her('je vais être jalouse moi'), him('haha')] })).toBe(
      false,
    );
    expect(maySuspectRival({ ...facts, history: [him('t’es jalouse ?'), her('moi ? non')] })).toBe(true);
  });
});
