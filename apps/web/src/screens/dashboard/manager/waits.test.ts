import {
  CreatorTodoSchema,
  LeaveRequestListSchema,
  ShiftReportListSchema,
  ShiftSwapListSchema,
  type FanWaitingPage,
  type ShiftReport,
  type ShiftReportList,
  CreatorIdSchema,
  FanWaitingPageSchema,
} from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import type { TodoItem } from '../todo';

import { at, calendar, DEUX, id, LINA, MAYA, NOW, UN, ZONE } from './fixture';
import { tonightOf } from './tonight';
import { fansWait, holeWait, reportsWait, waitsOf } from './waits';

import { PAST, sent, WAITING, WITHIN } from '@/test/reports';

const MANAGER = id(13);
const members = [
  { id: UN, displayName: 'Chatteur Un', color: null },
  { id: DEUX, displayName: 'Chatteur Deux', color: null },
];

const todo = (key: string, tone: TodoItem['tone'], title: string): TodoItem => ({
  key,
  tone,
  title,
  detail: [],
  to: '/equipe/planning',
  where: 'Planning',
  members: [],
  more: false,
});

const swap = (n: number, targetMemberId: string, status = 'proposed'): unknown => ({
  id: id(n),
  requesterId: DEUX,
  shiftId: id(40),
  creatorId: LINA,
  shiftStartsAt: at(66),
  shiftEndsAt: at(70),
  targetMemberId,
  targetShiftId: null,
  targetCreatorId: null,
  targetShiftStartsAt: null,
  targetShiftEndsAt: null,
  message: null,
  status,
  resolvedAt: null,
  revertedAt: null,
  withdrawnByAgency: false,
  createdAt: at(0),
});

const leave = (n: number, memberId: string, status = 'pending'): unknown => ({
  id: id(n),
  memberId,
  firstDay: '2026-11-03',
  lastDay: '2026-11-05',
  timeZone: ZONE,
  startsAt: at(168),
  endsAt: at(240),
  note: null,
  status,
  decidedAt: null,
  cancelledAt: null,
  decisionNote: null,
  createdAt: at(0),
});

const list = (reports: readonly ShiftReport[]): ShiftReportList =>
  ShiftReportListSchema.parse({ reports, shifts: [], accounts: [], members: [] });

const NOTHING = {
  hole: null,
  fans: null,
  reports: null,
  todos: [],
  grave: [],
  swaps: undefined,
  leaves: undefined,
  later: [],
  written: 0,
  ownMemberId: MANAGER,
  zone: ZONE,
};

describe('« À toi » of a manager', () => {
  it('keeps the swaps proposed to him and the leaves of the others', () => {
    const waits = waitsOf({
      ...NOTHING,
      swaps: ShiftSwapListSchema.parse({
        swapRequests: [swap(51, MANAGER), swap(52, UN), swap(53, MANAGER, 'accepted')],
        members,
        shifts: [],
        accounts: [],
      }),
      leaves: LeaveRequestListSchema.parse({
        leaveRequests: [leave(61, UN), leave(62, MANAGER), leave(63, DEUX, 'approved')],
        members,
      }),
    });
    expect(waits.map(({ title, detail }) => [title, detail])).toEqual([
      ['Échange de shift à accepter', 'Chatteur Deux, jeudi 29 octobre, 18\u00a0h'],
      ['Un congé à accepter', 'Chatteur Un, du mar. 3 nov. au jeu. 5 nov.'],
    ]);
  });

  it('puts what is urgent first, each fact on one line', () => {
    const [hole] = tonightOf(calendar(), NOW).holes;
    const waits = waitsOf({
      ...NOTHING,
      hole: holeWait(hole === undefined ? [] : [hole], NOW, ZONE),
      reports: reportsWait(list([sent(PAST), sent(null)]), NOW),
      todos: [
        todo('reports-gaps', 'warn', '2 écarts à trancher'),
        todo('copy', 'neutral', 'Un script à copier'),
        todo('late', 'danger', 'Chatteur Un n’a pas pris son poste'),
      ],
      grave: [
        CreatorTodoSchema.parse({
          id: 'fan-71',
          kind: 'send_failed',
          at: at(18),
          fanId: id(72),
          conversationId: id(71),
          title: 'fan_alpha',
          why: 'Lyah s’est arrêtée',
          waitingMinutes: 12,
          tone: 'bad',
          creatorId: MAYA,
          creatorName: 'Maya',
        }),
      ],
      later: [{ creatorId: MAYA, title: 'Maya sans personne dimanche', detail: 'de 18 h à 22 h' }],
      written: 2,
    });
    expect(waits.map(({ title, urgent }) => [title, urgent])).toEqual([
      ['fan_alpha', true],
      ['Trouve quelqu’un pour ce soir', true],
      ['Chatteur Un n’a pas pris son poste', true],
      ['Valide 2 rapports', false],
      ['Remplis le planning', false],
      ['Tes créatrices t’ont écrit 2 fois', false],
      ['Un script à copier', false],
    ]);
  });
});

describe('the fans and the reports of a manager', () => {
  const fan = (n: number, away: boolean): unknown => ({
    fanId: id(100 + n),
    displayName: `fan_${String(n)}`,
    firstSeenAt: at(-240),
    lastMessageAt: at(18),
    lastPaidAt: null,
    paidPeriod: { eurMinor: 0, usdMinor: 0 },
    paidEver: { eurMinor: 0, usdMinor: 0 },
    holder: 'human',
    holderName: 'Chatteur Un',
    conversationId: id(200 + n),
    unanswered: true,
    waitingSince: at(18),
    lastPurchase: null,
    hold: { by: 'member', since: at(18), away },
    scripts: { played: 0, bought: 0 },
    touched: false,
    states: [],
    creatorId: MAYA,
  });
  const page = (away: boolean): FanWaitingPage =>
    FanWaitingPageSchema.parse({
      items: [fan(1, away)],
      counts: { unanswered: 5, noAi: 5, touched: 0 },
      perCreator: [
        { creatorId: LINA, unanswered: 1, noAi: 1, touched: 0 },
        { creatorId: MAYA, unanswered: 4, noAi: 4, touched: 0 },
      ],
    });
  const creators = [
    { id: CreatorIdSchema.parse(LINA), displayName: 'Lina' },
    { id: CreatorIdSchema.parse(MAYA), displayName: 'Maya' },
  ];

  it('counts the fans as the menu does, urgent as soon as one has nobody', () => {
    expect(fansWait(page(true), creators, NOW)).toMatchObject({
      title: 'Réponds à 5 fans',
      detail: '4 chez Maya, 1 chez Lina. Le premier attend depuis 2\u00a0h',
      urgent: true,
    });
    expect(fansWait(page(false), creators, NOW)?.urgent).toBe(false);
    expect(fansWait(undefined, creators, NOW)).toBeNull();
  });

  it('counts the reports he decides, and how many Reveal reads otherwise', () => {
    expect(reportsWait(list([sent(PAST), sent(null), sent(WITHIN), sent(WAITING)]), NOW)).toMatchObject({
      title: 'Valide 2 rapports',
      detail: 'Un seul a un écart avec Reveal',
    });
    expect(reportsWait(list([]), NOW)).toBeNull();
  });
});
