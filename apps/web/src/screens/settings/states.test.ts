import { AccountPayRulesListSchema, type AccountPayRulesList } from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import { ownAlertsText, payRulesState } from './states';

const id = (n: number): string => `0199f2a0-0000-7000-8000-${String(n).padStart(12, '0')}`;

/* Invented accounts and rates (ADR 0010). */
const rulesOf = (accounts: readonly { bare?: boolean; observed?: number }[]): AccountPayRulesList =>
  AccountPayRulesListSchema.parse({
    currentPeriod: '2026-10-16',
    accounts: accounts.map(({ bare = false, observed = null }, index) => ({
      account: {
        id: id(10 + index),
        creatorId: id(1 + index),
        creatorName: 'Inès Moreau',
        platform: 'reveal',
        handle: 'ines',
        archived: false,
      },
      rules: bare
        ? []
        : [
            {
              id: id(500 + index),
              platformAccountId: id(10 + index),
              creatorId: id(1 + index),
              fromPeriod: '2026-10-01',
              currency: 'EUR',
              vatBps: 0,
              platformFeeBps: 1_500,
              earningsSource: 'declared',
              createdAt: '2026-10-01T00:00:00.000Z',
            },
          ],
      checkedPeriod: null,
      observedVatBps: observed,
    })),
  });

describe('what a section of Réglages says before it is opened', () => {
  it.each([
    [0, 'Alertes du système seulement'],
    [1, '1 alerte à toi'],
    [3, '3 alertes à toi'],
  ])('counts his own alerts: %i', (count, text) => {
    expect(ownAlertsText(count)).toBe(text);
  });

  it.each([
    ['every account up to date', [{}], 'À jour', 'quiet'],
    ['one without rules', [{ bare: true }, {}], 'Un compte sans règles', 'warn'],
    ['two without rules', [{ bare: true }, { bare: true }], '2 comptes sans règles', 'warn'],
    ['a VAT its platform reads otherwise', [{ observed: 2_000 }], 'TVA à corriger', 'warn'],
    ['rules missing before a VAT', [{ observed: 2_000 }, { bare: true }], 'Un compte sans règles', 'warn'],
  ])('says what the pay rules wait for: %s', (_case, accounts, text, tone) => {
    expect(payRulesState(rulesOf(accounts))).toEqual({ text, tone });
  });
});
