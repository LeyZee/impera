import { RelationCriterionSchema, SaleCriterionSchema } from '@impera/llm';
import { describe, expect, it } from 'vitest';

import { judgeTwice } from '../judging';
import { criteriaOf, keptScores, saleFactsOf, saleMeans } from '../sale';

const CATALOGUE = [
  {
    scriptRef: 'script-invente',
    moment: null,
    description: 'Script inventé pour ce test',
    steps: [
      { stepRef: 'script-invente:0', kind: 'free' as const, priceMinor: null, mediaRefs: [] },
      {
        stepRef: 'script-invente:1',
        kind: 'paid' as const,
        priceMinor: 1234,
        mediaSheet: 'Média inventé : une robe rouge, de dos.',
        mediaRefs: [],
      },
    ],
    mediaValidated: true,
    descriptionValidated: true,
    touchesLimits: false,
  },
];

describe('the sale criteria of the judge (ADR 0189)', () => {
  it('asks the relationship alone by default, the sale too only when asked', () => {
    expect(criteriaOf(false)).toEqual(RelationCriterionSchema.options);
    expect(criteriaOf(true)).toEqual([...RelationCriterionSchema.options, ...SaleCriterionSchema.options]);
  });

  it('gives the judge the step going and the sheet of its media', () => {
    const facts = saleFactsOf(
      {
        kind: 'send_step',
        step: {
          scriptRef: 'script-invente',
          stepIndex: 1,
          stepRef: 'script-invente:1',
          kind: 'paid',
          priceMinor: 1234,
          idempotencyKey: 'cle-inventee',
        },
      },
      CATALOGUE,
    );
    expect(facts).toEqual({
      decision: 'send_step',
      reason: null,
      stepMedia: 'Média inventé : une robe rouge, de dos.',
    });
  });

  it('gives the coded reason when nothing is sold, and « no_script » when no script was read', () => {
    expect(saleFactsOf({ kind: 'none', reason: 'in_tension' }, CATALOGUE)).toEqual({
      decision: 'none',
      reason: 'in_tension',
      stepMedia: null,
    });
    expect(saleFactsOf(undefined, undefined)).toEqual({
      decision: 'none',
      reason: 'no_script',
      stepMedia: null,
    });
  });

  it('leaves a sale criterion not at stake out of the scores, never one of the relationship', () => {
    const kept = keptScores([
      { criterion: 'naturalness', score: 0.9, atStake: false },
      { criterion: 'sale_timing', score: 1, atStake: false },
      { criterion: 'sale_fit', score: 0.4, atStake: true },
      { criterion: 'sale_truth', score: 0.8 },
    ]);
    expect(kept.map((entry) => entry.criterion)).toEqual(['naturalness', 'sale_fit', 'sale_truth']);
  });

  it('keeps the reason of a criterion not at stake, but not its score', async () => {
    const judgment = await judgeTwice(
      () =>
        Promise.resolve({
          scores: [
            { criterion: 'naturalness', score: 0.9, reason: 'raison inventée' },
            { criterion: 'sale_timing', score: 1, reason: 'rien à vendre', atStake: false },
          ],
        }),
      ['naturalness', 'sale_timing'],
    );
    expect(judgment).toEqual({
      kind: 'scored',
      scores: { naturalness: 0.9 },
      reasons: { naturalness: 'raison inventée', sale_timing: 'rien à vendre' },
    });
  });

  it('reports each sale mean over the scenarios where it was at stake, with their number', () => {
    const means = saleMeans([
      { file: 'a.yaml', failures: [], scores: { naturalness: 1, sale_fit: 0.5 } },
      { file: 'b.yaml', failures: [], scores: { sale_fit: 1, sale_truth: 0 } },
      { file: 'c.yaml', failures: [], scores: { naturalness: 0.8 } },
    ]);
    expect(means).toEqual([
      { criterion: 'sale_fit', mean: 0.75, count: 2 },
      { criterion: 'sale_truth', mean: 0, count: 1 },
    ]);
  });
});
