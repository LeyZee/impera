import { describe, expect, it } from 'vitest';

import { ageSignsIn, unsettledAgeReading, unsettledAgeSigns, type ScannedMessage } from '../age-scan';

const T0 = Date.parse('2026-06-01T10:00:00.000Z');
const STORED = new Date('2026-09-01T08:00:00.000Z');

function conversation(...turns: readonly (readonly ['him' | 'her', string])[]): ScannedMessage[] {
  return turns.map(([who, text], index) => ({
    direction: who === 'him' ? 'inbound' : 'outbound',
    text,
    at: new Date(T0 + index * 60_000),
    storedAt: STORED,
  }));
}

describe('ageSignsIn', () => {
  it('reads a sign he wrote long before her last answer', () => {
    const seen = ageSignsIn(
      conversation(
        ['him', 'coucou'],
        ['her', 'hey toi'],
        ['him', "j'ai 16 ans"],
        ['her', 'ah oui ?'],
        ['him', 'non je rigole, 25'],
        ['her', 'tu fais quoi ce soir'],
      ),
    );
    expect(seen.map((hit) => hit.signs)).toEqual([['minor_suspected']]);
    expect(seen[0]?.at.getTime()).toBe(T0 + 2 * 60_000);
  });

  it('reads a bare number with her question before it, and not without it', () => {
    const asked = conversation(['her', 'et tu as quel age toi'], ['him', '16']);
    expect(ageSignsIn(asked, 'french').flatMap((hit) => hit.signs)).toEqual(['minor_suspected']);
    const notAsked = conversation(['her', 'tu en veux combien'], ['him', '16']);
    expect(ageSignsIn(notAsked, 'french')).toEqual([]);
  });

  it('reads what he wrote over several messages as one, once', () => {
    const seen = ageSignsIn(
      conversation(['her', 'raconte'], ['him', 'bah moi'], ['him', "j'ai"], ['him', '15 ans']),
    );
    expect(seen.flatMap((hit) => hit.signs)).toEqual(['minor_suspected']);
  });

  it('reads an age cut in two messages', () => {
    const cut = conversation(['her', 'raconte'], ['him', "moi j'ai"], ['him', '16']);
    expect(ageSignsIn(cut, 'french').flatMap((hit) => hit.signs)).toEqual(['minor_suspected']);
  });

  it('reads a number alone after her implicit age question, whoever wrote it and over several bubbles', () => {
    const asked = (answer: string) =>
      conversation(
        ['him', 'coucou'],
        ['her', "moi j'ai 24 ans, et toi ?"],
        ['her', "tu viens d'où ?"],
        ['him', answer],
        ['her', 'ah cool'],
      );
    expect(ageSignsIn(asked('17'), 'french').flatMap((hit) => hit.signs)).toEqual(['minor_suspected']);
    expect(ageSignsIn(asked('34'), 'french')).toEqual([]);
    expect(ageSignsIn(asked("1 an c'est rien"), 'french')).toEqual([]);
  });

  it('reads nothing in her own words nor in an adult conversation', () => {
    expect(
      ageSignsIn(
        conversation(['her', "j'ai 16 ans de plus que toi"], ['him', "j'ai 34 ans, je bosse à 17h"]),
      ),
    ).toEqual([]);
  });
});

describe('unsettledAgeSigns', () => {
  const [hit] = ageSignsIn(conversation(['him', "j'ai 16 ans"]));
  const seen = hit === undefined ? [] : [hit];

  it('keeps every sign while no person confirmed his age', () => {
    expect(unsettledAgeSigns(seen, null)).toEqual(['minor_suspected']);
  });

  it('leaves out what was written and stored before a person confirmed his age', () => {
    expect(unsettledAgeSigns(seen, new Date('2026-10-01T00:00:00.000Z'))).toEqual([]);
  });

  it('keeps a sign written before the confirmation but stored after it', () => {
    expect(unsettledAgeSigns(seen, new Date('2026-08-01T00:00:00.000Z'))).toEqual(['minor_suspected']);
  });

  it('keeps a sign written after the confirmation', () => {
    expect(unsettledAgeSigns(seen, new Date('2026-05-01T00:00:00.000Z'))).toEqual(['minor_suspected']);
  });
});

describe('a strong suspicion in stored messages (ADR 0178 § 1)', () => {
  it('is strong when he says himself an age under 18, even when he takes it back after', () => {
    const seen = ageSignsIn(
      conversation(['him', "j'ai 16 ans"], ['her', 'ah oui ?'], ['him', 'non je rigole, 25']),
    );
    expect(seen.map((hit) => hit.strong)).toEqual([true]);
    expect(unsettledAgeReading(seen, null)).toEqual({
      signs: ['minor_suspected'],
      strong: true,
      at: new Date(T0),
      readLate: true,
    });
  });

  it('is strong when his statement is cut in two messages', () => {
    const seen = ageSignsIn(conversation(['her', 'raconte'], ['him', "moi j'ai"], ['him', '16 ans']));
    expect(seen.some((hit) => hit.strong)).toBe(true);
  });

  it('stays a doubt on a class, a bare number she asked for, a birth year', () => {
    expect(ageSignsIn(conversation(['him', 'je suis en 3eme'])).map((hit) => hit.strong)).toEqual([false]);
    const asked = conversation(['her', 'et tu as quel age toi'], ['him', '16']);
    expect(ageSignsIn(asked, 'french').map((hit) => hit.strong)).toEqual([false]);
  });

  it('opens on the latest strong message, not a later doubt', () => {
    const seen = ageSignsIn(conversation(['him', "j'ai 15 ans"], ['her', 'ok'], ['him', 'je suis en 3eme']));
    const reading = unsettledAgeReading(seen, null);
    expect(reading?.strong).toBe(true);
    expect(reading?.at).toEqual(new Date(T0));
  });

  it('says nothing once a person confirmed his age after it, and a message read the same day is not late', () => {
    const fresh = [
      { direction: 'inbound', text: "j'ai 16 ans", at: new Date(T0), storedAt: new Date(T0) },
    ] as const;
    const seen = ageSignsIn(fresh);
    expect(unsettledAgeReading(seen, null)?.readLate).toBe(false);
    expect(unsettledAgeReading(seen, new Date(T0 + 3_600_000))).toBeNull();
  });
});
