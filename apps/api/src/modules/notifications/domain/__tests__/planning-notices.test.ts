import { describe, expect, it } from 'vitest';

import { planningMessage, planningNotices, type PlanningEntry } from '../planning-notices';

/** Invented members and creator (ADR 0010). */
const AT = new Date('2026-12-24T12:00:00Z');
const seconds = (count: number) => new Date(AT.getTime() + count * 1000);
const placed = (memberId: string, from = '2026-12-26T19:00:00Z', to = '2026-12-26T22:00:00Z') => ({
  memberId,
  startsAt: new Date(from),
  endsAt: new Date(to),
});

const entry = (id: string, over: Partial<PlanningEntry>): PlanningEntry => ({
  id,
  at: AT,
  by: 'owner',
  shiftId: 'shift-1',
  action: 'create',
  before: null,
  now: { ...placed('ana'), cancelled: false },
  creatorName: 'Nora',
  ...over,
});
const settled = seconds(300);
const told = (entries: readonly PlanningEntry[], at = settled) =>
  planningNotices(entries, at).map(({ memberId, changes }) => [memberId, changes.map(({ kind }) => kind)]);

describe('planningNotices (ADR 0045 § 4)', () => {
  it('tells a member of a shift given, once the row of changes is over', () => {
    expect(told([entry('a', {})])).toEqual([['ana', ['given']]]);
    expect(told([entry('a', {})], seconds(30))).toEqual([]);
  });

  it('says a bulk planning once, under a key every later run finds again', () => {
    const bulk = [
      entry('a', {}),
      entry('b', { shiftId: 'shift-2', at: seconds(2) }),
      entry('c', { shiftId: 'shift-3', at: seconds(4) }),
    ];
    const [notice, ...others] = planningNotices(bulk, settled);
    expect(others).toEqual([]);
    expect(notice?.changes).toHaveLength(3);
    expect(planningNotices(bulk.slice(1), settled)[0]?.key).toBe(notice?.key);
  });

  it('tells both members of a shift that changes hands', () => {
    const moved = entry('a', {
      action: 'update',
      before: placed('ana'),
      now: { ...placed('leo'), cancelled: false },
    });
    expect(told([moved])).toEqual([
      ['ana', ['removed']],
      ['leo', ['given']],
    ]);
  });

  it('says where a shift now stands when it moved, nothing when the move was undone', () => {
    const now = { ...placed('ana', '2026-12-27T19:00:00Z', '2026-12-27T22:00:00Z'), cancelled: false };
    expect(told([entry('a', { action: 'update', before: placed('ana'), now })])).toEqual([
      ['ana', ['moved']],
    ]);
    const back = { ...placed('ana'), cancelled: false };
    expect(
      told([
        entry('a', { action: 'update', before: placed('ana'), now: back }),
        entry('b', { action: 'update', before: now, now: back, at: seconds(3) }),
      ]),
    ).toEqual([]);
  });

  it('says nothing of a shift created then taken away in the same row, and says one taken away later', () => {
    const gone = { ...placed('ana'), cancelled: true };
    const made = entry('a', { now: gone });
    const cancel = (at: Date) => entry('b', { action: 'cancel', before: placed('ana'), now: gone, at });
    expect(told([made, cancel(seconds(10))])).toEqual([]);
    expect(told([made, cancel(seconds(120))])).toEqual([['ana', ['removed']]]);
  });

  it('says nothing of a shift already over', () => {
    const past = { ...placed('ana', '2026-12-24T08:00:00Z', '2026-12-24T11:00:00Z'), cancelled: false };
    expect(told([entry('a', { now: past })])).toEqual([]);
  });

  it('names the author of a row made by one person alone', () => {
    expect(planningNotices([entry('a', { by: 'ana' })], settled)[0]?.by).toBe('ana');
    const two = [entry('a', { by: 'ana' }), entry('b', { shiftId: 'shift-2', at: seconds(1) })];
    expect(planningNotices(two, settled)[0]?.by).toBeNull();
  });
});

describe('planningMessage', () => {
  const change = (kind: 'given' | 'moved' | 'removed') => ({ kind, creatorName: 'Nora', ...placed('ana') });

  it('says which shift in the zone of whoever reads it', () => {
    expect(planningMessage([change('given')], 'Europe/Paris', '/planning')).toEqual({
      title: 'Nouveau shift · Nora',
      body: 'samedi 26 décembre, 20 h – 23 h.',
      url: '/planning',
    });
  });

  it('counts several changes', () => {
    expect(
      planningMessage([change('given'), change('given'), change('removed')], 'Europe/Paris', '/planning')
        .body,
    ).toBe('Shifts : 2 ajoutés, 1 retiré.');
  });
});
