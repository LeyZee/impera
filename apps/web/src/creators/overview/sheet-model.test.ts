import type { CreatorOverview, FanWaitingPage } from '@impera/contracts';
import { CreatorIdSchema, FanWaitingPageSchema, PlanningMemberSchema, ShiftSchema } from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import { apercuFans, apercuShifts, apercuTodos, ideasSum, requestsState } from './sheet-model';

/* An invented creator: no real data. */
const creatorId = CreatorIdSchema.parse('0192f3a0-0000-7000-8000-0000000000a1');
const card = (over: Partial<CreatorOverview> = {}): CreatorOverview => ({
  creatorId,
  mode: 'copilot',
  pausedUntil: null,
  globalStop: false,
  hoursNow: null,
  resumesAs: 'copilot',
  hasActivePersona: true,
  expiredSessions: [],
  keyAnswers: false,
  revealSession: 'valid',
  agentStatus: null,
  sales: null,
  onShift: [],
  requests: { open: 0, next: null },
  ...over,
});

type Waiting = Parameters<typeof apercuTodos>[0];
const todos = (over: Partial<Waiting> = {}): ReturnType<typeof apercuTodos> =>
  apercuTodos({
    card: card(),
    nobodyAnswers: false,
    count: undefined,
    fans: null,
    scripts: null,
    lyahWithoutScripts: false,
    noObjective: false,
    today: '2026-12-12',
    ...over,
  });

describe('« À traiter » on her Aperçu', () => {
  it('says nothing when nothing waits', () => {
    expect(todos()).toEqual([]);
    expect(todos({ fans: { unanswered: 0, forgotten: false, oldest: null } })).toEqual([]);
  });

  it('puts what leaves her fans without an answer first, then the rest in its order', () => {
    const lines = todos({
      card: card({
        expiredSessions: ['reveal'],
        requests: { open: 2, next: { category: 'feed_video', dueOn: '2026-12-01', late: true } },
      }),
      nobodyAnswers: true,
      fans: { unanswered: 5, forgotten: false, oldest: '4 h' },
      scripts: { toCopy: 1, ready: 3 },
      noObjective: true,
    });
    expect(lines.map((line) => [line.key, line.urgent, line.title])).toEqual([
      ['session', true, 'Session Reveal expirée'],
      ['fans', true, '5 fans sans réponse'],
      ['requests', false, expect.stringMatching(/ en retard$/u)],
      ['copy', false, '1 script attend pour Reveal'],
      ['objective', false, 'Pas d’objectif ce mois-ci'],
    ]);
    expect(lines[1]?.detail).toBe('Le premier attend depuis 4 h');
    expect(lines[4]?.place).toEqual({ kind: 'dig', key: 'objective' });
  });

  it('keeps « Urgent » for fans nobody will answer: not while someone does', () => {
    const fans = { unanswered: 1, forgotten: false, oldest: null };
    expect(todos({ fans })[0]).toMatchObject({ urgent: false, title: '1 fan sans réponse', detail: null });
    expect(todos({ fans, nobodyAnswers: true })[0]?.urgent).toBe(true);
    expect(todos({ fans: { ...fans, forgotten: true } })[0]?.urgent).toBe(true);
    expect(todos({ fans, count: { creatorId, name: 'Anna', todos: 1, grave: 1 } })[0]?.urgent).toBe(true);
  });

  it('says a draft to read over when no fan waits, and leaves a request on time alone', () => {
    const lines = todos({
      card: card({
        requests: { open: 1, next: { category: 'feed_video', dueOn: '2026-12-20', late: false } },
      }),
      count: { creatorId, name: 'Anna', todos: 3, grave: 0 },
      fans: { unanswered: 0, forgotten: false, oldest: null },
    });
    expect(lines.map((line) => line.title)).toEqual(['3 conversations à traiter']);
  });

  it('says one line about her scripts: to copy, else none, else the last one', () => {
    const key = (over: Partial<Waiting>) => todos(over).map((line) => [line.key, line.title]);
    expect(key({ scripts: { toCopy: 2, ready: 0 }, lyahWithoutScripts: true })).toEqual([
      ['copy', '2 scripts attendent pour Reveal'],
    ]);
    expect(key({ scripts: { toCopy: 0, ready: 0 }, lyahWithoutScripts: true })).toEqual([
      ['scripts', 'Aucun script prêt'],
    ]);
    expect(key({ scripts: { toCopy: 0, ready: 1 } })).toEqual([['scripts', 'Un seul script prêt']]);
    expect(key({ scripts: { toCopy: 0, ready: 2 } })).toEqual([]);
  });
});

describe('her fans without an answer', () => {
  it('reads her count, never another creator’s, and nothing while it is not read', () => {
    const page: FanWaitingPage = FanWaitingPageSchema.parse({
      items: [],
      counts: { unanswered: 6, noAi: 0, touched: 0 },
      perCreator: [
        { creatorId, unanswered: 4, noAi: 0, touched: 0 },
        { creatorId: '0192f3a0-0000-7000-8000-0000000000a2', unanswered: 2, noAi: 0, touched: 0 },
      ],
    });
    const now = new Date('2026-12-12T12:00:00.000Z');
    expect(apercuFans(undefined, creatorId, now)).toBeNull();
    expect(apercuFans(page, creatorId, now)).toEqual({ unanswered: 4, forgotten: false, oldest: null });
    expect(apercuFans(page, '0192f3a0-0000-7000-8000-0000000000ff', now)?.unanswered).toBe(0);
  });
});

describe('who answers her fans', () => {
  const THEO = '0192f3a0-0000-7000-8000-0000000000d1';
  const INES = '0192f3a0-0000-7000-8000-0000000000d2';
  const shift = (id: string, memberId: string, startsAt: string, endsAt: string) =>
    ShiftSchema.parse({
      id,
      creatorId,
      platformAccountId: '0192f3a0-0000-7000-8000-0000000000e1',
      memberId,
      startsAt,
      endsAt,
      templateId: null,
      stoppedAt: null,
      checkedInAt: null,
    });
  const planning = {
    members: [
      PlanningMemberSchema.parse({ id: THEO, displayName: 'Théo', color: null }),
      PlanningMemberSchema.parse({ id: INES, displayName: 'Inès', color: null }),
    ],
    shifts: [
      shift('0192f3a0-0000-7000-8000-0000000000f2', INES, '2026-12-12T18:00:00Z', '2026-12-12T23:00:00Z'),
      shift('0192f3a0-0000-7000-8000-0000000000f1', THEO, '2026-12-12T10:00:00Z', '2026-12-12T18:00:00Z'),
    ],
  };

  it('names the one on shift and the next, the hand-over at the minute', () => {
    const at = (iso: string) => {
      const read = apercuShifts(planning, new Date(iso));
      return [read?.current.map((one) => one.name), read?.next?.name ?? null];
    };
    expect(at('2026-12-12T09:00:00.000Z')).toEqual([[], 'Théo']);
    expect(at('2026-12-12T12:00:00.000Z')).toEqual([['Théo'], 'Inès']);
    expect(at('2026-12-12T18:00:00.000Z')).toEqual([['Inès'], null]);
    expect(at('2026-12-12T23:00:00.000Z')).toEqual([[], null]);
    expect(apercuShifts(undefined, new Date())).toBeNull();
  });
});

describe('the summaries of Semaine’s folded parts', () => {
  it('says what waits in each, nothing while it is read', () => {
    expect(requestsState(undefined, '2026-12-12')).toBeNull();
    expect(requestsState({ open: 0, next: null }, '2026-12-12')).toEqual({
      text: 'Rien en attente',
      warn: false,
    });
    expect(
      requestsState(
        { open: 2, next: { category: 'feed_video', dueOn: '2026-12-10', late: true } },
        '2026-12-12',
      ),
    ).toEqual({ text: '2 en attente, la première en retard', warn: true });
    expect(ideasSum(undefined)).toBeNull();
    expect(ideasSum({ day: '2026-12-12', items: [] })).toEqual({ text: 'Aucune à valider', warn: false });
  });
});
