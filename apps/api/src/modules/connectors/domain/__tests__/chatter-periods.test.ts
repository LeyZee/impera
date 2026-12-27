import type { PlatformChatterPeriod } from '@impera/contracts';
import { CreatorIdSchema, newId } from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import {
  askedPeriods,
  chatterPeriodRows,
  chatterPeriodsDue,
  chatterWork,
  type ChatterPeriodsRead,
  type ChatterPeriodsState,
} from '../chatter-periods';

/* Every count is invented (ADR 0010), the minimum too. */
const nora = newId(CreatorIdSchema);
const maya = newId(CreatorIdSchema);
const links = new Map([
  ['model_nora', { platformAccountId: 'account_nora', creatorId: nora }],
  ['model_maya', { platformAccountId: 'account_maya', creatorId: maya }],
]);
const TO = '2027-03-30';
const counts = (fansContacted: number, fansBuyers: number, ppvSent: number, ppvPurchased: number) => ({
  platformChatterId: 'theo',
  fansContacted,
  fansBuyers,
  ppvSent,
  ppvPurchased,
  messagesSent: 100,
  scriptMessagesSent: 10,
});
/** A fan both creators share counts once in the total: 170, not 180. */
const answer = (before: boolean, extra: Partial<PlatformChatterPeriod['chatters'][number]> = {}) => ({
  chatters: [
    {
      ...(before ? counts(100, 15, 50, 17) : counts(170, 34, 90, 27)),
      replySeconds: before ? 240 : 190,
      repliesUnder5MinPct: 64,
      repliesMeasured: 60,
      ...extra,
    },
  ],
  byModel: [
    { platformModelId: 'model_nora', ...(before ? counts(60, 9, 30, 10) : counts(110, 22, 58, 19)) },
    { platformModelId: 'model_maya', ...(before ? counts(40, 6, 20, 7) : counts(70, 12, 32, 8)) },
  ],
});
const state: ChatterPeriodsState = {
  to: TO,
  readAt: new Date('2027-03-31T05:07:00Z'),
  complete: true,
  failedAt: null,
};
const TODAY = '2027-03-31';
const readOf = (
  extra: Partial<PlatformChatterPeriod['chatters'][number]> = {},
  to = TO,
): ChatterPeriodsRead => {
  const read = askedPeriods(to).map((asked) => ({ asked, answer: answer(asked.before, extra) }));
  const rows = chatterPeriodRows('reveal', to, read, links);
  return {
    totals: rows.totals,
    accounts: rows.accounts.map((row) => ({ ...row, creatorId: CreatorIdSchema.parse(row.creatorId) })),
    partial: false,
  };
};
const month = (work: ReturnType<typeof chatterWork>) => {
  if (work.state !== 'read') throw new Error('not read');
  const period = work.periods.find((one) => one.days === 30);
  if (period === undefined) throw new Error('no month');
  return period;
};

describe('the periods asked', () => {
  it('are whole days up to yesterday, each beside the same length before', () => {
    expect(askedPeriods('2026-12-23')).toEqual([
      { days: 7, before: false, from: '2026-12-17', to: '2026-12-23' },
      { days: 7, before: true, from: '2026-12-10', to: '2026-12-16' },
      { days: 30, before: false, from: '2026-11-24', to: '2026-12-23' },
      { days: 30, before: true, from: '2026-10-25', to: '2026-11-23' },
    ]);
  });

  it('are read once a day, again while not all counted, and for a key verified again', () => {
    const verified = new Date('2027-01-01T00:00:00Z');
    const later = new Date('2027-03-31T06:07:00Z');
    const due = (over: Partial<ChatterPeriodsState>, keyVerifiedAt = verified) =>
      chatterPeriodsDue(later, TODAY, { ...state, ...over }, keyVerifiedAt);
    expect(due({})).toBeNull();
    expect(due({ to: '2027-03-29' })).toBe(TO);
    expect(due({ to: null, readAt: null })).toBe(TO);
    expect(due({ complete: false })).toBe(TO);
    expect(due({}, new Date('2027-03-31T05:30:00Z'))).toBe(TO);
  });
});

describe('the rows kept', () => {
  it('say when a model outside the agency is in the total, and keep none of it', () => {
    const [asked] = askedPeriods(TO);
    if (asked === undefined) throw new Error('no period');
    const only = new Map([...links].slice(0, 1));
    const rows = chatterPeriodRows('reveal', TO, [{ asked, answer: answer(false) }], only);
    expect(rows.totals[0]).toMatchObject({ creatorIds: [nora], outsideAgency: true });
    expect(rows.accounts.map((row) => row.creatorId)).toEqual([nora]);
  });

  it('are not complete while the platform has not finished counting', () => {
    const [asked] = askedPeriods(TO);
    if (asked === undefined) throw new Error('no period');
    const read = [{ asked, answer: answer(false, { fansContacted: null }) }];
    expect(chatterPeriodRows('reveal', TO, read, links).complete).toBe(false);
  });
});

describe('the card', () => {
  const owner = { self: false, minCount: 20 };

  it('compares him with himself, in the points the two figures show', () => {
    expect(month(chatterWork(state, TODAY, readOf(), owner))).toMatchObject({
      from: '2027-03-01',
      to: TO,
      buyers: { part: 34, whole: 170 },
      buyersChange: { kind: 'change', by: 5, before: 15 },
      ppvChange: { kind: 'change', by: -4, before: 34 },
      reply: {
        kind: 'measured',
        seconds: 190,
        since: null,
        change: { kind: 'change', by: -50, before: 240 },
      },
      messages: { sent: 100, fromScripts: 10 },
      creators: [{ buyers: { part: 22, whole: 110 } }, { buyers: { part: 12, whole: 70 } }],
    });
  });

  it('compares nothing under the owner’s minimum, nor before he set one', () => {
    const few = month(chatterWork(state, TODAY, readOf(), { ...owner, minCount: 80 }));
    expect([few.buyersChange.kind, few.ppvChange.kind]).toEqual(['change', 'few']);
    const unset = month(chatterWork(state, TODAY, readOf(), { ...owner, minCount: null }));
    expect([unset.buyersChange.kind, unset.ppvChange.kind]).toEqual(['none', 'none']);
  });

  it('gives a manager of one creator her sum alone, without the reply time', () => {
    const read = readOf();
    const hers = {
      totals: [],
      accounts: read.accounts.filter((row) => row.creatorId === nora),
      partial: true,
    };
    const shown = month(chatterWork(state, TODAY, hers, owner));
    expect(shown.buyers).toEqual({ part: 22, whole: 110 });
    expect(shown.reply).toEqual({ kind: 'hidden' });
    expect(shown.creators).toHaveLength(1);
  });

  it('never gives him his number of messages', () => {
    expect(month(chatterWork(state, TODAY, readOf(), { ...owner, self: true })).messages).toBeNull();
  });

  it('dates the reply time of a period older than its measure, and does not compare it', () => {
    const early = '2026-12-23';
    const shown = month(chatterWork({ ...state, to: early }, '2026-12-24', readOf({}, early), owner));
    expect(shown.reply).toMatchObject({ since: '2026-12-01', change: { kind: 'none' } });
  });

  it('is empty, not unknown, for one who wrote to nobody', () => {
    const none = month(chatterWork(state, TODAY, { totals: [], accounts: [], partial: false }, owner));
    expect(none).toMatchObject({ buyers: { part: 0, whole: 0 }, reply: { kind: 'none' } });
  });

  it('keeps the last figures and says so when the platform no longer answers', () => {
    const failing = (over: Partial<ChatterPeriodsState>, today = TODAY) => {
      const work = chatterWork({ ...state, ...over }, today, readOf(), owner);
      return work.state === 'read' && work.failing;
    };
    expect(failing({})).toBe(false);
    expect(failing({ failedAt: new Date('2027-03-31T06:07:00Z') })).toBe(true);
    // A key taken away: nothing fails, nothing is read either.
    expect(failing({}, '2027-04-03')).toBe(true);
    const never = { to: null, readAt: null, complete: false, failedAt: null };
    expect(chatterWork(never, TODAY, readOf(), owner)).toEqual({ state: 'waiting', failing: false });
  });
});
