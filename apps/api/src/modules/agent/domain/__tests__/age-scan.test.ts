import { describe, expect, it } from 'vitest';

import { ageSignsIn, unsettledAgeSigns, type ScannedMessage } from '../age-scan';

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
