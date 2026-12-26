import {
  CreatorIdSchema,
  CreatorTodoSchema,
  FanWaitingPageSchema,
  type CreatorId,
  type CreatorTodo,
} from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import {
  foldWords,
  inboxFold,
  inboxLines,
  laterChoices,
  levelOfTone,
  shownLines,
  type InboxSources,
} from './model';

import type { TodoItem } from '@/screens/dashboard/todo';

const DEMO = CreatorIdSchema.parse('00000000-0000-4000-8000-0000000000a1');

const fan = (id: string, tone: 'bad' | 'warn', waitingMinutes: number): CreatorTodo =>
  CreatorTodoSchema.parse({
    id,
    kind: 'unanswered',
    tone,
    title: `fan_demo_${id}`,
    why: 'Raison de démo',
    at: '2031-03-04T09:00:00.000Z',
    waitingMinutes,
    conversationId: `00000000-0000-4000-8000-00000000c00${id}`,
    fanId: `00000000-0000-4000-8000-00000000d00${id}`,
    creatorId: DEMO,
    creatorName: 'Créatrice démo',
  });

const todo = (key: string, tone: TodoItem['tone']): TodoItem => ({
  key,
  tone,
  title: key,
  detail: [],
  to: null,
  where: '',
  members: [],
  more: false,
});

const NONE: InboxSources = {
  todos: [],
  fans: [],
  unanswered: null,
  stopped: null,
  creators: [],
  now: new Date('2031-03-04T09:00:00.000Z'),
  messages: 0,
  decisions: { count: 0, endsSoon: false },
};
const NOW = new Date('2031-03-04T10:00:00.000Z');

describe('« À toi » (ADR 0188)', () => {
  it('maps red, amber and plain onto the three levels', () => {
    expect(levelOfTone('danger')).toBe('urgent');
    expect(levelOfTone('warn')).toBe('today');
    expect(levelOfTone('neutral')).toBe('later');
  });

  it('says nothing while nothing waits', () => {
    expect(inboxLines(NONE)).toEqual([]);
  });

  it('keeps each grave fan on its own line and sums up the others on one, the oldest said', () => {
    const lines = inboxLines({
      ...NONE,
      fans: [fan('1', 'bad', 3), fan('2', 'warn', 5), fan('3', 'warn', 40)],
    });
    expect(lines.map((line) => line.kind)).toEqual(['grave-fan', 'fans']);
    const summary = lines[1];
    expect(summary?.kind === 'fans' && summary.count).toBe(2);
    expect(summary?.kind === 'fans' && summary.oldest.waitingMinutes).toBe(40);
  });

  it('counts the fans as Messages does, those a person holds included, a grave one aside (recette 24/12)', () => {
    const waiting = (id: string, waitingSince: string): unknown => ({
      fanId: `00000000-0000-4000-8000-00000000d00${id}`,
      conversationId: `00000000-0000-4000-8000-00000000c00${id}`,
      creatorId: DEMO,
      displayName: `fan_demo_${id}`,
      firstSeenAt: waitingSince,
      lastMessageAt: waitingSince,
      lastPaidAt: null,
      paidPeriod: { eurMinor: 0, usdMinor: 0 },
      paidEver: { eurMinor: 0, usdMinor: 0 },
      holder: 'human',
      holderName: null,
      unanswered: true,
      waitingSince,
      lastPurchase: null,
      hold: null,
      scripts: { played: 0, bought: 0 },
      states: [],
      touched: false,
    });
    const unanswered = FanWaitingPageSchema.parse({
      items: [
        waiting('1', '2031-03-04T06:00:00.000Z'),
        waiting('4', '2031-03-04T07:00:00.000Z'),
        waiting('2', '2031-03-04T08:55:00.000Z'),
      ],
      counts: { unanswered: 3, noAi: 0, touched: 0 },
      perCreator: [{ creatorId: DEMO, unanswered: 3, noAi: 0, touched: 0 }],
    });
    const queue = {
      ...NONE,
      unanswered,
      stopped: new Set<CreatorId>(),
      creators: [{ id: DEMO, displayName: 'Créatrice démo' }],
    };
    const summary = inboxLines({ ...queue, fans: [fan('1', 'bad', 180), fan('2', 'warn', 5)] })[1];
    expect(summary).toMatchObject({
      kind: 'fans',
      count: 2,
      oldest: { creatorName: 'Créatrice démo', waitingMinutes: 120 },
    });
    // Nobody but a fan a person holds: he waits all the same.
    expect(inboxLines(queue)).toMatchObject([{ kind: 'fans', count: 3 }]);
    // On Arrêt only the grave ones stay (choix de Charles, 28/10); her mode not read, « À traiter » alone is believed.
    const stopped = { ...queue, stopped: new Set([DEMO]) };
    expect(inboxLines(stopped)).toEqual([]);
    expect(inboxLines({ ...stopped, fans: [fan('1', 'bad', 180)] }).map((one) => one.kind)).toEqual([
      'grave-fan',
    ]);
    expect(inboxLines({ ...queue, stopped: null })).toEqual([]);
  });

  it('puts urgent first, then today, then later, each in its source order', () => {
    const lines = inboxLines({
      ...NONE,
      todos: [todo('plain', 'neutral'), todo('late', 'danger'), todo('soon', 'warn')],
      fans: [],
      messages: 2,
      decisions: { count: 1, endsSoon: false },
    });
    expect(lines.map((line) => line.key)).toEqual([
      'late',
      'creator-messages',
      'soon',
      'owner-decisions',
      'plain',
    ]);
  });

  it('raises the questions to today when one ends soon', () => {
    const [line] = inboxLines({ ...NONE, decisions: { count: 2, endsSoon: true } });
    expect(line?.level).toBe('today');
  });

  it('hides a line put aside until its time, and never an urgent one', () => {
    const lines = inboxLines({
      ...NONE,
      todos: [todo('late', 'danger'), todo('soon', 'warn'), todo('plain', 'neutral')],
    });
    const later = new Date(NOW.getTime() + 3_600_000).toISOString();
    const past = new Date(NOW.getTime() - 1).toISOString();
    const shown = shownLines(
      lines,
      [
        { key: 'late', until: later },
        { key: 'soon', until: later },
        { key: 'plain', until: past },
      ],
      NOW,
    );
    expect(shown.map((line) => line.key)).toEqual(['late', 'plain']);
  });

  it('offers only the choices within three days, ahead of now', () => {
    const evening = new Date(2031, 2, 4, 21, 0);
    const labels = laterChoices(evening).map((choice) => choice.label);
    expect(labels).toEqual(['Demain 8 h', 'Dans 2 jours']);
    const morning = new Date(2031, 2, 4, 9, 0);
    expect(laterChoices(morning).map((choice) => choice.label)).toEqual([
      'Ce soir 20 h',
      'Demain 8 h',
      'Dans 2 jours',
    ]);
    for (const choice of laterChoices(morning))
      expect(choice.until.getTime() - morning.getTime()).toBeLessThanOrEqual(3 * 86_400_000);
  });
});

describe('« À toi » cut for the eye (avis d’agence, 21/12)', () => {
  const keys = (lines: readonly { key: string }[]): string[] => lines.map((line) => line.key);

  it('puts one thing in large, folds the rest, the paperwork apart (« ok maquette », 23/12)', () => {
    const { lead, urgent, more, chores } = inboxFold(
      inboxLines({
        ...NONE,
        todos: [
          todo('vat', 'warn'),
          todo('reports-gaps', 'warn'),
          todo('copy-a', 'warn'),
          todo('share', 'neutral'),
          todo('reports-plain', 'neutral'),
        ],
      }),
    );
    expect(lead?.key).toBe('reports-gaps');
    expect(urgent).toEqual([]);
    expect(keys(more)).toEqual(['copy-a', 'reports-plain']);
    expect(keys(chores)).toEqual(['vat', 'share']);
  });

  it('never takes a failed backup or sales left out of the figure for paperwork (Design, 21/12)', () => {
    const { lead, more, chores } = inboxFold(
      inboxLines({
        ...NONE,
        todos: [todo('sales-quarantine-0', 'warn'), todo('backup', 'warn'), todo('vat', 'warn')],
      }),
    );
    expect(lead?.key).toBe('sales-quarantine-0');
    expect(keys(more)).toEqual(['backup']);
    expect(keys(chores)).toEqual(['vat']);
  });

  it('never makes the paperwork the first thing to do', () => {
    const { lead, chores } = inboxFold(inboxLines({ ...NONE, todos: [todo('vat', 'warn')] }));
    expect(lead).toBeNull();
    expect(foldWords(chores, true)).toBe('1 chose à voir, avant ce soir');
  });

  it('says what the fold holds and whether it presses', () => {
    const of = (...tones: ('warn' | 'neutral')[]) =>
      inboxLines({ ...NONE, todos: tones.map((tone, i) => todo(`copy-${String(i)}`, tone)) });
    expect(foldWords(of('warn'), false)).toBe('Une autre, avant ce soir');
    expect(foldWords(of('neutral', 'neutral'), false)).toBe('2 autres, rien ne presse');
    expect(foldWords(of('warn', 'neutral', 'neutral'), false)).toBe('3 autres, dont 1 avant ce soir');
  });

  it('never folds an urgent line, paperwork or not, however many there are', () => {
    const { lead, urgent, more, chores } = inboxFold(
      inboxLines({
        ...NONE,
        fans: [fan('1', 'bad', 3), fan('2', 'bad', 4), fan('3', 'warn', 5)],
        todos: [todo('paper-0', 'danger'), todo('reports-gaps', 'warn'), todo('copy-a', 'warn')],
      }),
    );
    expect(lead?.level).toBe('urgent');
    expect(urgent).toHaveLength(3);
    expect(keys(lead === null ? [] : [lead, ...urgent])).toContain('paper-0');
    expect(keys(more)).toEqual(['reports-gaps', 'copy-a']);
    expect(chores).toEqual([]);
  });
});
