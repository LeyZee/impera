import type { CreatorOverview, CreatorSummary } from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import { creatorLinesOf, lastDaysOf, lyahSummaryOf, type CreatorLine } from './creator-lines';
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
  keyAnswers: false,
  revealSession: 'valid',
  agentStatus: 'auto',
  sales: null,
  onShift: null,
  requests: null,
  ...over,
});

describe('the creators’ table of the owner’s Dashboard', () => {
  const ids = AGENCY_WEEK.byCreator.map((one) => one.creatorId);
  const summaries: CreatorSummary[] = AGENCY_WEEK.creators.map((one) => ({
    id: one.creatorId,
    displayName: one.name,
    timezone: 'Europe/Paris',
  }));

  it('gives each creator her revenue, Lyah’s word and what waits on her side', () => {
    const lines = creatorLinesOf({
      insights: AGENCY_WEEK,
      overview: ids.map((id) => card(id)),
      creators: summaries,
      unanswered: () => 20,
      now: new Date('2026-11-06T12:00:00Z'),
    });
    expect(lines.map((line) => line.creatorId)).toEqual(ids);
    expect(lines[0]?.lyah).toEqual({
      text: 'Active · Automatique',
      tone: 'ok',
      kind: 'on',
      does: 'répond seule',
    });
    expect(lines.map((line) => line.waiting)).toEqual(ids.map(() => 20));
    expect(lines[0]?.objective).toBeNull();
  });

  it('says nothing of Lyah nor of what waits when they are not read', () => {
    const lines = creatorLinesOf({
      insights: AGENCY_WEEK,
      overview: undefined,
      creators: summaries,
      unanswered: undefined,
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
    lyah: { text, tone, kind: tone === 'ok' ? 'on' : 'idle', does: text },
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

describe('her last days, drawn on her line', () => {
  it('keeps the last fourteen of the period, a day without a sale at zero', () => {
    const [first] = AGENCY_WEEK.days;
    if (first === undefined) throw new Error('fixture');
    const days = Array.from({ length: 20 }, (_, i) => ({ ...first, day: `2026-10-${String(i + 1)}` }));
    const her = AGENCY_WEEK.creators[0]?.creatorId ?? '';
    expect(lastDaysOf(days, her)).toHaveLength(14);
    expect(lastDaysOf(days, her)[0]?.day).toBe('2026-10-7');
    expect(lastDaysOf(days, 'nobody').every((one) => one.cents === 0)).toBe(true);
  });
});
