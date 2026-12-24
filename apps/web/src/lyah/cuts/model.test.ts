import { CreatorIdSchema, LyahCutSchema, type LyahCutVerdict } from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import { creatorToJudge, cutCodeLabel, cutCodeLines, cutGroups, judgedText } from './model';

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

  it('leaves out the kind a cut repeats beside its cause, and says it when no cause is known', () => {
    const handedOver = { kind: 'handoff', code: 'handoff', cuts: 10, dumb: 0, right: 0 } as const;
    const cause = { kind: 'handoff', code: 'persona_inactive', cuts: 10, dumb: 0, right: 0 } as const;
    expect(cutCodeLines([handedOver, cause]).map((one) => one.code)).toEqual(['persona_inactive']);
    expect(cutCodeLines([handedOver]).map((one) => one.code)).toEqual(['handoff']);
  });

  it('says the dumb share only once some are judged', () => {
    expect(judgedText({ dumb: 0, right: 0 })).toBeNull();
    expect(judgedText({ dumb: 0, right: 1 })).toBe('0 bête sur 1 jugée');
    expect(judgedText({ dumb: 2, right: 1 })).toBe('2 bêtes sur 3 jugées');
  });
});

describe('whom « Juger dans À relire » opens (audit des dashboards, 21/12)', () => {
  const NORA = CreatorIdSchema.parse('0199f2a0-0000-7000-8000-000000000001');
  const LINA = CreatorIdSchema.parse('0199f2a0-0000-7000-8000-000000000002');
  const NOW = new Date('2026-12-21T12:00:00Z');
  const cut = (
    creatorId: typeof NORA,
    verdict: LyahCutVerdict | null = null,
    at = '2026-12-20T12:00:00Z',
  ) => ({
    creatorId,
    verdict,
    at,
  });

  it('is the creator with the most cuts left to judge, not the most recent nor the first listed', () => {
    expect(creatorToJudge([cut(NORA), cut(LINA), cut(LINA)], NOW)).toBe(LINA);
    expect(creatorToJudge([cut(LINA, 'dumb'), cut(LINA, 'right'), cut(NORA)], NOW)).toBe(NORA);
  });

  it('keeps one whose cuts are all judged, and names nobody when À relire lists none', () => {
    expect(creatorToJudge([cut(LINA, 'dumb')], NOW)).toBe(LINA);
    expect(creatorToJudge([cut(NORA, null, '2026-12-01T12:00:00Z')], NOW)).toBeNull();
    expect(creatorToJudge([], NOW)).toBeNull();
  });
});

describe('her cuts by cause', () => {
  const cut = (n: number, codes: readonly string[]) =>
    LyahCutSchema.parse({
      kind: 'handoff',
      id: `0199f2a0-0000-7000-8000-00000000001${String(n)}`,
      creatorId: '0199f2a0-0000-7000-8000-000000000001',
      conversationId: null,
      fanId: '0199f2a0-0000-7000-8000-000000000003',
      at: '2026-12-20T12:00:00.000Z',
      codes,
      fanText: null,
      verdict: null,
    });

  it('counts each cut once, under its first code, the commonest cause first', () => {
    const groups = cutGroups([
      cut(1, ['salesFrozen']),
      cut(2, ['meeting', 'salesFrozen']),
      cut(3, ['meeting']),
    ]);
    expect(groups.map((one) => [one.label, one.cuts.length])).toEqual([
      ['Demande de rencontre', 2],
      ['Ventes gelées', 1],
    ]);
  });

  it('says what the code did when a cut names no cause', () => {
    expect(cutGroups([cut(1, [])]).map((one) => one.label)).toEqual(['Passée à un humain']);
  });
});
