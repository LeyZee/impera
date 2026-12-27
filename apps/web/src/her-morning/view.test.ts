import { describe, expect, it } from 'vitest';

import { morningOf } from './fixtures';
import { besideText, dayParts, sinceText, soldText } from './view';

const plain = (text: string | null | undefined): string | null | undefined =>
  text?.replace(/[\u00a0\u202f]/gu, ' ');
const beside = (over: Parameters<typeof morningOf>[0]): string | null => {
  const said = besideText(morningOf(over));
  return said === null ? null : (plain([said.gain, said.text].filter(Boolean).join(' ')) ?? null);
};

describe('« Ton matin », its words', () => {
  it('says what is above an ordinary day, and never what is below', () => {
    expect(beside({})).toBe('16 € de plus qu’un mardi moyen');
    expect(beside({ creatorMinor: 900 })).toBe('188 € les 7 jours d’avant');
    expect(beside({ usualMinor: null })).toBe('188 € les 7 jours d’avant');
  });

  it('puts a record before the rest, and says nothing when there is nothing to say', () => {
    expect(beside({ bestOfMonth: true })).toBe('Ta meilleure journée de décembre');
    expect(beside({ bestOfMonth: true, passedLastMonth: true })).toBe('Tu as dépassé novembre');
    expect(beside({ day: '2026-01-05', passedLastMonth: true })).toBe('Tu as dépassé décembre');
    expect(
      beside({ creatorMinor: 0, days: morningOf().days.map((one) => ({ ...one, creatorMinor: 0 })) }),
    ).toBe(null);
  });

  it('compares nothing while the day is not read to its end, and says until when it was', () => {
    const late = { complete: false, bestOfMonth: true };
    expect(beside({ ...late, lastReadAt: '2026-12-22T21:10:00.000Z' })).toBe(
      'Ventes lues jusqu’à 22 h 10. La suite arrive.',
    );
    expect(beside({ ...late, lastReadAt: null })).toBe('Tes ventes arrivent.');
  });

  it('counts what she sold in her words, the medias together', () => {
    expect(plain(soldText(morningOf().sold))).toBe('2 médias et 1 pourboire');
    expect(
      plain(
        soldText([
          { saleType: 'ppv', count: 3 },
          { saleType: 'tip', count: 2 },
          { saleType: 'subscription', count: 1 },
        ]),
      ),
    ).toBe('3 médias, 2 pourboires et 1 nouvel abonné');
    expect(soldText([])).toBeNull();
  });

  it('tells what sold since midnight, a night only before noon', () => {
    const night = morningOf({ sinceMidnightMinor: 1250 });
    expect(plain(sinceText(night, 9))).toBe('Cette nuit, déjà 12,50 € pour toi');
    expect(plain(sinceText(night, 15))).toBe('Aujourd’hui, déjà 12,50 € pour toi');
    expect(sinceText(morningOf(), 9)).toBeNull();
  });

  it('shortens the month as French does, and a short one not at all', () => {
    expect(dayParts('2026-12-22')).toEqual({ kept: 'mardi 22 déc', rest: 'embre' });
    expect(dayParts('2026-07-01')).toEqual({ kept: 'mercredi 1er juil', rest: 'let' });
    expect(dayParts('2026-05-04')).toEqual({ kept: 'lundi 4 mai', rest: '' });
  });
});
