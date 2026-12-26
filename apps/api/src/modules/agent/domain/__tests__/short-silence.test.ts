import { describe, expect, it } from 'vitest';

import { brainEndsSilence, ownsUp, shortSilenceUntil, silenceEnd } from '../short-silence';

// Invented settings: the agency's own are entered in her sheet, never written here.
const SETTING = { hours: 5, gapHours: 31 };
const NOW = new Date('2026-12-01T20:00:00Z');
const hours = (n: number): number => n * 3_600_000;
const at = (offsetHours: number): Date => new Date(NOW.getTime() + hours(offsetHours));

const start = {
  setting: SETTING,
  risks: ['insult'],
  protectedFan: false,
  justBought: false,
  lastSince: null,
  now: NOW,
};

describe('shortSilenceUntil', () => {
  it('starts when he belittles her, for her setting', () => {
    expect(shortSilenceUntil(start)).toEqual(at(5));
  });

  it('never starts without her setting, nor without his insult', () => {
    expect(shortSilenceUntil({ ...start, setting: undefined })).toBeNull();
    expect(shortSilenceUntil({ ...start, risks: [] })).toBeNull();
    // Pressure read as a threat goes to a human, never a silence.
    expect(shortSilenceUntil({ ...start, risks: ['harassment'] })).toBeNull();
  });

  it('never with distress, a possible minor, money trouble, a protected fan or just after a purchase', () => {
    for (const risk of ['distress', 'self_harm', 'minor_suspected', 'money_trouble', 'no_budget'])
      expect(shortSilenceUntil({ ...start, risks: ['insult', risk] })).toBeNull();
    expect(shortSilenceUntil({ ...start, protectedFan: true })).toBeNull();
    expect(shortSilenceUntil({ ...start, justBought: true })).toBeNull();
  });

  it('keeps her gap between two silences', () => {
    expect(shortSilenceUntil({ ...start, lastSince: at(-30) })).toBeNull();
    expect(shortSilenceUntil({ ...start, lastSince: at(-31) })).toEqual(at(5));
  });
});

describe('silenceEnd', () => {
  const read = {
    since: at(-1),
    until: at(4),
    now: NOW,
    fanTexts: ['t’es vraiment susceptible'],
    lastPurchaseAt: null,
    careOpen: false,
  };

  it('holds while he only writes again', () => {
    expect(silenceEnd(read)).toBeNull();
  });

  it('ends on a real apology, a purchase, or when it runs out', () => {
    expect(silenceEnd({ ...read, fanTexts: ['ok j’ai abusé'] })).toBe('apology');
    expect(silenceEnd({ ...read, lastPurchaseAt: at(-0.5) })).toBe('purchase');
    expect(silenceEnd({ ...read, lastPurchaseAt: at(-2) })).toBeNull();
    expect(silenceEnd({ ...read, now: at(4) })).toBe('over');
  });

  it('ends at once on dark thoughts or a care open, so that her safety net answers him', () => {
    expect(silenceEnd({ ...read, fanTexts: ['j’ai envie de mourir'] })).toBe('safety');
    expect(silenceEnd({ ...read, careOpen: true })).toBe('safety');
  });
});

describe('ownsUp', () => {
  it('reads what owns up, not a bare word of his', () => {
    expect(ownsUp('pardon, t’as raison')).toBe(true);
    expect(ownsUp('Désolé pour tout à l’heure')).toBe(true);
    expect(ownsUp('tu boudes ?')).toBe(false);
  });

  it('reads the short and the plain ways he says sorry (Sécurité 23/12/2026)', () => {
    for (const text of [
      'dsl',
      'Désolée',
      'mes excuses',
      'excuses moi',
      'j’ai merdé',
      'j’aurais pas dû dire ça',
    ]) {
      expect(ownsUp(text), text).toBe(true);
    }
    expect(ownsUp('je m’excuse pas, c’est vrai')).toBe(false);
  });
});

describe('brainEndsSilence', () => {
  it('ends on a risk that needs care or a human, never on his insult alone', () => {
    expect(brainEndsSilence(['insult'])).toBe(false);
    expect(brainEndsSilence(['insult', 'distress'])).toBe(true);
    expect(brainEndsSilence(['self_harm'])).toBe(true);
    expect(brainEndsSilence(['harassment'])).toBe(true);
  });
});
