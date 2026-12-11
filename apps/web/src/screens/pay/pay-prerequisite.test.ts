import {
  AccountPayRulesListSchema,
  type AccountPayRulesList,
  type EarningsSource,
  type SalesFeedStatus,
} from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import { isReady, payPrerequisites, prerequisiteText } from './pay-prerequisite';

/** Everything invented (ADR 0010): one account, its rules, Reveal's feed. */
const feed = (over: Partial<SalesFeedStatus> = {}): SalesFeedStatus => ({
  platform: 'reveal',
  state: 'connected',
  capabilities: ['sales', 'stats'],
  verifiedAt: '2026-12-01T08:00:00.000Z',
  lastReadAt: '2026-12-06T08:00:00.000Z',
  lastErrorKind: null,
  message: 'Connecté',
  quarantined: 0,
  firstLineAt: '2026-12-02T09:00:00.000Z',
  webhook: null,
  ...over,
});

const rules = (source: EarningsSource | null): AccountPayRulesList =>
  AccountPayRulesListSchema.parse({
    currentPeriod: '2026-12-01',
    accounts: [
      {
        account: {
          id: '018f3e5c-0000-7000-8000-0000000000a1',
          creatorId: '018f3e5c-0000-7000-8000-0000000000c1',
          creatorName: 'Créatrice inventée',
          platform: 'reveal',
          handle: 'creatrice_inventee',
          archived: false,
        },
        rules:
          source === null
            ? []
            : [
                {
                  id: '018f3e5c-0000-7000-8000-0000000000b1',
                  platformAccountId: '018f3e5c-0000-7000-8000-0000000000a1',
                  creatorId: '018f3e5c-0000-7000-8000-0000000000c1',
                  fromPeriod: '2026-12-01',
                  currency: 'EUR',
                  vatBps: 1234,
                  platformFeeBps: 1111,
                  earningsSource: source,
                  createdAt: '2026-11-30T08:00:00.000Z',
                },
              ],
        checkedPeriod: null,
      },
    ],
  });

describe('Paie says its prerequisite (audit of 06/12, point 9)', () => {
  it('says from when the check is possible while an account is paid on its reports', () => {
    const [one] = payPrerequisites([feed()], rules('declared'), 'Europe/Paris');
    expect(one).toEqual({ platform: 'reveal', from: '2027-01-01' });
    expect(one === undefined ? null : prerequisiteText(one, '2026-12-06', null)).toBe(
      'Tes chatteurs sont payés sur leurs rapports jusqu’à ta vérification de fiabilité, possible à partir du 01/01.',
    );
    expect(prerequisiteText({ platform: 'reveal', from: '2026-12-01' }, '2026-12-06', 'Reveal')).toBe(
      'Sur Reveal, tes chatteurs sont payés sur leurs rapports jusqu’à ta vérification de fiabilité, possible dès maintenant.',
    );
    expect(prerequisiteText({ platform: 'reveal', from: null }, '2026-12-06', null)).toContain(
      'possible une fois une quinzaine entière relevée',
    );
  });

  it('says nothing once paid on the net, without rules, or without a feed reading sales', () => {
    expect(payPrerequisites([feed()], rules('detected'), 'Europe/Paris')).toEqual([]);
    expect(payPrerequisites([feed()], rules(null), 'Europe/Paris')).toEqual([]);
    expect(payPrerequisites([feed({ state: 'needs_reconnect' })], rules('declared'), 'Europe/Paris')).toEqual(
      [],
    );
    expect(payPrerequisites([feed({ capabilities: ['stats'] })], rules('declared'), 'Europe/Paris')).toEqual(
      [],
    );
  });

  it("reads the register's first day in the agency's zone", () => {
    // 23:30 UTC on 30/11 is already 01/12 in Paris: the fortnight of the 1st is whole.
    const [one] = payPrerequisites(
      [feed({ firstLineAt: '2026-11-30T23:30:00.000Z' })],
      rules('declared'),
      'Europe/Paris',
    );
    expect(one?.from).toBe('2026-12-16');
    expect(payPrerequisites([feed({ firstLineAt: null })], rules('declared'), 'Europe/Paris')[0]?.from).toBe(
      null,
    );
  });

  it('is ready only once its day has come (Design, 10/12)', () => {
    expect(isReady({ platform: 'reveal', from: '2026-12-16' }, '2026-12-10')).toBe(false);
    expect(isReady({ platform: 'reveal', from: '2026-12-16' }, '2026-12-16')).toBe(true);
    expect(isReady({ platform: 'reveal', from: null }, '2026-12-16')).toBe(false);
  });
});
