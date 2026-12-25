import { CreatorIdSchema, LyahOverviewSchema, newId } from '@impera/contracts';
import { startOfLocalDay } from '@impera/llm';
import { describe, expect, it } from 'vitest';

import {
  lyahHourStarts,
  lyahNightStarts,
  lyahOverview,
  lyahPeriodWindow,
  type LyahOverviewFacts,
} from '../lyah-overview';

const zone = 'Europe/Paris';
const now = new Date('2026-12-06T22:30:00Z');
// Invented figures (CLAUDE.md § 8 bis).
const facts = (over: Partial<LyahOverviewFacts> = {}): LyahOverviewFacts => ({
  name: 'Nora',
  period: {
    conversations: 4,
    salesEurMinor: 2_000,
    salesUsdMinor: 0,
    sales: 1,
    fansWaiting: 0,
    aiCostMicroUsd: 1_100_000,
  },
  nights: [],
  soldHours: [],
  handoffs: [],
  team: {
    ai: { conversations: 4, salesEurMinor: 2_000, salesUsdMinor: 0 },
    human: { conversations: 2, salesEurMinor: 500, salesUsdMinor: 0 },
  },
  hours: [],
  talks: [],
  ...over,
});

function overview(
  period: 'night' | 'week' | 'month',
  creators: Parameters<typeof lyahOverview>[0]['creators'],
) {
  const nightStarts = lyahNightStarts(now, period, zone, startOfLocalDay);
  return lyahOverview({
    now,
    period,
    window: lyahPeriodWindow(nightStarts, period, now),
    nightStarts,
    hourStarts: lyahHourStarts(now),
    creators,
    usdRate: null,
    usdPerEur: 1.1,
    budgetState: 'ok',
  });
}

describe('lyahNightStarts', () => {
  it('gives 14 nights at 18:00, the one in progress last, across the clock change', () => {
    const starts = lyahNightStarts(now, 'night', zone, startOfLocalDay);
    expect(starts).toHaveLength(14);
    expect(starts.at(-1)?.toISOString()).toBe('2026-12-06T17:00:00.000Z');
    expect(starts[0]?.toISOString()).toBe('2026-11-23T17:00:00.000Z');
    const spring = lyahNightStarts(new Date('2026-03-31T20:00:00Z'), 'night', zone, startOfLocalDay);
    expect(spring.at(-1)?.toISOString()).toBe('2026-03-31T16:00:00.000Z');
    expect(spring[0]?.toISOString()).toBe('2026-03-18T17:00:00.000Z');
  });

  it('gives 30 nights on the month, and the week starts 6 nights before tonight', () => {
    expect(lyahNightStarts(now, 'month', zone, startOfLocalDay)).toHaveLength(30);
    const week = lyahNightStarts(now, 'week', zone, startOfLocalDay);
    expect(lyahPeriodWindow(week, 'week', now).from.toISOString()).toBe('2026-11-30T17:00:00.000Z');
  });
});

describe('lyahOverview', () => {
  it('gives the night in progress hour by hour, quiet hours at zero, nothing from before it', () => {
    const at = (iso: string, salesEurMinor: number) => ({
      from: new Date(iso),
      salesEurMinor,
      salesUsdMinor: 0,
    });
    const view = overview('night', [
      {
        ...facts({ soldHours: [at('2026-12-06T16:00:00Z', 900), at('2026-12-06T18:00:00Z', 500)] }),
        creatorId: newId(CreatorIdSchema),
        agentStatus: null,
      },
      {
        ...facts({ soldHours: [at('2026-12-06T18:00:00Z', 200)] }),
        creatorId: newId(CreatorIdSchema),
        agentStatus: null,
      },
    ]);
    expect(view.tonight[0]).toEqual({ from: '2026-12-06T17:00:00.000Z', salesMinor: 0 });
    expect(view.tonight[1]?.salesMinor).toBe(700);
    expect(view.tonight.reduce((sum, hour) => sum + hour.salesMinor, 0)).toBe(700);
    expect(view.summary.sales).toBe(2);
  });

  it('sums the nights, the causes, the sides and the hours of every creator', () => {
    const tonight = new Date('2026-12-06T17:00:00Z');
    const hour = new Date('2026-12-06T21:00:00Z');
    const nora = facts({
      nights: [
        { from: tonight, salesEurMinor: 1_000, salesUsdMinor: 0, aiCostMicroUsd: 1_100_000, capHit: false },
      ],
      handoffs: [{ cause: 'meeting', count: 1 }],
      hours: [{ from: hour, calls: 3, failed: 1, fallback: 0 }],
    });
    const lina = facts({
      name: 'Lina',
      period: {
        conversations: 1,
        salesEurMinor: 9_000,
        salesUsdMinor: 0,
        sales: 1,
        fansWaiting: 2,
        aiCostMicroUsd: 0,
      },
      nights: [{ from: tonight, salesEurMinor: 500, salesUsdMinor: 0, aiCostMicroUsd: 0, capHit: true }],
      handoffs: [
        { cause: 'meeting', count: 2 },
        { cause: 'budget', count: 1 },
      ],
      hours: [{ from: hour, calls: 2, failed: 0, fallback: 2 }],
    });
    const answer = overview('night', [
      { ...nora, creatorId: newId(CreatorIdSchema), agentStatus: 'auto' },
      { ...lina, creatorId: newId(CreatorIdSchema), agentStatus: 'auto' },
    ]);
    expect(LyahOverviewSchema.parse(answer)).toEqual(answer);
    expect(answer.nights.at(-1)).toEqual({
      from: tonight.toISOString(),
      salesMinor: 1_500,
      aiCostMinor: 100,
      capHit: true,
    });
    expect(answer.nights[0]).toMatchObject({ salesMinor: 0, aiCostMinor: 0, capHit: false });
    expect(answer.handoffs).toEqual([
      { cause: 'meeting', count: 3 },
      { cause: 'budget', count: 1 },
    ]);
    expect(answer.creators.map((line) => line.name)).toEqual(['Lina', 'Nora']);
    expect(answer.creators[0]?.salesPerAiEuro).toBeNull();
    expect(answer.team).toEqual({
      ai: { conversations: 8, salesMinor: 4_000 },
      human: { conversations: 4, salesMinor: 1_000 },
    });
    expect(answer.health.find((one) => one.from === hour.toISOString())).toEqual({
      from: hour.toISOString(),
      calls: 5,
      failed: 1,
      fallback: 2,
    });
    expect(answer.summary.state).toBe('warn');
  });

  it('speaks of the period in its sentence', () => {
    const answer = overview('week', [{ ...facts(), creatorId: newId(CreatorIdSchema), agentStatus: null }]);
    expect(answer.summary.headline.replace(/[\u00a0\u202f]/gu, ' ')).toBe(
      'Lyah va bien : 20 € vendus ces 7 nuits pour 1,00 € d’IA.',
    );
    expect(answer.nights).toHaveLength(14);
  });

  it('counts who answers the fans of the period, her agent stopped making them nobody’s', () => {
    const talks = [
      { state: 'idle', mode: 'auto', held: false, entrusted: true, ageMuted: false, count: 3 },
      {
        state: 'awaiting_approval',
        mode: 'copilot',
        held: false,
        entrusted: true,
        ageMuted: false,
        count: 2,
      },
      { state: 'human', mode: 'auto', held: true, entrusted: true, ageMuted: false, count: 1 },
      { state: 'human', mode: 'auto', held: false, entrusted: true, ageMuted: false, count: 4 },
      { state: 'idle', mode: 'auto', held: false, entrusted: true, ageMuted: true, count: 1 },
    ] as const;
    const running = overview('night', [
      { ...facts({ talks }), creatorId: newId(CreatorIdSchema), agentStatus: 'auto' },
    ]);
    expect(running.responders).toEqual({ lyah: 3, lyah_proposes: 2, chatter: 1, nobody: 5 });
    const stopped = overview('night', [
      { ...facts({ talks }), creatorId: newId(CreatorIdSchema), agentStatus: 'stopped' },
    ]);
    expect(stopped.responders).toEqual({ lyah: 0, lyah_proposes: 0, chatter: 1, nobody: 10 });
  });
});
