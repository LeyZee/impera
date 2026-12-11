import {
  ContentRequestSchema,
  CreatorTaskSchema,
  CreatorWeekSchema,
  HerDaySchema,
  type ContentRequest,
  type CreatorWeek,
} from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import { agendaOf, MONDAY, shoot, stretch, WEDNESDAY } from './fixtures';
import {
  dayProgress,
  daySummary,
  isPassive,
  listMonday,
  openAtFirst,
  toAcceptOf,
  weekDaysOf,
  weekProgress,
  type WeekSources,
} from './her-week-list';

/* Invented: her week of 2 to 8 November 2026, today Wednesday 4 in Paris (fixtures.ts). */

const uuid = (n: number): string => `0192f3a0-0000-7000-8000-${String(n).padStart(12, '0')}`;

const week = (patch: Partial<CreatorWeek> = {}): CreatorWeek =>
  CreatorWeekSchema.parse({
    week: MONDAY,
    toAccept: false,
    shootDays: [
      {
        suggestionId: uuid(301),
        taskId: uuid(501),
        state: 'accepted',
        day: '2026-11-06',
        items: [
          {
            id: uuid(401),
            need: 'feed_shoot',
            label: '2 séances boudoir',
            sheet: null,
            count: 2,
            done: false,
          },
          {
            id: uuid(402),
            need: 'instagram_reel',
            label: '4 Reels Instagram',
            sheet: null,
            count: 4,
            done: true,
          },
        ],
      },
    ],
    delivery: {
      suggestionId: uuid(302),
      taskId: uuid(502),
      state: 'accepted',
      dueAt: '2026-11-08T22:00:00.000Z',
      lines: [{ need: 'feed_shoot', asked: 2, received: 2 }],
      delivered: true,
    },
    kinds: { feed_shoot: { minutesEach: 60, serves: ['x'] } },
    ...patch,
  });

const request = (dueOn: string): ContentRequest =>
  ContentRequestSchema.parse({
    id: uuid(601),
    category: 'mass_dm',
    dueOn,
    reason: 'Pour la relance de la semaine',
    structureId: null,
    structureVersionId: null,
    moment: null,
    origin: 'agency',
    state: 'open',
    refusalReason: null,
    dropId: null,
    redo: null,
    createdAt: '2026-11-01T10:00:00.000Z',
  });

const herDay = HerDaySchema.parse({
  day: WEDNESDAY,
  today: WEDNESDAY,
  lines: [
    {
      item: 'reveal_video',
      platform: 'reveal',
      label: 'Ta vidéo du jour',
      sheet: 'Une vidéo courte pour ton feed.',
      target: 1,
      done: 0,
      essential: true,
      source: 'drop',
    },
    {
      item: 'reveal_story',
      platform: 'reveal',
      label: 'Ta story',
      sheet: 'Une story.',
      target: 1,
      done: 1,
      essential: true,
      source: 'tick',
    },
    {
      item: 'insta_posts',
      platform: 'instagram',
      label: 'Posts Instagram',
      sheet: 'Deux posts.',
      target: 2,
      done: 0,
      essential: false,
      source: 'tick',
    },
  ],
});

const sources = (patch: Partial<WeekSources> = {}): WeekSources => ({
  monday: MONDAY,
  today: WEDNESDAY,
  agenda: agendaOf(),
  week: week(),
  previous: undefined,
  day: herDay,
  requests: [],
  ...patch,
});

describe('« Ta semaine », one list a day (maquette « Sa semaine »)', () => {
  it('opens on the week that comes on her Sunday, unless she asked for a day (constat M2)', () => {
    expect(listMonday('2026-11-08', '2026-11-08', false)).toBe('2026-11-09');
    expect(listMonday('2026-11-08', '2026-11-08', true)).toBe(MONDAY);
    expect(listMonday(WEDNESDAY, WEDNESDAY, false)).toBe(MONDAY);
  });

  it('puts a request of the agency on its day, never only in Contenu (constat M1)', () => {
    const days = weekDaysOf(sources({ requests: [request('2026-11-05')] }));
    const thursday = days.find((day) => day.day === '2026-11-05');
    expect(thursday?.lines.map((line) => line.kind)).toContain('request');
    expect(daySummary(thursday ?? days[0]!)).toEqual({
      title: 'Des photos pour les relances',
      sub: 'Demandé par l’agence',
    });
  });

  it('shows today her essentials, her routine and the bonus folded; a routine never on the other days', () => {
    const days = weekDaysOf(sources());
    const today = days.find((day) => day.isToday);
    expect(today?.lines.filter((line) => line.kind === 'daily')).toHaveLength(2);
    expect(today?.bonus).toBe(1);
    const titles = days.flatMap((day) =>
      day.lines.flatMap((line) => (line.kind === 'task' ? [line.task.title] : [])),
    );
    expect(titles.filter((title) => title === stretch.title)).toHaveLength(1);
    expect(titles).toContain(shoot.title);
  });

  it('lists a shooting day by its lines, never its task a second time, and its delivery on its day', () => {
    const agenda = agendaOf({
      tasks: [
        ...agendaOf().tasks,
        CreatorTaskSchema.parse({
          ...shoot,
          id: uuid(501),
          when: { kind: 'day', day: '2026-11-06' },
          title: 'Jour de tournage',
        }),
      ],
    });
    const days = weekDaysOf(sources({ agenda }));
    const friday = days.find((day) => day.day === '2026-11-06');
    expect(friday?.lines.map((line) => line.kind)).toEqual(['shoot', 'shoot']);
    expect(friday?.minutes).toBe(120);
    expect(friday === undefined ? null : daySummary(friday).title).toBe('Tournage');
    const sunday = days.find((day) => day.day === '2026-11-08');
    expect(sunday?.lines.map((line) => line.kind)).toEqual(['delivery']);
  });

  it('never lets her tick by hand what her drop ticks', () => {
    const days = weekDaysOf(sources({ requests: [request(WEDNESDAY)] }));
    const today = days.find((day) => day.isToday);
    const passive = today?.lines.filter(isPassive).map((line) => line.kind);
    expect(passive).toEqual(['daily', 'request']);
  });

  it('fills the ring with the week shown, never with today before it (Design, 06/12)', () => {
    const sunday = '2026-11-01';
    const before = weekDaysOf(sources({ today: sunday, day: { ...herDay, day: sunday, today: sunday } }));
    expect(before[0]?.day).toBe(sunday);
    expect(before).toHaveLength(8);
    const all = weekProgress(before, MONDAY);
    const firstDay = before[0];
    expect(firstDay === undefined ? 0 : dayProgress(firstDay).total).toBeGreaterThan(0);
    const without = weekProgress(before.slice(1), MONDAY);
    expect(all).toEqual(without);
  });

  it('opens today and her next shooting day not done', () => {
    const days = weekDaysOf(sources());
    expect([...openAtFirst(days, WEDNESDAY)]).toEqual([WEDNESDAY, '2026-11-06']);
  });

  it('accepts with « C’est bon pour moi » the dated suggestions from today on', () => {
    const days = weekDaysOf(sources());
    expect(toAcceptOf(days, WEDNESDAY).map((suggestion) => suggestion.title)).toEqual([
      'Répondre aux commentaires',
    ]);
  });
});
