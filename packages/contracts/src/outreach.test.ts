import { describe, expect, it } from 'vitest';

import { NudgeVerdictSchema, OutreachSettingSchema, type NudgeSetting } from './outreach';

/** Invented values, none of them the agency's. */
const nudges: NudgeSetting = {
  enabled: true,
  quietHours: { whale: 11, very_good: 11, good: 13, payer: 17, new: null },
  maxPerDay: 1,
  secondAfterHours: null,
  unansweredWaitHours: 19,
  unansweredBeforeSpacing: 3,
  spacedDays: [4, 9],
  afterMassMessageHours: 5,
  maxPerDayAllFans: 7,
  maxAwaiting: 3,
  validHours: 6,
};
const waitingRound = { maxWaitDays: 6, maxPerRound: 8 };

const paths = (value: unknown) =>
  OutreachSettingSchema.safeParse(value).error?.issues.map((issue) => issue.path.join('.'));

describe('her round and her nudges', () => {
  it('are both off when nothing was typed', () => {
    expect(OutreachSettingSchema.parse({})).toEqual({ waitingRound: null, nudges: null });
  });

  it('takes a whole setting, and refuses nudges on without the round', () => {
    expect(OutreachSettingSchema.safeParse({ waitingRound, nudges }).success).toBe(true);
    expect(paths({ waitingRound: null, nudges })).toEqual(['nudges']);
    expect(
      OutreachSettingSchema.safeParse({ waitingRound: null, nudges: { ...nudges, enabled: false } }).success,
    ).toBe(true);
  });

  it('asks the delay of a second nudge the same day, and days that rise', () => {
    expect(paths({ waitingRound, nudges: { ...nudges, maxPerDay: 2 } })).toEqual(['nudges.secondAfterHours']);
    expect(paths({ waitingRound, nudges: { ...nudges, secondAfterHours: 3 } })).toEqual([
      'nudges.secondAfterHours',
    ]);
    expect(paths({ waitingRound, nudges: { ...nudges, spacedDays: [9, 4] } })).toEqual(['nudges.spacedDays']);
  });
});

describe('the verdict of the brain', () => {
  const write = {
    decision: 'write',
    reason: 'Son entretien était hier',
    kind: 'his_life',
    angle: 'Lui demander comment s’est passé son entretien',
    waitUntil: null,
  };

  it('writes only with something to say', () => {
    expect(NudgeVerdictSchema.safeParse(write).success).toBe(true);
    expect(NudgeVerdictSchema.safeParse({ ...write, angle: null }).success).toBe(false);
    expect(NudgeVerdictSchema.safeParse({ ...write, kind: 'sale' }).success).toBe(false);
  });

  it('waits until a day', () => {
    const wait = { decision: 'wait', reason: 'Il passe Noël en famille', kind: null, angle: null };
    expect(NudgeVerdictSchema.safeParse({ ...wait, waitUntil: '2026-12-27' }).success).toBe(true);
    expect(NudgeVerdictSchema.safeParse({ ...wait, waitUntil: 'demain' }).success).toBe(false);
  });
});
