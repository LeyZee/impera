import { CalendarAgentSchema, CalendarSchema, type Calendar, type CalendarAgent } from '@impera/contracts';
import { describe, expect, it } from 'vitest';
import type { z } from 'zod';

import {
  myPlanningSearch,
  agentRowLabel,
  agentSlotLabel,
  calendarRows,
  cellAgentWords,
  cellWho,
  cellWhoParts,
  dayWords,
  monthMarks,
  monthMarksKey,
  monthBounds,
  monthWindow,
  shownOn,
  slotLinesOf,
} from './calendar';
import { zonedInstant } from './time';

import { settingsOf } from '@/test/settings';

const PARIS = 'Europe/Paris';
const id = (n: number): string => `0199f2a0-0000-7000-8000-${String(n).padStart(12, '0')}`;
const INES = id(1);
const KOFI = id(21);
const ADA = id(22);
const DAY = '2026-11-04';
const at = (minute: number, day = DAY): string => zonedInstant(day, minute, PARIS).toISOString();
const NBSP = ' ';
const words = (text: string): string => text.replaceAll(NBSP, ' ');

/** Four créneaux of 6 h from midnight, one creator, the agent as given. */
const calendarOf = (patch: Partial<z.input<typeof CalendarSchema>> = {}): Calendar =>
  CalendarSchema.parse({
    view: 'team',
    settings: settingsOf(),
    creators: [{ id: INES, name: 'Inès', archived: false }],
    members: [
      { id: KOFI, displayName: 'Kofi', color: '#7aa2ff' },
      { id: ADA, displayName: 'Ada', color: '#5fd0b5' },
    ],
    shifts: [],
    agent: [],
    agency: null,
    ...patch,
  });

const agentOf = (
  mode: 'auto' | 'copilot' | 'stop',
  answers: [number, number][],
  reply: z.input<typeof CalendarAgentSchema>['reply'] = { mode: 'always' },
): CalendarAgent =>
  CalendarAgentSchema.parse({
    creatorId: INES,
    timeZone: PARIS,
    mode,
    reply,
    answers: answers.map(([from, to]) => ({ startsAt: at(from), endsAt: at(to) })),
  });

const cellsOf = (calendar: Calendar, now: string, day = DAY) => {
  const [row] = calendarRows(calendar, [day], new Date(now));
  return row?.days.get(day) ?? [];
};

describe('calendarRows', () => {
  it('cuts the day into the agency créneaux and draws a shift on each créneau it touches', () => {
    const cells = cellsOf(
      calendarOf({ shifts: [{ memberId: KOFI, creatorId: INES, startsAt: at(600), endsAt: at(960) }] }),
      at(0, '2026-11-01'),
    );
    expect(cells.map((cell) => cell.from.toISOString())).toEqual([at(0), at(360), at(720), at(1080)]);
    // 10 h – 16 h touches the créneau of 12 h too, and is drawn there with its own hours (ADR 0049 § 1).
    expect(cells.map((cell) => cell.shifts.length)).toEqual([0, 1, 1, 0]);
    expect(cells.map((cell) => cell.held)).toEqual([false, true, true, false]);
  });

  it('draws a shift begun before the window in the first créneau', () => {
    const cells = cellsOf(
      calendarOf({
        shifts: [{ memberId: ADA, creatorId: INES, startsAt: at(-120), endsAt: at(180) }],
      }),
      at(0, '2026-11-01'),
    );
    expect(cells[0]?.shifts.map((one) => one.memberId)).toEqual([ADA]);
  });

  it('says how much of each créneau the agent answers', () => {
    const cells = cellsOf(calendarOf({ agent: [agentOf('copilot', [[540, 1440]])] }), at(0, '2026-11-01'));
    expect(cells[0]?.agent).toBeNull();
    const [, morning, afternoon] = cells;
    expect(morning?.agent?.full).toBe(false);
    expect(words(agentSlotLabel(morning?.agent ?? never(), morning ?? never(), PARIS))).toBe('Lyah dès 9 h');
    expect(afternoon?.agent?.full).toBe(true);
    expect(agentSlotLabel(afternoon?.agent ?? never(), afternoon ?? never(), PARIS)).toBe('Lyah');
    expect(words(cellAgentWords(morning?.agent ?? null, morning ?? never(), PARIS))).toBe(
      ' ; Lyah en copilote dès 9 h',
    );
  });

  it('ends the agent part where he stops answering', () => {
    const [night] = cellsOf(calendarOf({ agent: [agentOf('auto', [[0, 60]])] }), at(0, '2026-11-01'));
    expect(words(agentSlotLabel(night?.agent ?? never(), night ?? never(), PARIS))).toBe('Lyah jusqu’à 1 h');
  });

  it('holds « Lyah seule » for a créneau with no chatter that the agent answers whole in Automatique', () => {
    const shifts = [{ memberId: KOFI, creatorId: INES, startsAt: at(720), endsAt: at(900) }];
    const auto = cellsOf(calendarOf({ shifts, agent: [agentOf('auto', [[0, 1440]])] }), at(0, '2026-11-01'));
    // The créneau of 12 h has a chatter for part of it: not « IA seule », whatever the agent covers.
    expect(auto.map((cell) => cell.aiAlone)).toEqual([true, true, false, true]);
    const copilot = cellsOf(
      calendarOf({ shifts, agent: [agentOf('copilot', [[0, 1440]])] }),
      at(0, '2026-11-01'),
    );
    expect(copilot.some((cell) => cell.aiAlone)).toBe(false);
    const stopped = cellsOf(calendarOf({ shifts, agent: [agentOf('stop', [])] }), at(0, '2026-11-01'));
    expect(stopped.every((cell) => cell.agent === null && !cell.aiAlone)).toBe(true);
  });

  it('measures a créneau under way on what is left of it', () => {
    const shifts = [{ memberId: KOFI, creatorId: INES, startsAt: at(720), endsAt: at(900) }];
    const calendar = calendarOf({ shifts, agent: [agentOf('auto', [[960, 1440]])] });
    // At 15 h 30 the shift is over and the agent answers from 16 h: the rest still has an hole.
    expect(cellsOf(calendar, at(930))[2]?.aiAlone).toBe(false);
    // At 16 h 00 m 20 s, the rest opens at the next minute: nobody but the agent is left on it.
    expect(cellsOf(calendar, new Date(Date.parse(at(960)) + 20_000).toISOString())[2]?.aiAlone).toBe(true);
  });

  it('keeps the wall-clock créneaux on the night the clocks go back', () => {
    const day = '2026-10-25';
    const cells = cellsOf(calendarOf(), at(0, '2026-10-20'), day);
    const hours = cells.map((cell) => (cell.to.getTime() - cell.from.getTime()) / 3_600_000);
    expect(hours).toEqual([7, 6, 6, 6]);
  });

  it('keeps the wall-clock créneaux on the night the clocks go forward', () => {
    // 28 March 2027 in Paris: 0 h – 6 h lasts five hours.
    const day = '2027-03-28';
    const cells = cellsOf(calendarOf(), at(0, '2027-03-20'), day);
    const hours = cells.map((cell) => (cell.to.getTime() - cell.from.getTime()) / 3_600_000);
    expect(hours).toEqual([5, 6, 6, 6]);
  });
});

describe('slotLinesOf', () => {
  it('takes the most créneaux of the week, a version adding one mid-week getting its line (ADR 0049 § 1)', () => {
    const three = [0, 1, 2];
    const four = [0, 1, 2, 3];
    const row = new Map([
      ['2026-10-28', three],
      ['2026-10-29', four],
    ]);
    expect(slotLinesOf([null, row, new Map([['2026-10-28', three]])])).toBe(4);
    expect(slotLinesOf([null])).toBe(0);
  });
});

describe('agentRowLabel', () => {
  it('says the mode and the hours of the agent', () => {
    expect(agentRowLabel(agentOf('auto', []))).toBe('Lyah automatique · jour et nuit');
    expect(agentRowLabel(agentOf('stop', []))).toBe('Lyah à l’arrêt');
    // What keeps her from writing comes first (L01-03), an Arrêt stays an Arrêt.
    expect(agentRowLabel(agentOf('copilot', []), 'no_scripts')).toBe('Lyah copilote · en attente de scripts');
    expect(agentRowLabel(agentOf('copilot', []), 'copilot')).toBe('Lyah copilote · jour et nuit');
    expect(agentRowLabel(agentOf('stop', []), 'no_persona')).toBe('Lyah à l’arrêt');
    const week = [1, 2, 3, 4, 5, 6, 7].map((day) => ({
      day,
      startMinute: 540,
      endMinute: 60,
      enabled: true,
    }));
    expect(words(agentRowLabel(agentOf('copilot', [], { mode: 'slots', slots: week })))).toBe(
      'Lyah copilote · 9 h – 1 h',
    );
    const weekdays = week.map((slot) => ({ ...slot, enabled: slot.day < 6 }));
    expect(words(agentRowLabel(agentOf('auto', [], { mode: 'slots', slots: weekdays })))).toBe(
      'Lyah automatique · 9 h – 1 h, certains jours',
    );
    const uneven = week.map((slot) => (slot.day === 6 ? { ...slot, endMinute: 180 } : slot));
    expect(agentRowLabel(agentOf('auto', [], { mode: 'slots', slots: uneven }))).toBe(
      'Lyah automatique · selon les jours',
    );
  });
});

describe('monthWindow', () => {
  it('reads whole weeks from the Monday of the week of the 1st, none all of the next month', () => {
    const window = monthWindow('2026-12', PARIS);
    expect(window.days[0]).toBe('2026-11-30');
    expect(window.days.at(-1)).toBe('2027-01-03');
    expect(window.to.getTime() - window.from.getTime()).toBe(35 * 24 * 3_600_000);
    expect(monthWindow('2027-02', PARIS).days).toHaveLength(28);
    expect(monthWindow('2026-08', PARIS).days).toHaveLength(42);
  });

  it('keeps the hour the autumn change adds, and cuts it back on six weeks, the most the server reads', () => {
    const five = monthWindow('2026-10', PARIS);
    expect(five.days[0]).toBe('2026-09-28');
    expect(five.from.toISOString()).toBe(at(0, '2026-09-28'));
    expect(five.to.toISOString()).toBe(at(0, '2026-11-02'));
    const long = monthWindow('2028-10', PARIS);
    expect(long.days).toHaveLength(42);
    expect(long.to.getTime() - long.from.getTime()).toBe(42 * 24 * 3_600_000);
  });
});

describe('monthBounds', () => {
  it('reads the month itself, 1st to 1st at midnight, the autumn hour included', () => {
    const bounds = monthBounds('2026-10', PARIS);
    expect(bounds.from.toISOString()).toBe('2026-09-30T22:00:00.000Z');
    expect(bounds.to.toISOString()).toBe('2026-10-31T23:00:00.000Z');
    expect(bounds.to.getTime() - bounds.from.getTime()).toBe((31 * 24 + 1) * 3_600_000);
  });

  it('crosses the year', () => {
    expect(monthBounds('2026-12', PARIS).to.toISOString()).toBe('2026-12-31T23:00:00.000Z');
  });
});

describe('monthMarksKey', () => {
  it('says the hour each mark of a day stands for (GES-12)', () => {
    expect(words(monthMarksKey(calendarOf(), [DAY, '2026-11-05']))).toBe(
      'Un trait par créneau : 0 h, 6 h, 12 h et 18 h',
    );
    const two = calendarOf({ settings: settingsOf({ start: 480, length: 720 }) });
    expect(words(monthMarksKey(two, [DAY]))).toBe('Un trait par créneau : 8 h et 20 h');
  });

  it('says no hours when a new version changes the créneaux within the days shown', () => {
    const base = settingsOf();
    const [first] = base.versions;
    if (first === undefined) throw new Error('no version');
    const changed = calendarOf({
      settings: {
        ...base,
        versions: [
          first,
          {
            ...first,
            id: id(90),
            effectiveAt: at(0, '2026-11-05'),
            slots: settingsOf({ length: 720 }).versions[0]?.slots ?? [],
          },
        ],
      },
    });
    expect(monthMarksKey(changed, [DAY, '2026-11-05'])).toBe(
      'Un trait par créneau de la journée, dans l’ordre',
    );
  });
});

describe('monthMarks', () => {
  it('marks each créneau with its member, the agent alone, or a gap ahead', () => {
    const calendar = calendarOf({
      shifts: [{ memberId: KOFI, creatorId: INES, startsAt: at(360), endsAt: at(720) }],
      agent: [agentOf('auto', [[1080, 1440]])],
    });
    const now = at(0, '2026-11-01');
    expect(monthMarks(cellsOf(calendar, now))).toEqual([
      { kind: 'gap', ahead: true },
      { kind: 'shift', memberId: KOFI },
      { kind: 'gap', ahead: true },
      { kind: 'ai' },
    ]);
    // Past créneaux are no longer gaps to fill.
    const later = at(0, '2026-11-05');
    expect(monthMarks(cellsOf(calendar, later))[0]).toEqual({ kind: 'gap', ahead: false });
  });

  it('leaves nothing free on an archived creator, ahead or not: her row is her history (ADR 0071 § 2)', () => {
    const calendar = calendarOf({
      creators: [{ id: INES, name: 'Inès', archived: true }],
      shifts: [{ memberId: KOFI, creatorId: INES, startsAt: at(360), endsAt: at(720) }],
    });
    const now = new Date(at(0, '2026-11-01'));
    const cells = cellsOf(calendar, now.toISOString());
    expect(cells.map((cell) => cell.closed)).toEqual([true, true, true, true]);
    expect(monthMarks(cells)).toEqual([
      { kind: 'gap', ahead: false },
      { kind: 'shift', memberId: KOFI },
      { kind: 'gap', ahead: false },
      { kind: 'gap', ahead: false },
    ]);
    const members = new Map(calendar.members.map((member) => [member.id, member]));
    expect(cells[0] === undefined ? null : cellWho(cells[0], members, null, PARIS, now)).toBe('personne');
    const rows = calendarRows(calendar, [DAY], now);
    expect(dayWords(rows, DAY, null, true).said).toBe('1 shift');
  });

  it('shows an archived creator on the days of her shifts alone, any other creator every day (ADR 0071 § 2)', () => {
    const NEXT = '2026-11-05';
    const calendar = calendarOf({
      creators: [
        { id: INES, name: 'Inès', archived: true },
        { id: id(2), name: 'Nora', archived: false },
      ],
      shifts: [{ memberId: KOFI, creatorId: INES, startsAt: at(360), endsAt: at(720) }],
    });
    const rows = calendarRows(calendar, [DAY, NEXT], new Date(at(0, '2026-11-01')));
    const shown = (day: string): string[] =>
      rows.filter((row) => shownOn(row, day)).map((row) => row.creator.name);
    expect(shown(DAY)).toEqual(['Nora', 'Inès']);
    expect(shown(NEXT)).toEqual(['Nora']);
  });
});

describe('the agency’s month, as its week (recette EQU-01, EQU-02)', () => {
  const ACCOUNT = id(31);
  const BEFORE = new Date(at(0, '2026-11-01'));
  /** A créneau the server counts to fill, `open` its stretches (minutes of the day) ahead with a place free. */
  const slot = (start: number, open: [number, number][], seats: 1 | 2 = 1, places = 1) => ({
    platformAccountId: ACCOUNT,
    creatorId: INES,
    startsAt: at(start),
    endsAt: at(start + 360),
    seats,
    places,
    open: open.map(([from, to]) => ({ startsAt: at(from), endsAt: at(to) })),
  });
  const wholeDay = [0, 360, 720, 1080].map((start) => slot(start, [[start, start + 360]]));
  const agencyOf = (
    patch: Partial<z.input<typeof CalendarSchema>>,
    toFill: ReturnType<typeof slot>[],
  ): Calendar =>
    calendarOf({
      view: 'agency',
      agency: { accounts: [], toFill, aiAlone: [], workload: [], coverage: [] },
      ...patch,
    });
  const read = (calendar: Calendar, now: Date = BEFORE) => {
    const cells = cellsOf(calendar, now.toISOString());
    const members = new Map(calendar.members.map((member) => [member.id, member]));
    return {
      cells,
      marks: monthMarks(cells),
      who: cells.map((cell) => words(cellWho(cell, members, null, PARIS, now, true))),
      said: dayWords(calendarRows(calendar, [DAY], now), DAY, null, true).said,
    };
  };

  it('reads a suspended member’s shift « suspendu » and its créneau to fill, marks and words alike', () => {
    const calendar = agencyOf(
      {
        shifts: [{ memberId: KOFI, creatorId: INES, startsAt: at(720), endsAt: at(1080) }],
        away: [{ memberId: KOFI, status: 'suspended' }],
      },
      wholeDay,
    );
    const { cells, marks, who, said } = read(calendar);
    expect(cells.map((cell) => cell.held)).toEqual([false, false, false, false]);
    expect(marks).toEqual([0, 1, 2, 3].map(() => ({ kind: 'gap', ahead: true })));
    expect(who).toEqual([
      'à pourvoir',
      'à pourvoir',
      'Kofi, 12 h – 18 h, suspendu ; à pourvoir',
      'à pourvoir',
    ]);
    expect(said).toBe('1 shift, 4 créneaux à pourvoir');
  });

  it('reads « sans accès » a shift on a creator taken off its member’s list', () => {
    const calendar = agencyOf(
      {
        shifts: [{ memberId: KOFI, creatorId: INES, startsAt: at(720), endsAt: at(1080) }],
        withoutAccess: [{ memberId: KOFI, creatorId: INES }],
      },
      wholeDay,
    );
    const { cells, marks, who } = read(calendar);
    expect(marks[2]).toEqual({ kind: 'gap', ahead: true });
    expect(who[2]).toBe('Kofi, 12 h – 18 h, sans accès ; à pourvoir');
    // The day's detail marks the status alone, in amber as the week does (Design, 16/11).
    const members = new Map(calendar.members.map((member) => [member.id, member]));
    const cell = cells[2];
    const parts = cell === undefined ? [] : cellWhoParts(cell, members, null, PARIS, BEFORE, true);
    expect(parts.map((part) => ({ ...part, text: words(part.text) }))).toEqual([
      { text: 'Kofi, 12 h – 18 h', unheld: false },
      { text: ', ', unheld: false },
      { text: 'sans accès', unheld: true },
      { text: ' ; à pourvoir', unheld: false },
    ]);
  });

  it('keeps a shift gone by as it was planned, whoever left since; the one under way is unheld from now', () => {
    // Kofi suspended at 15 h: his morning was held, his afternoon is to fill from now on.
    const now = new Date(at(900));
    const calendar = agencyOf(
      {
        shifts: [
          { memberId: KOFI, creatorId: INES, startsAt: at(360), endsAt: at(720) },
          { memberId: KOFI, creatorId: INES, startsAt: at(720), endsAt: at(1080) },
        ],
        away: [{ memberId: KOFI, status: 'suspended' }],
      },
      [slot(720, [[901, 1080]]), slot(1080, [[1080, 1440]])],
    );
    const { cells, marks, who } = read(calendar, now);
    expect(cells.map((cell) => cell.held)).toEqual([false, true, false, false]);
    expect(marks[1]).toEqual({ kind: 'shift', memberId: KOFI });
    expect(marks[2]).toEqual({ kind: 'gap', ahead: true });
    expect(who[1]).toBe('Kofi, 6 h – 12 h');
    expect(who[2]).toMatch(/^Kofi, 12 h – 18 h, suspendu ; à pourvoir/u);
  });

  it('says the hole of a créneau held in part, with its hours, and a second place or two', () => {
    // Ada 8 h – 14 h: 6 h – 8 h and 14 h – 18 h are left; the evening wants two chatters, Kofi holds one.
    const calendar = agencyOf(
      {
        shifts: [
          { memberId: ADA, creatorId: INES, startsAt: at(480), endsAt: at(840) },
          { memberId: KOFI, creatorId: INES, startsAt: at(1080), endsAt: at(1440) },
        ],
      },
      [
        slot(0, [[0, 360]], 2, 2),
        slot(360, [[360, 480]]),
        slot(720, [[840, 1080]]),
        slot(1080, [[1080, 1440]], 2),
      ],
    );
    const { marks, who, said } = read(calendar);
    expect(marks.map((mark) => mark.kind)).toEqual(['gap', 'shift', 'shift', 'shift']);
    expect(who).toEqual([
      'à pourvoir, 2 places',
      'Ada, 8 h – 14 h ; à pourvoir de 6 h à 8 h',
      'Ada, 8 h – 14 h ; à pourvoir de 14 h à 18 h',
      'Kofi, 18 h – 0 h ; 2e chatteur à pourvoir',
    ]);
    expect(said).toBe('2 shifts, 4 créneaux à pourvoir');
  });

  it('cuts what is left to fill at the minute under way, and drops a hole gone by', () => {
    // 13 h 20: the server read the afternoon whole a moment ago; its first stretch, 12 h – 13 h, has gone by.
    const now = new Date(at(800));
    const calendar = agencyOf(
      { shifts: [{ memberId: ADA, creatorId: INES, startsAt: at(1080), endsAt: at(1440) }] },
      [slot(720, [[720, 780]])],
    );
    const { who, said } = read(calendar, now);
    expect(who[2]).toBe('personne');
    expect(said).toBe('1 shift');
    const whole = agencyOf({}, [slot(720, [[790, 1080]])]);
    expect(read(whole, now).who[2]).toBe('à pourvoir');
  });

  it('never says « à pourvoir » to a member, who reads a créneau free and a colleague’s status nowhere', () => {
    const calendar = calendarOf({
      shifts: [{ memberId: KOFI, creatorId: INES, startsAt: at(720), endsAt: at(1080) }],
    });
    const cells = cellsOf(calendar, BEFORE.toISOString());
    const members = new Map(calendar.members.map((member) => [member.id, member]));
    expect(cells.map((cell) => words(cellWho(cell, members, null, PARIS, BEFORE)))).toEqual([
      'libre',
      'libre',
      'Kofi, 12 h – 18 h',
      'libre',
    ]);
    expect(dayWords(calendarRows(calendar, [DAY], BEFORE), DAY, null).said).toBe(
      '1 shift, 3 créneaux libres',
    );
  });
});

function never(): never {
  throw new Error('missing');
}

describe('myPlanningSearch (recette CHT-06)', () => {
  it('says each of its keys, undefined when the link is broken, so the raw value never reaches the page', () => {
    const search = myPlanningSearch({ semaine: 'abc', vue: 'autre', affichage: 'an', mois: '2026-13' });
    expect(Object.keys(search).toSorted()).toEqual(['affichage', 'mois', 'semaine', 'vue']);
    expect(Object.values(search)).toEqual([undefined, undefined, undefined, undefined]);
  });

  it('keeps a real day as its week’s Monday, and never a member', () => {
    expect(
      myPlanningSearch({ semaine: '2026-11-18', membre: '01a1e1bc-63b4-74fe-bd42-ccd56ee17942' }),
    ).toEqual({
      semaine: '2026-11-16',
    });
  });
});
