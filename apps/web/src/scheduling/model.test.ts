import {
  MyShiftSchema,
  MyShiftsSchema,
  PlanningSchema,
  ShiftSchema,
  ShiftSwapRequestSchema,
  ShiftTemplateSchema,
  SlotSeatSchema,
  type MyShift,
  type SchedulingSettings,
  type Shift,
  type ShiftSwapRequest,
} from '@impera/contracts';
import { describe, expect, it } from 'vitest';
import type { z } from 'zod';

import {
  accessOpen,
  myAwayOf,
  accountLine,
  conflictLines,
  conflictTitle,
  dayStateOf,
  gridOf,
  inTheWayLine,
  leaveAhead,
  leaveDaysLine,
  leaveLength,
  leftOf,
  phaseOf,
  progressOf,
  slotRowOf,
  swapRefusalText,
  swapViewOf,
  templateLine,
  type SlotChip,
} from './model';
import { weekOf } from './time';

import { settingsOf } from '@/test/settings';

const PARIS = 'Europe/Paris';
const id = (n: number): string => `0199f2a0-0000-7000-8000-${String(n).padStart(12, '0')}`;
const NORA = id(1);
const LEA = id(2);
const NORA_REVEAL = id(11);
const LEA_REVEAL = id(12);
const THEO = id(21);
const BASILE = id(22);

const shift = (n: number, patch: Partial<z.input<typeof ShiftSchema>>): Shift =>
  ShiftSchema.parse({
    id: id(100 + n),
    creatorId: NORA,
    platformAccountId: NORA_REVEAL,
    memberId: THEO,
    startsAt: '2026-10-27T05:00:00Z',
    endsAt: '2026-10-27T11:00:00Z',
    templateId: null,
    stoppedAt: null,
    checkedInAt: null,
    ...patch,
  });

const planning = (shifts: Shift[], conflicts: unknown[] = [], away: unknown[] = []) =>
  PlanningSchema.parse({
    settings: settingsOf(),
    accounts: [
      {
        id: NORA_REVEAL,
        creatorId: NORA,
        creatorName: 'Nora Vidal',
        platform: 'reveal',
        handle: 'nora',
        archived: false,
      },
      {
        id: LEA_REVEAL,
        creatorId: LEA,
        creatorName: 'Léa',
        platform: 'reveal',
        handle: 'lea',
        archived: false,
      },
    ],
    members: [
      { id: THEO, displayName: 'Théo', color: '#c2410c' },
      { id: BASILE, displayName: 'Basile', color: null },
    ],
    shifts,
    conflicts,
    away,
  });

describe('the week grid', () => {
  const week = weekOf('2026-10-26');

  it('puts each account on a row, by creator, and each shift on the day it starts in the zone shown', () => {
    const night = shift(1, { startsAt: '2026-10-27T22:00:00Z', endsAt: '2026-10-28T04:00:00Z' });
    const rows = gridOf(planning([night]), week, PARIS);
    expect(rows.map((row) => row.account.creatorName)).toEqual(['Léa', 'Nora Vidal']);
    const nora = rows[1];
    // 22:00 UTC is 23 h in Paris: the night starts on Tuesday 27 and ends on Wednesday.
    expect(nora?.days.get('2026-10-28')).toEqual([]);
    expect(nora?.days.get('2026-10-27')?.[0]).toMatchObject({ continued: false, overnight: true });
    expect(nora?.days.get('2026-10-27')?.[0]?.member?.displayName).toBe('Théo');
  });

  it('keeps 18 h – 0 h on one day, and shows Sunday night on Monday morning as continued', () => {
    const evening = shift(1, { startsAt: '2026-10-27T17:00:00Z', endsAt: '2026-10-27T23:00:00Z' });
    const sunday = shift(2, { startsAt: '2026-10-25T22:00:00Z', endsAt: '2026-10-26T04:00:00Z' });
    const nora = gridOf(planning([evening, sunday]), week, PARIS)[1];
    expect(nora?.days.get('2026-10-27')?.[0]?.overnight).toBe(false);
    expect(nora?.days.get('2026-10-26')?.[0]).toMatchObject({ continued: true, overnight: false });
  });
});

const ID_OF_VERSION = '0199f2a0-0000-7000-8000-0000000000ab';

describe('the créneaux of a row (EQ-01)', () => {
  const week = weekOf('2026-10-26');
  const SIX_HOURS: Pick<SchedulingSettings, 'timeZone' | 'versions'> = settingsOf();
  const BEFORE = new Date('2026-10-20T00:00:00Z');
  const cellsOf = (
    shifts: Shift[],
    now: Date,
    settings = SIX_HOURS,
    days: readonly string[] = week,
  ): ReturnType<typeof slotRowOf> => {
    const row = gridOf(planning(shifts), days, PARIS)[1];
    if (row === undefined) throw new Error('no row');
    return slotRowOf(row, shifts, days, settings, now);
  };
  const iso = (date: Date | undefined): string | undefined => date?.toISOString();

  it('puts a shift that starts before the day’s first créneau in the night before', () => {
    // Créneaux from 5 h; Tuesday 2 h – 4 h in Paris belongs to Monday's 23 h – 5 h.
    const early = shift(1, { startsAt: '2026-10-27T01:00:00Z', endsAt: '2026-10-27T03:00:00Z' });
    const cells = cellsOf([early], BEFORE, settingsOf({ start: 300 }));
    expect(cells?.get('2026-10-26')?.[3]?.chips.map((chip) => chip.shift.id)).toEqual([early.id]);
    expect(cells?.get('2026-10-27')?.[3]?.chips).toEqual([]);
    // Tuesday's own night stays to fill.
    expect(iso(cells?.get('2026-10-27')?.[3]?.open?.from)).toBe('2026-10-27T22:00:00.000Z');
  });

  it('says the créneau under way with nobody, from now at the minute', () => {
    const cells = cellsOf([], new Date('2026-10-27T07:30:20Z'));
    const tuesday = cells?.get('2026-10-27');
    expect(tuesday?.[0]?.open).toBe(null);
    expect(iso(tuesday?.[1]?.open?.from)).toBe('2026-10-27T07:31:00.000Z');
    expect(iso(tuesday?.[1]?.open?.to)).toBe('2026-10-27T11:00:00.000Z');
    // Said « maintenant », not « 8 h 31 » (recette #564); the créneaux ahead keep their hours.
    expect(tuesday?.[1]?.open?.now).toBe(true);
    expect(tuesday?.[2]?.open?.now).toBe(false);
  });

  it('keeps the hours of a créneau that begins at the very minute', () => {
    const tuesday = cellsOf([], new Date('2026-10-27T11:00:00Z'))?.get('2026-10-27');
    expect(iso(tuesday?.[2]?.open?.from)).toBe('2026-10-27T11:00:00.000Z');
    expect(tuesday?.[2]?.open?.now).toBe(false);
  });

  it('says the rest of a créneau a shift left, and nothing for two shifts end to end', () => {
    const stopped = shift(1, {
      startsAt: '2026-10-26T23:00:00Z',
      endsAt: '2026-10-27T02:00:00Z',
      stoppedAt: '2026-10-27T02:00:00Z',
    });
    const morning = shift(2, { startsAt: '2026-10-27T05:00:00Z', endsAt: '2026-10-27T08:00:00Z' });
    const noon = shift(3, { startsAt: '2026-10-27T08:00:00Z', endsAt: '2026-10-27T11:00:00Z' });
    const tuesday = cellsOf([stopped, morning, noon], new Date('2026-10-27T00:00:00Z'))?.get('2026-10-27');
    expect(iso(tuesday?.[0]?.open?.from)).toBe('2026-10-27T02:00:00.000Z');
    expect(iso(tuesday?.[0]?.open?.to)).toBe('2026-10-27T05:00:00.000Z');
    // It begins when the shift stopped, not now: its hours.
    expect(tuesday?.[0]?.open?.now).toBe(false);
    expect(tuesday?.[1]?.open).toBe(null);
    expect(tuesday?.[1]?.chips).toHaveLength(2);
  });

  it('draws a shift on every créneau it touches, its hours kept, the later ones carried (ADR 0049 § 1)', () => {
    // 10 h – 14 h in Paris across the créneaux of 6 h and 12 h: on both, read once, from the first.
    const across = shift(1, { startsAt: '2026-10-27T09:00:00Z', endsAt: '2026-10-27T13:00:00Z' });
    const tuesday = cellsOf([across], BEFORE)?.get('2026-10-27');
    expect(tuesday?.[1]?.chips.map((chip) => [chip.shift.id, chip.carried])).toEqual([[across.id, false]]);
    expect(tuesday?.[2]?.chips.map((chip) => [chip.shift.id, chip.earlier, chip.carried])).toEqual([
      [across.id, true, true],
    ]);
    expect(tuesday?.[0]?.chips).toEqual([]);
    expect(tuesday?.[3]?.chips).toEqual([]);
  });

  it('names a shift begun before the week on its first créneau, not as a copy', () => {
    // Sunday 25 at 22 h – Monday 26 at 4 h in Paris, seen on the week of Monday 26: on its first créneau, read there.
    const sunday = shift(1, { startsAt: '2026-10-25T21:00:00Z', endsAt: '2026-10-26T03:00:00Z' });
    const monday = cellsOf([sunday], BEFORE)?.get('2026-10-26');
    expect(monday?.[0]?.chips.map((chip) => [chip.shift.id, chip.carried])).toEqual([[sunday.id, false]]);
  });

  it('reads a night shift again on the next day, where a phone shows that day alone', () => {
    // Tuesday 27 at 23 h – Wednesday 28 at 5 h in Paris: on Tuesday's last créneau, and on Wednesday's first, not as a
    // copy, since no earlier créneau of Wednesday draws it.
    const night = shift(1, { startsAt: '2026-10-27T22:00:00Z', endsAt: '2026-10-28T04:00:00Z' });
    const week = cellsOf([night], BEFORE);
    const pair = (chip: SlotChip): [string, boolean, boolean] => [chip.shift.id, chip.earlier, chip.carried];
    expect(week?.get('2026-10-27')?.[3]?.chips.map(pair)).toEqual([[night.id, false, false]]);
    expect(week?.get('2026-10-28')?.[0]?.chips.map(pair)).toEqual([[night.id, true, false]]);
  });

  it('counts the places of a créneau that wants two chatters, as the server does (ADR 0049 § 2)', () => {
    // Nora wants two chatters on 12 h – 18 h (rank 2), 11:00 – 17:00 UTC in Paris in October.
    const [version] = SIX_HOURS.versions;
    if (version === undefined) throw new Error('no version');
    const settings = {
      ...SIX_HOURS,
      versions: [
        {
          ...version,
          seats: [SlotSeatSchema.parse({ slotRank: 2, platformAccountId: NORA_REVEAL, seats: 2 })],
        },
      ],
    };
    const whole = (n: number, day: string, member = THEO) =>
      shift(n, { memberId: member, startsAt: `${day}T11:00:00Z`, endsAt: `${day}T17:00:00Z` });
    const shifts = [
      whole(1, '2026-10-26'),
      whole(2, '2026-10-27'),
      shift(3, { memberId: BASILE, startsAt: '2026-10-27T14:00:00Z', endsAt: '2026-10-27T17:00:00Z' }),
      whole(4, '2026-10-29'),
      whole(5, '2026-10-29', BASILE),
    ];
    const cells = cellsOf(shifts, BEFORE, settings);
    const noon = (day: string) => {
      const cell = cells?.get(day)?.[2];
      return [cell?.seats, cell?.places, iso(cell?.open?.from), iso(cell?.open?.to)];
    };
    // One chatter on all of it: one place, open all along; one and a half: the first stretch short of two.
    expect(noon('2026-10-26')).toEqual([2, 1, '2026-10-26T11:00:00.000Z', '2026-10-26T17:00:00.000Z']);
    expect(noon('2026-10-27')).toEqual([2, 1, '2026-10-27T11:00:00.000Z', '2026-10-27T14:00:00.000Z']);
    // Nobody: two places; two at once all along: held.
    expect(noon('2026-10-28')).toEqual([2, 2, '2026-10-28T11:00:00.000Z', '2026-10-28T17:00:00.000Z']);
    expect(noon('2026-10-29')).toEqual([2, 0, undefined, undefined]);
    // The other créneaux keep a single place.
    expect(cells?.get('2026-10-28')?.[1]).toMatchObject({ seats: 1, places: 1 });
  });

  it('cuts each day by the créneaux in force, a new version taking effect mid-week (ADR 0049 § 1)', () => {
    // Three créneaux of 8 h from Thursday 29 at midnight in Paris: Wednesday keeps four, Thursday has three.
    const eight = settingsOf({ length: 480 }).versions[0];
    if (eight === undefined) throw new Error('no version');
    const settings = {
      ...SIX_HOURS,
      versions: [
        ...SIX_HOURS.versions,
        { ...eight, id: ID_OF_VERSION, effectiveAt: '2026-10-28T23:00:00.000Z' },
      ],
    };
    const late = shift(1, { startsAt: '2026-10-29T15:00:00Z', endsAt: '2026-10-29T17:00:00Z' });
    const cells = cellsOf([late], BEFORE, settings);
    expect(cells?.get('2026-10-28')).toHaveLength(4);
    expect(cells?.get('2026-10-29')?.map((cell) => cell.from.toISOString())).toEqual([
      '2026-10-28T23:00:00.000Z',
      '2026-10-29T07:00:00.000Z',
      '2026-10-29T15:00:00.000Z',
    ]);
    expect(cells?.get('2026-10-29')?.[2]?.chips.map((chip) => chip.shift.id)).toEqual([late.id]);
  });

  it('cuts the créneaux at the agency’s hours over a change of time', () => {
    // 29 March 2026: 0 h – 6 h lasts five hours, and a shift from 6 h does not cover it.
    const spring = weekOf('2026-03-23');
    const six = shift(1, { startsAt: '2026-03-29T04:00:00Z', endsAt: '2026-03-29T10:00:00Z' });
    const night = cellsOf([six], new Date('2026-03-01T00:00:00Z'), SIX_HOURS, spring)?.get('2026-03-29')?.[0];
    expect(iso(night?.to)).toBe('2026-03-29T04:00:00.000Z');
    expect(night?.covered).toBe(false);
    // 25 October 2026: 0 h – 6 h lasts seven hours, and its last hour is looked at.
    const autumn = weekOf('2026-10-19');
    const five = shift(2, { startsAt: '2026-10-24T22:00:00Z', endsAt: '2026-10-25T04:00:00Z' });
    const long = cellsOf([five], new Date('2026-10-01T00:00:00Z'), SIX_HOURS, autumn)?.get('2026-10-25')?.[0];
    expect(iso(long?.open?.from)).toBe('2026-10-25T04:00:00.000Z');
    expect(iso(long?.open?.to)).toBe('2026-10-25T05:00:00.000Z');
  });
});

describe('a shift in time', () => {
  const one = shift(1, {});
  it('says what is left of a shift under way, never less than a minute', () => {
    // The shift ends at 11 h UTC.
    expect(leftOf(one, new Date('2026-10-27T07:20:00Z'))).toBe('reste 3\u00a0h\u00a040');
    expect(leftOf(one, new Date('2026-10-27T10:20:00Z'))).toBe('reste 40\u00a0min');
    expect(leftOf(one, new Date('2026-10-27T10:59:50Z'))).toBe('reste 1\u00a0min');
  });
  it('is to come, under way or over, and says how far it has gone', () => {
    expect(phaseOf(one, new Date('2026-10-27T04:59:00Z'))).toBe('later');
    expect(phaseOf(one, new Date('2026-10-27T05:00:00Z'))).toBe('live');
    expect(phaseOf(one, new Date('2026-10-27T11:00:00Z'))).toBe('past');
    expect(progressOf(one, new Date('2026-10-27T08:00:00Z'))).toBe(0.5);
  });

  it('names an account and a template the way the screens say them', () => {
    expect(accountLine({ platform: 'reveal', handle: 'nora' })).toBe('@nora sur Reveal');
    expect(templateLine({ weekday: 2, startMinute: 1380, endMinute: 300 })).toBe('Chaque mardi, 23 h – 5 h');
  });
});

describe('conflicts', () => {
  const template = ShiftTemplateSchema.parse({
    id: id(31),
    creatorId: NORA,
    platformAccountId: NORA_REVEAL,
    memberId: THEO,
    weekday: 3,
    startMinute: 1380,
    endMinute: 300,
    validFrom: '2026-10-26',
    validUntil: null,
  });

  it('says when, where and who is in the way', () => {
    const week = planning(
      [],
      [
        {
          templateId: id(31),
          startsAt: '2026-10-27T22:00:00Z',
          endsAt: '2026-10-28T04:00:00Z',
          reason: 'member_busy',
          shiftId: id(101),
        },
      ],
    );
    const lines = conflictLines(week.conflicts, [template], week, PARIS);
    expect(lines).toEqual([
      {
        key: `${id(31)}-2026-10-27T22:00:00Z`,
        when: 'mar. 27 · 23 h – 5 h · Nora Vidal',
        what: 'Théo est déjà sur un autre shift',
        toFill: true,
        shiftId: id(101),
        fill: null,
      },
    ]);
  });

  it('counts only an account left with nobody as « à pourvoir », a double apart', () => {
    expect(conflictTitle([{ toFill: true }])).toBe('1 shift à pourvoir');
    expect(conflictTitle([{ toFill: true }, { toFill: false }])).toBe('1 shift à pourvoir · 1 en double');
    expect(conflictTitle([{ toFill: false }, { toFill: false }])).toBe('2 shifts en double');
    const week = planning(
      [],
      [
        {
          templateId: id(31),
          startsAt: '2026-10-27T22:00:00Z',
          endsAt: '2026-10-28T04:00:00Z',
          reason: 'account_taken',
          shiftId: id(101),
        },
      ],
    );
    expect(conflictLines(week.conflicts, [template], week, PARIS)[0]?.toFill).toBe(false);
  });

  it('says a member on leave, with no shift to open (ADR 0031)', () => {
    const week = planning(
      [],
      [
        {
          templateId: id(31),
          startsAt: '2026-10-27T22:00:00Z',
          endsAt: '2026-10-28T04:00:00Z',
          reason: 'member_on_leave',
          leaveRequestId: id(41),
        },
      ],
    );
    const [line] = conflictLines(week.conflicts, [template], week, PARIS);
    expect(line?.what).toBe('Théo est en congé');
    expect(line?.shiftId).toBe(null);
    const fill = {
      accountId: NORA_REVEAL,
      day: '2026-10-27',
      startMinute: 1380,
      endMinute: 300,
      awayMemberId: THEO,
      awayName: 'Théo',
    };
    expect(line?.fill).toEqual(fill);
    // Read from Antananarivo, the line says its hours; the shift to fill keeps the agency's.
    const [far] = conflictLines(week.conflicts, [template], week, 'Indian/Antananarivo');
    expect(far?.when.replaceAll('\u00a0', ' ')).toBe('mer. 28 · 1 h – 7 h · Nora Vidal');
    expect(far?.fill).toEqual(fill);
  });
});

describe('the member’s day', () => {
  const mine = (patch: Partial<z.input<typeof MyShiftSchema>>): MyShift =>
    MyShiftSchema.parse({
      ...shift(1, {}),
      creatorName: 'Nora Vidal',
      platform: 'reveal',
      handle: 'nora',
      accessStartsAt: '2026-10-27T04:45:00Z',
      accessEndsAt: '2026-10-27T11:15:00Z',
      ...patch,
    });
  const shifts = (patch: Partial<{ current: MyShift; next: MyShift; ended: MyShift }>) =>
    MyShiftsSchema.parse({ current: null, next: null, ended: null, ...patch });

  it('is on shift first, then the end margin, then the start margin, then later, then nothing', () => {
    const now = new Date('2026-10-27T04:50:00Z');
    expect(dayStateOf(shifts({ current: mine({}), ended: mine({}) }), now).kind).toBe('on');
    expect(dayStateOf(shifts({ ended: mine({}), next: mine({}) }), now).kind).toBe('ended');
    expect(dayStateOf(shifts({ next: mine({}) }), now).kind).toBe('soon');
    expect(dayStateOf(shifts({ next: mine({}) }), new Date('2026-10-27T04:00:00Z')).kind).toBe('later');
    expect(dayStateOf(shifts({}), now).kind).toBe('none');
  });

  it('keeps the creators open in the margins only, as the server does', () => {
    expect(accessOpen(shifts({ ended: mine({}) }), new Date('2026-10-27T11:05:00Z'))).toBe(true);
    expect(accessOpen(shifts({ next: mine({}) }), new Date('2026-10-27T04:00:00Z'))).toBe(false);
    expect(accessOpen(shifts({}), new Date('2026-10-27T04:00:00Z'))).toBe(false);
  });
});

/** As read: no-break spaces (« 23 h ») as plain ones. */
const plain = (line: string): string => line.replaceAll('\u00a0', ' ');

describe('a member away (CHAT-09)', () => {
  it('reads his status when he is away, nothing at work or outside the team', () => {
    expect(myAwayOf({ team: { role: 'chatter', status: 'suspended' } })).toBe('suspended');
    expect(myAwayOf({ team: { role: 'manager', status: 'on_leave' } })).toBe('on_leave');
    expect(myAwayOf({ team: { role: 'chatter', status: 'active' } })).toBeNull();
    expect(myAwayOf({ team: null })).toBeNull();
  });
});

describe('leaves', () => {
  it('says the shifts in the way of an approval, with their days once read', () => {
    expect(plain(inTheWayLine('Théo', 1, []))).toBe(
      'Un shift de Théo tombe encore pendant ce congé : donne-le à quelqu’un d’autre ou annule-le d’abord.',
    );
    expect(plain(inTheWayLine('Théo', 1, ['2026-11-04']))).toBe(
      'Un shift de Théo tombe encore pendant ce congé, le mer. 4 nov. : donne-le à quelqu’un d’autre ou annule-le d’abord.',
    );
    expect(plain(inTheWayLine('Théo', 3, ['2026-11-12', '2026-11-04', '2026-11-04']))).toBe(
      '3 shifts de Théo tombent encore pendant ce congé, entre le mer. 4 nov. et le jeu. 12 nov. : donne-les à quelqu’un d’autre ou annule-les d’abord.',
    );
  });

  it('says its days and how many, the last one included', () => {
    const one = { firstDay: '2026-11-04', lastDay: '2026-11-04' };
    const three = { firstDay: '2026-11-03', lastDay: '2026-11-05' };
    expect(plain(leaveDaysLine(one))).toBe('Le mer. 4 nov.');
    expect(leaveLength(one)).toBe('1 jour');
    expect(plain(leaveDaysLine(three))).toBe('Du mar. 3 nov. au jeu. 5 nov.');
    // Another year than the reader's says it (recette 04/12, L03-04).
    expect(plain(leaveDaysLine(three, '2026'))).toBe('Du mar. 3 nov. au jeu. 5 nov.');
    expect(plain(leaveDaysLine({ firstDay: '2027-12-01', lastDay: '2027-12-03' }, '2026'))).toBe(
      'Du mer. 1er déc. au ven. 3 déc. 2027',
    );
    expect(plain(leaveDaysLine({ firstDay: '2026-12-28', lastDay: '2027-01-03' }, '2026'))).toBe(
      'Du lun. 28 déc. 2026 au dim. 3 janv. 2027',
    );
    expect(leaveLength(three)).toBe('3 jours');
    // Over the change of hour (25/10), days stay whole.
    expect(leaveLength({ firstDay: '2026-10-24', lastDay: '2026-10-26' })).toBe('3 jours');
  });

  it('is ahead until its end', () => {
    const leave = { endsAt: '2026-11-05T21:00:00Z' };
    expect(leaveAhead(leave, new Date('2026-11-05T20:59:00Z'))).toBe(true);
    expect(leaveAhead(leave, new Date('2026-11-05T21:00:00Z'))).toBe(false);
  });
});

describe('swaps', () => {
  const names = {
    member: (memberId: string) => (memberId === THEO ? 'Théo' : memberId === BASILE ? 'Basile' : 'Quelqu’un'),
    creator: (creatorId: string) => (creatorId === NORA ? 'Nora Vidal' : undefined),
  };
  const swap = (patch: Partial<z.input<typeof ShiftSwapRequestSchema>> = {}): ShiftSwapRequest =>
    ShiftSwapRequestSchema.parse({
      id: id(61),
      requesterId: THEO,
      shiftId: id(101),
      creatorId: NORA,
      shiftStartsAt: '2026-10-29T22:00:00Z',
      shiftEndsAt: '2026-10-30T04:00:00Z',
      targetMemberId: BASILE,
      targetShiftId: null,
      targetCreatorId: null,
      targetShiftStartsAt: null,
      targetShiftEndsAt: null,
      message: null,
      status: 'proposed',
      resolvedAt: null,
      revertedAt: null,
      withdrawnByAgency: false,
      createdAt: '2026-10-27T10:00:00Z',
      ...patch,
    });
  const exchange = swap({
    targetShiftId: id(102),
    targetCreatorId: LEA,
    targetShiftStartsAt: '2026-10-31T11:00:00Z',
    targetShiftEndsAt: '2026-10-31T17:00:00Z',
  });
  const view = (one: ShiftSwapRequest, side: 'requester' | 'target' | 'agency') => {
    const seen = swapViewOf(one, side, names, PARIS);
    return {
      title: seen.title,
      lines: seen.lines.map(({ label, text }) => `${label} : ${plain(text)}`),
      status: `${seen.status.label} (${seen.status.tone})`,
    };
  };

  it('says a shift given in the words of each one who reads it', () => {
    const line = 'jeu. 29 oct. · 23 h – 5 h · Nora Vidal';
    expect(view(swap(), 'requester')).toEqual({
      title: 'Ton shift pour Basile',
      lines: [`Ton shift : ${line}`],
      status: 'En attente de Basile (away)',
    });
    expect(view(swap(), 'target')).toEqual({
      title: 'Théo te propose son shift',
      lines: [`Tu prendrais : ${line}`],
      status: 'À toi de répondre (away)',
    });
    expect(view(swap(), 'agency')).toEqual({
      title: 'Théo donne son shift à Basile',
      lines: [`Shift de Théo : ${line}`],
      status: 'En attente de Basile (away)',
    });
  });

  it('says both shifts of an exchange, without a creator it cannot name', () => {
    expect(view(exchange, 'requester').title).toBe('Échange avec Basile');
    expect(view(exchange, 'requester').lines).toEqual([
      'Ton shift : jeu. 29 oct. · 23 h – 5 h · Nora Vidal',
      'Celui de Basile : sam. 31 oct. · 12 h – 18 h',
    ]);
    expect(view(exchange, 'target').title).toBe('Théo te propose un échange');
    expect(view(exchange, 'target').lines[1]).toBe('Tu lui donnerais : sam. 31 oct. · 12 h – 18 h');
    expect(view(exchange, 'agency').title).toBe('Échange entre Théo et Basile');
  });

  it('says an answered swap in the past for those in it, and as proposed once it fell through', () => {
    const at = '2026-10-28T10:00:00Z';
    const accepted = { ...exchange, status: 'accepted' as const, resolvedAt: at };
    expect(view(accepted, 'requester').lines).toEqual([
      'Tu as donné : jeu. 29 oct. · 23 h – 5 h · Nora Vidal',
      'Tu as reçu : sam. 31 oct. · 12 h – 18 h',
    ]);
    expect(view(accepted, 'target').lines).toEqual([
      'Tu as pris : jeu. 29 oct. · 23 h – 5 h · Nora Vidal',
      'Tu lui as donné : sam. 31 oct. · 12 h – 18 h',
    ]);
    expect(view(swap({ status: 'accepted', resolvedAt: at }), 'requester').lines).toEqual([
      'Tu as donné : jeu. 29 oct. · 23 h – 5 h · Nora Vidal',
    ]);
    expect(view(accepted, 'agency').lines[0]).toBe('Shift de Théo : jeu. 29 oct. · 23 h – 5 h · Nora Vidal');
    for (const status of ['declined', 'withdrawn', 'lapsed', 'reverted'] as const) {
      const ended = { ...exchange, status, resolvedAt: at, revertedAt: status === 'reverted' ? at : null };
      for (const side of ['requester', 'target'] as const) {
        expect(view(ended, side).lines).toEqual([
          'Proposé : jeu. 29 oct. · 23 h – 5 h · Nora Vidal',
          'En retour : sam. 31 oct. · 12 h – 18 h',
        ]);
      }
    }
  });

  it('says how it ended, a withdrawal by the agency never by whom', () => {
    const ended = (patch: Partial<z.input<typeof ShiftSwapRequestSchema>>) =>
      (['requester', 'target', 'agency'] as const).map((side) => view(swap(patch), side).status);
    const at = '2026-10-28T10:00:00Z';
    expect(ended({ status: 'accepted', resolvedAt: at })).toEqual([
      'Accepté par Basile (ok)',
      'Tu as accepté (ok)',
      'Accepté par Basile (ok)',
    ]);
    expect(ended({ status: 'declined', resolvedAt: at })).toEqual([
      'Refusé par Basile (gone)',
      'Tu as refusé (gone)',
      'Refusé par Basile (gone)',
    ]);
    expect(ended({ status: 'withdrawn', resolvedAt: at })).toEqual([
      'Tu l’as retiré (gone)',
      'Retiré par Théo (gone)',
      'Retiré par Théo (gone)',
    ]);
    expect(ended({ status: 'withdrawn', resolvedAt: at, withdrawnByAgency: true })).toEqual([
      'Retiré par l’agence (gone)',
      'Retiré par l’agence (gone)',
      'Retiré par l’agence (gone)',
    ]);
    expect(ended({ status: 'lapsed', resolvedAt: at })[1]).toBe(
      'Tombé : un des shifts a changé entre-temps (gone)',
    );
    expect(ended({ status: 'reverted', resolvedAt: at, revertedAt: at })[1]).toBe(
      'Annulé par l’agence (gone)',
    );
  });

  it('words a refusal without the colleague’s shift or anyone else’s leave (ADR 0031)', () => {
    expect(swapRefusalText('shift_member_conflict', 'propose', 'Basile', null)).toBe(
      'Basile est déjà sur un autre shift à ces heures.',
    );
    expect(swapRefusalText('shift_member_conflict', 'propose', 'Basile', id(103))).toBe(
      'Le shift rendu tombe sur un autre de tes shifts.',
    );
    // Taking a shift given: only the one who takes it can be in the way.
    expect(swapRefusalText('shift_member_conflict', 'take', 'Théo', null)).toBe(
      'Tu es déjà sur un autre shift à ces heures : tu ne peux pas le prendre.',
    );
    expect(swapRefusalText('member_on_leave_conflict', 'take', 'Théo', null)).toBe(
      'Tu es en congé à ces heures : tu ne peux pas le prendre.',
    );
    // Accepting an exchange: the shift or the leave in the way may be the requester's, so neither is blamed.
    expect(swapRefusalText('shift_member_conflict', 'exchange', 'Théo', id(104))).toBe(
      'L’un de vous deux est déjà sur un autre shift à ces heures : l’échange ne peut pas se faire.',
    );
    expect(swapRefusalText('member_on_leave_conflict', 'exchange', 'Théo', null)).toBe(
      'Un congé tombe sur ces heures : l’échange ne peut pas se faire.',
    );
    expect(swapRefusalText('member_on_leave_conflict', 'propose', 'Basile', null)).toBe(
      'Tu es en congé quand tombe le shift rendu.',
    );
    expect(swapRefusalText('member_left_conflict', 'propose', 'Basile', null)).toBe(
      'Basile ne peut plus recevoir de shift.',
    );
  });
});
