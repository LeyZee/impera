import {
  CreatorTodoSchema,
  LeaveRequestListSchema,
  ShiftReportListSchema,
  ShiftSwapListSchema,
  type ShiftReport,
} from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import type { TodoItem } from '../todo';

import { at, DEUX, id, LINA, MAYA, NOW, UN, ZONE } from './fixture';
import { fanDetail, reportRows, waitsOf } from './waits';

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

const NOTHING = {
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

  it('puts what is urgent first, and leaves the reports to their own card', () => {
    const waits = waitsOf({
      ...NOTHING,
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
      ['Chatteur Un n’a pas pris son poste', true],
      ['Maya sans personne dimanche', false],
      ['Tes créatrices t’ont écrit 2 fois', false],
      ['Un script à copier', false],
    ]);
  });
});

describe('the fans and the reports of a manager', () => {
  it('says when a fan last bought, or that he never did', () => {
    expect(fanDetail('Maya', { lastPaidAt: null }, NOW)).toBe('Maya, jamais acheté');
    expect(fanDetail('Maya', { lastPaidAt: at(-30) }, NOW)).toBe('Maya, dernier achat il y a 2\u00a0j');
    expect(fanDetail('Maya', { lastPaidAt: at(-24 * 20) }, NOW)).toBe('Maya, dernier achat le 6 oct.');
  });

  const rows = (reports: readonly ShiftReport[]): ReturnType<typeof reportRows> => {
    const [first] = reports;
    return reportRows(
      ShiftReportListSchema.parse({
        reports,
        shifts: [],
        accounts:
          first === undefined
            ? []
            : [
                {
                  id: first.platformAccountId,
                  creatorId: first.creatorId,
                  creatorName: 'Lina',
                  platform: 'reveal',
                  handle: 'lina',
                  archived: false,
                },
              ],
        members: first === undefined ? [] : [{ id: first.memberId, displayName: 'Chatteur Un', color: null }],
      }),
      NOW,
      ZONE,
    );
  };

  it('lists the reports he decides, and says what Reveal read against each', () => {
    const shown = rows([sent(PAST), sent(null), sent(WITHIN), sent(WAITING)]);
    expect(shown.map(({ name, when, against, gap }) => [name, when, against, gap])).toEqual([
      ['Chatteur Un', 'Lina', 'Reveal en lit 172,00\u00a0€', true],
      ['Chatteur Un', 'Lina', 'Reveal n’a rien lu', false],
    ]);
  });
});
