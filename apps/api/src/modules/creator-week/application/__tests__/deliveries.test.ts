import { describe, expect, it } from 'vitest';

import type { HerWeekFrame } from '../../../creator-tasks';
import { deliveryRecord, deliveryRecords, type DeliveriesDeps } from '../deliveries';

/* An invented creator (ADR 0010): her week starts Monday 2 November 2026 in Paris, due Sunday the 8th at 23 h. */
const CREATOR = '0192f3a0-0000-7000-8000-0000000000c1';
const OWNER = 'u-owner';
const DUE = new Date('2026-11-08T22:00:00.000Z');
const MONDAY_AFTER = new Date('2026-11-09T07:00:00.000Z');
const id = (n: number): string => `0192f3a0-0000-7000-8000-${String(n).padStart(12, '0')}`;

const FRAMES: HerWeekFrame[] = [
  {
    suggestionId: id(1),
    role: 'shoot_day',
    state: 'accepted',
    taskId: id(11),
    day: '2026-11-03',
    lines: [
      { id: id(21), need: 'feed_shoot', label: 'Séance', sheet: null, count: 1, requestId: null, done: true },
      { id: id(22), need: 'script', label: 'Script', sheet: null, count: 1, requestId: id(31), done: false },
    ],
  },
  { suggestionId: id(3), role: 'delivery', state: 'accepted', taskId: id(13), day: '2026-11-08', lines: [] },
];

/** Her drops: what arrived by her deadline, and what arrived after it. */
function deps(
  byDue: Record<string, number>,
  after: Record<string, number>,
  answered: { byDue: boolean; after: boolean },
  frames: HerWeekFrame[] = FRAMES,
): DeliveriesDeps & { windows: { from: Date; to: Date }[] } {
  const windows: { from: Date; to: Date }[] = [];
  return {
    windows,
    agenda: {
      teamWeek: (_creatorId, _userId, week) =>
        Promise.resolve({ creatorId: CREATOR, timeZone: 'Europe/Paris', today: week, frames }),
    },
    facts: {
      teamArrivals: (_creatorId, _userId, window) => {
        windows.push(window);
        const late = window.to > DUE;
        const byCategory = Object.fromEntries(
          Object.entries(byDue).map(([category, count]) => [
            category,
            count + (late ? (after[category] ?? 0) : 0),
          ]),
        );
        const isAnswered = late ? answered.byDue || answered.after : answered.byDue;
        return Promise.resolve({ byCategory, answered: new Set(isAnswered ? [id(31)] : []) });
      },
    },
  };
}

describe('her delivery for the weekly review (ADR 0194 § 2, item 8)', () => {
  it('is on time when the session, its Mass DM and the script arrived by Sunday 23 h', async () => {
    const record = await deliveryRecord(
      deps({ feed_shoot: 1, mass_dm: 1 }, {}, { byDue: true, after: false }),
      CREATOR,
      OWNER,
      '2026-11-02',
      MONDAY_AFTER,
    );
    expect(record).toEqual({ week: '2026-11-02', outcome: 'on_time', missing: {} });
  });

  it('is late when the script came on Monday, and reads her deadline, then the end of the week after', async () => {
    const d = deps({ feed_shoot: 1, mass_dm: 1 }, {}, { byDue: false, after: true });
    const record = await deliveryRecord(d, CREATOR, OWNER, '2026-11-02', MONDAY_AFTER);
    expect(record.outcome).toBe('late');
    expect(d.windows.map((window) => window.to.toISOString()).sort()).toEqual([
      DUE.toISOString(),
      MONDAY_AFTER.toISOString(),
    ]);
  });

  it('is missing with what is short when the Mass DM never came', async () => {
    const record = await deliveryRecord(
      deps({ feed_shoot: 1 }, {}, { byDue: true, after: false }),
      CREATOR,
      OWNER,
      '2026-11-02',
      MONDAY_AFTER,
    );
    expect(record).toEqual({ week: '2026-11-02', outcome: 'missing', missing: { mass_dm: 1 } });
  });

  it('says nothing of a week that asked her nothing', async () => {
    const record = await deliveryRecord(
      deps({}, {}, { byDue: false, after: false }, []),
      CREATOR,
      OWNER,
      '2026-11-02',
      MONDAY_AFTER,
    );
    expect(record).toEqual({ week: '2026-11-02', outcome: null, missing: {} });
  });

  it('reads her last four weeks, oldest first', async () => {
    const records = await deliveryRecords(
      deps({ feed_shoot: 1, mass_dm: 1 }, {}, { byDue: true, after: false }),
      CREATOR,
      OWNER,
      '2026-11-02',
      4,
      MONDAY_AFTER,
    );
    expect(records.map((record) => record.week)).toEqual([
      '2026-10-12',
      '2026-10-19',
      '2026-10-26',
      '2026-11-02',
    ]);
  });
});
