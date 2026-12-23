import { describe, expect, it } from 'vitest';

import { ownAlertsText, payRulesState } from './states';

describe('what a section of Réglages says before it is opened', () => {
  it.each([
    [0, 'Celles du système'],
    [1, '1 alerte à toi'],
    [3, '3 alertes à toi'],
  ])('counts his own alerts: %i', (count, text) => {
    expect(ownAlertsText(count)).toBe(text);
  });

  it.each([
    [0, 'À jour', 'quiet'],
    [1, 'Un compte sans règles', 'warn'],
    [2, '2 comptes sans règles', 'warn'],
  ])('warns only when a pay rule is missing: %i', (missing, text, tone) => {
    expect(payRulesState(missing)).toEqual({ text, tone });
  });
});
