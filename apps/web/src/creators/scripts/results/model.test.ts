import {
  PlatformScriptIdSchema,
  type ScriptPerformanceDto,
  type ScriptPerformanceList,
} from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import { compares, resultsState } from './model';

/* Invented scripts and figures. */
const script = (name: string, fans: number, revenuePerFanMinor: number | null): ScriptPerformanceDto => ({
  id: PlatformScriptIdSchema.parse(crypto.randomUUID()),
  name,
  moment: null,
  currency: 'EUR',
  fans,
  revenueMinor: 0,
  revenuePerFanMinor,
  steps: [],
  revealSince: null,
});
const list = (...scripts: ScriptPerformanceDto[]): ScriptPerformanceList => ({
  days: 30,
  since: '2026-11-25T00:00:00.000Z',
  minFans: 20,
  scripts,
});

describe('Créatrices › Contenu › Scripts › Résultats', () => {
  it('never puts a script ahead of one too few fans have played (recette 25/12)', () => {
    const one = list(script('Soirée', 23, 1300), script('Matin', 8, null));
    expect(compares(one)).toBe(false);
    expect(resultsState(one).text).toMatch(/^Soirée, 13/u);
  });

  it('says which leads once two have a figure', () => {
    const two = list(script('Soirée', 23, 1300), script('Matin', 21, 900));
    expect(compares(two)).toBe(true);
    expect(resultsState(two).text).toMatch(/^Soirée en tête, 13/u);
  });
});
