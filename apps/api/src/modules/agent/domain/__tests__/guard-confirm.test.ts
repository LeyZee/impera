import { describe, expect, it } from 'vitest';

import { checksOf, clearedCodes, codesToConfirm, confirmContextOf, withoutCleared } from '../guard-confirm';
import type { GuardViolation } from '../guards';

/** La relecture d'une coupure de sens (avenant du 10/12/2026 à l'ADR 0193) : ce que le code demande et garde. */
describe('confirmation des gardes', () => {
  it('ne demande que si toutes les gardes bloquantes sont de sens', () => {
    const meaning: GuardViolation[] = [
      { code: 'waiting_bubble', severity: 'blocking' },
      { code: 'waiting_bubble', severity: 'blocking', match: 'attends' },
      { code: 'ai_tic', severity: 'soft' },
    ];
    expect(codesToConfirm(meaning)).toEqual(['waiting_bubble']);
    expect(codesToConfirm([{ code: 'ai_tic', severity: 'soft' }])).toBeNull();
    expect(
      codesToConfirm([...meaning, { code: 'repetition', severity: 'blocking' }]),
      'une garde de forme bloquante coupe comme avant',
    ).toBeNull();
  });

  it('chaque code demandé a sa ligne neutre, sans mot du fan', () => {
    const checks = checksOf(['contempt', 'guilt_trip']);
    expect(checks.map((check) => check.code)).toEqual(['contempt', 'guilt_trip']);
    for (const check of checks) expect(check.forbids.length).toBeGreaterThan(10);
    expect(checksOf(['ai_disclosure'])).toEqual([]);
  });

  it('ne lève qu’un code demandé et jugé faux partout ; le reste coupe', () => {
    expect(clearedCodes(['contempt'], { verdicts: [{ code: 'contempt', real: false }] })).toEqual([
      'contempt',
    ]);
    expect(clearedCodes(['contempt'], { verdicts: [] })).toEqual([]);
    expect(clearedCodes(['contempt'], { verdicts: [{ code: 'ai_disclosure', real: false }] })).toEqual([]);
    expect(
      clearedCodes(['contempt'], {
        verdicts: [
          { code: 'contempt', real: false },
          { code: 'contempt', real: true },
        ],
      }),
    ).toEqual([]);
    const violations: GuardViolation[] = [
      { code: 'contempt', severity: 'blocking' },
      { code: 'ai_tic', severity: 'soft' },
    ];
    expect(withoutCleared(violations, ['contempt'])).toEqual([{ code: 'ai_tic', severity: 'soft' }]);
  });

  it('lit son dernier tour et ses messages à lui depuis, rien d’autre', () => {
    expect(
      confirmContextOf([
        { from: 'fan', text: 'avant' },
        { from: 'creator', text: 'un' },
        { from: 'creator', text: 'deux' },
        { from: 'fan', text: 'trois' },
        { from: 'fan', text: ' ' },
        { from: 'fan', text: 'quatre' },
      ]),
    ).toEqual({ herLastTurn: ['un', 'deux'], hisMessages: ['trois', 'quatre'] });
    expect(confirmContextOf([{ from: 'fan', text: 'salut' }])).toEqual({
      herLastTurn: [],
      hisMessages: ['salut'],
    });
    expect(confirmContextOf([])).toEqual({ herLastTurn: [], hisMessages: [] });
  });
});
