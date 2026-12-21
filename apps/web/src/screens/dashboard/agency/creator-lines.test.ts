import { CreatorTodoSchema, type CreatorOverview, type CreatorSummary } from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import { creatorLinesOf, lyahSummaryOf, type CreatorLine } from './creator-lines';
import { AGENCY_WEEK } from './fixture';

const card = (
  creatorId: CreatorOverview['creatorId'],
  over: Partial<CreatorOverview> = {},
): CreatorOverview => ({
  creatorId,
  mode: 'auto',
  pausedUntil: null,
  globalStop: false,
  hoursNow: null,
  resumesAs: 'copilot',
  hasActivePersona: true,
  expiredSessions: [],
  revealSession: 'valid',
  agentStatus: 'auto',
  sales: null,
  onShift: null,
  requests: null,
  ...over,
});

describe('the creators’ table of the owner’s Dashboard', () => {
  const ids = AGENCY_WEEK.byCreator.map((one) => one.creatorId);
  const first = ids[0] ?? '';
  const summaries: CreatorSummary[] = AGENCY_WEEK.creators.map((one) => ({
    id: one.creatorId,
    displayName: one.name,
    timezone: 'Europe/Paris',
  }));

  it('gives each creator her revenue, Lyah’s word and what waits on her side', () => {
    const todo = (n: number) =>
      CreatorTodoSchema.parse({
        id: `todo-demo-${String(n)}`,
        kind: 'minor',
        tone: 'warn',
        title: `fan_demo_${String(n)}`,
        why: 'Un fan attend.',
        at: '2026-11-06T11:00:00.000Z',
        waitingMinutes: 10,
        conversationId: `00000000-0000-4000-8000-00000000c00${String(n)}`,
        fanId: `00000000-0000-4000-8000-00000000d00${String(n)}`,
        creatorId: first,
        creatorName: 'Créatrice démo',
      });
    const todos = [todo(1), todo(2)];
    const lines = creatorLinesOf({
      insights: AGENCY_WEEK,
      overview: ids.map((id) => card(id)),
      creators: summaries,
      todos,
      now: new Date('2026-11-06T12:00:00Z'),
    });
    expect(lines.map((line) => line.creatorId)).toEqual(ids);
    expect(lines[0]?.lyah).toEqual({ text: 'Active · Automatique', tone: 'ok' });
    expect(lines[0]?.waiting).toBe(2);
    // Fans wait for an answer beside the lines to handle: the larger count, never « 0 » (audit des dashboards, 21/12).
    const waited = creatorLinesOf({
      insights: AGENCY_WEEK,
      overview: undefined,
      creators: summaries,
      todos,
      unanswered: () => 20,
      now: new Date('2026-11-06T12:00:00Z'),
    });
    expect(waited.map((line) => line.waiting)).toEqual(ids.map(() => 20));
    expect(lines[0]?.objective).toBeNull();
  });

  it('says nothing of Lyah nor of what waits when they are not read', () => {
    const lines = creatorLinesOf({
      insights: AGENCY_WEEK,
      overview: undefined,
      creators: summaries,
      todos: undefined,
      now: new Date(),
    });
    expect(lines.every((line) => line.lyah === null && line.waiting === null)).toBe(true);
  });
});

describe('Lyah’s word in the header', () => {
  const line = (text: string, tone: 'ok' | 'warn'): CreatorLine => ({
    creatorId: text,
    name: text,
    tint: null,
    revenueMinor: 0,
    previousRevenueMinor: 0,
    objective: null,
    lyah: { text, tone },
    waiting: null,
  });

  it('says the one word when she does the same for all, else for how many she answers, the gravest dot', () => {
    expect(lyahSummaryOf([line('Active · Automatique', 'ok'), line('Active · Automatique', 'ok')])).toEqual({
      text: 'Active · Automatique',
      tone: 'ok',
    });
    expect(
      lyahSummaryOf([line('Active · Automatique', 'ok'), line('En attente de sa persona', 'warn')]),
    ).toEqual({
      text: 'active pour 1 sur 2',
      tone: 'warn',
    });
    expect(
      lyahSummaryOf([line('En attente de scripts', 'warn'), line('En attente de sa persona', 'warn')]),
    ).toEqual({ text: 'En attente', tone: 'warn' });
    expect(lyahSummaryOf([line('Coupée', 'warn'), line('En attente de sa persona', 'warn')])).toEqual({
      text: 'Inactive',
      tone: 'warn',
    });
    expect(lyahSummaryOf([])).toBeNull();
  });
});
