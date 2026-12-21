import { CreatorIdSchema, CreatorTodoSchema, type CreatorTodo } from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import {
  hidesToday,
  inboxFold,
  inboxGroups,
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

const NONE: InboxSources = { todos: [], fans: [], messages: 0, decisions: { count: 0, endsSoon: false } };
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
    expect(summary?.kind === 'fans' && summary.oldest.id).toBe('3');
  });

  it('puts urgent first, then today, then later, each in its source order', () => {
    const lines = inboxLines({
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
    expect(inboxGroups(lines).map((group) => group.level)).toEqual(['urgent', 'today', 'later']);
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
  it('shows three lines first, folds the rest, and puts the paperwork apart', () => {
    const lines = inboxLines({
      ...NONE,
      todos: [
        todo('reports-gaps', 'warn'),
        todo('vat', 'warn'),
        todo('copy-a', 'warn'),
        todo('share', 'neutral'),
        todo('reports-plain', 'neutral'),
        todo('late-1', 'warn'),
        todo('copy-b', 'neutral'),
      ],
    });
    const { first, more, chores } = inboxFold(lines);
    expect(first.map((line) => line.key)).toEqual(['reports-gaps', 'copy-a', 'late-1']);
    expect(more.map((line) => line.key)).toEqual(['reports-plain', 'copy-b']);
    expect(chores.map((line) => line.key)).toEqual(['vat', 'share']);
  });

  it('never takes a failed backup or sales left out of the figure for paperwork (Design, 21/12)', () => {
    const lines = inboxLines({
      ...NONE,
      todos: [todo('sales-quarantine-0', 'warn'), todo('backup', 'warn'), todo('vat', 'warn')],
    });
    const { first, chores } = inboxFold(lines);
    expect(first.map((line) => line.key)).toEqual(['sales-quarantine-0', 'backup']);
    expect(chores.map((line) => line.key)).toEqual(['vat']);
  });

  it('shows the one line left over instead of folding it alone', () => {
    const lines = inboxLines({
      ...NONE,
      todos: ['late-1', 'late-2', 'copy-a', 'copy-b'].map((key) => todo(key, 'warn')),
    });
    const { first, more } = inboxFold(lines);
    expect(first).toHaveLength(4);
    expect(more).toEqual([]);
  });

  it('says whether a fold hides a line due today', () => {
    const of = (tone: 'warn' | 'neutral') => inboxLines({ ...NONE, todos: [todo('vat', tone)] });
    expect(hidesToday(of('warn'))).toBe(true);
    expect(hidesToday(of('neutral'))).toBe(false);
  });

  it('never folds an urgent line, paperwork or not, however many there are', () => {
    const lines = inboxLines({
      ...NONE,
      fans: [fan('1', 'bad', 3), fan('2', 'bad', 4), fan('3', 'warn', 5)],
      todos: [todo('paper-0', 'danger'), todo('reports-gaps', 'warn'), todo('copy-a', 'warn')],
    });
    const { first, more, chores } = inboxFold(lines);
    expect(first.every((line) => line.level === 'urgent')).toBe(true);
    expect(first).toHaveLength(4);
    expect(first.some((line) => line.key === 'paper-0')).toBe(true);
    expect(more.map((line) => line.key)).toEqual(['reports-gaps', 'copy-a']);
    expect(chores).toEqual([]);
  });
});
