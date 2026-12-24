import { EverydaySubjectIdSchema, newId, type EverydayReading, type FanFlags } from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import { everydayWishOf } from '../everyday-wish';

const DRAWING = newId(EverydaySubjectIdSchema);
const PIANO = newId(EverydaySubjectIdSchema);
const TURN = {
  subjects: [
    { ref: 'q1', id: DRAWING, label: 'en train de dessiner' },
    { ref: 'q2', id: PIANO, label: 'au piano' },
  ],
  care: false,
  flags: undefined,
  settings: { forbiddenTerms: ['araignée'], neverDo: ['pieds'] },
};
const brief = (everydaySubject?: EverydayReading) => ({
  intent: 'small_talk' as const,
  risks: [],
  ...(everydaySubject !== undefined && { everydaySubject }),
});
const photo = (label: string) => brief({ label, medium: 'photo' });

describe('the everyday subject of his message, as code keeps it (ADR 0203)', () => {
  it('reads a subject she has by its short id, and a new one by its name', () => {
    expect(everydayWishOf(brief({ ref: 'q2' }), TURN)).toEqual({ subjectId: PIANO });
    expect(everydayWishOf(brief({ label: 'avec le chien', medium: 'video' }), TURN)).toEqual({
      label: 'avec le chien',
      medium: 'video',
    });
  });

  it('keeps nothing when he speaks of none, or the brain names one it was not given', () => {
    expect(everydayWishOf(undefined, TURN)).toBeUndefined();
    expect(everydayWishOf(brief(), TURN)).toBeUndefined();
    expect(everydayWishOf(brief({ ref: 'q3' }), TURN)).toBeUndefined();
  });

  it.each(['nue sous la douche', 'En lingerie', 'les fesses au soleil', 'à poil', 'déshabillée', 'nu.e'])(
    'never asks an everyday photo that is not dressed: « %s »',
    (label) => {
      expect(everydayWishOf(photo(label), TURN)).toBeUndefined();
    },
  );

  it.each(['au 06 12 34', 'sur @compte', 'voir exemple.com'])(
    'drops a contact in a name: « %s »',
    (label) => {
      expect(everydayWishOf(photo(label), TURN)).toBeUndefined();
    },
  );

  it('never asks what her persona refuses', () => {
    expect(everydayWishOf(photo('avec une araignée'), TURN)).toBeUndefined();
    expect(everydayWishOf(photo('le pied dans l’eau'), TURN)).toBeUndefined();
  });

  it('asks nothing for a fan in care, held back, or on a message that carries a risk or speaks of sex', () => {
    const wish = photo('au piano');
    const since = '2026-12-01T10:00:00.000Z';
    const flags: FanFlags[] = [
      { doNotContact: true },
      { salesFrozen: { reason: 'money_trouble', since } },
      { ageDisputed: { since, by: 'policy' } },
    ];
    expect(everydayWishOf(wish, TURN)).toBeDefined();
    expect(everydayWishOf(wish, { ...TURN, care: true })).toBeUndefined();
    for (const each of flags) expect(everydayWishOf(wish, { ...TURN, flags: each })).toBeUndefined();
    expect(everydayWishOf({ ...wish, risks: ['distress'] }, TURN)).toBeUndefined();
    expect(everydayWishOf({ ...wish, intent: 'sexting' }, TURN)).toBeUndefined();
  });
});
