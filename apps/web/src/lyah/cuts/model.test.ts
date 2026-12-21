import { describe, expect, it } from 'vitest';

import { cutCodeLabel, cutCodeLines, judgedText } from './model';

describe('a cut’s codes in words (ADR 0193 § 2)', () => {
  it('says a cause, a guard, a sign and a limit in words, and an unknown code as it is', () => {
    expect(cutCodeLabel('meeting')).toBe('Demande de rencontre');
    expect(cutCodeLabel('love_declaration')).toBe('Une déclaration d’amour');
    expect(cutCodeLabel('minor_hint')).toBe('Signe faible d’âge');
    expect(cutCodeLabel('salesFrozen')).toBe('Ventes gelées');
    expect(cutCodeLabel('brand_new_code')).toBe('brand_new_code');
  });

  it('says a cut’s own kind in words when the reader lists it among its codes (audit UI 21/12)', () => {
    expect(cutCodeLabel('handoff')).toBe('Passée à un humain');
    expect(cutCodeLabel('retry')).toBe('Réponse réécrite');
  });

  it('keeps the most cut codes, at most the asked count', () => {
    const lines = cutCodeLines(
      [
        { kind: 'handoff', code: 'meeting', cuts: 1, dumb: 0, right: 0 },
        { kind: 'retry', code: 'ai_disclosure', cuts: 4, dumb: 0, right: 0 },
        { kind: 'flag', code: 'salesFrozen', cuts: 2, dumb: 0, right: 0 },
      ],
      2,
    );
    expect(lines.map((one) => one.code)).toEqual(['ai_disclosure', 'salesFrozen']);
  });

  it('says the dumb share only once some are judged', () => {
    expect(judgedText({ dumb: 0, right: 0 })).toBeNull();
    expect(judgedText({ dumb: 0, right: 1 })).toBe('0 bête sur 1 jugée');
    expect(judgedText({ dumb: 2, right: 1 })).toBe('2 bêtes sur 3 jugées');
  });
});
