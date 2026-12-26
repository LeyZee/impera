import { AiSimulatorSchema } from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import { aiForecast, type ForecastRow } from '../forecast';
import { aiSimulator, chattingTokens, type SimulatorInput } from '../simulator';

// Invented prices and tokens: none is a figure of the agency.
const CHEAP = { provider: 'p1', model: 'cheap', label: 'Modèle léger', input: 1, output: 2 };
const DEAR = { provider: 'p2', model: 'dear', label: 'Modèle cher', input: 10, output: 20 };

function input(overrides: Partial<SimulatorInput> = {}): SimulatorInput {
  return {
    tokens: { inputTokens: 1_000_000, outputTokens: 500_000, conversationDays: 10 },
    models: [CHEAP, DEAR],
    current: { provider: 'p1', model: 'cheap' },
    usdPerEur: 2,
    forecast: null,
    ...overrides,
  };
}

describe('aiSimulator', () => {
  it('is null while no chatting conversation-day was read', () => {
    expect(
      aiSimulator(input({ tokens: { inputTokens: 0, outputTokens: 0, conversationDays: 0 } })),
    ).toBeNull();
  });

  it('prices the same tokens at each model, per conversation-day, dearest first, and marks today’s', () => {
    const simulator = aiSimulator(input());
    expect(AiSimulatorSchema.parse(simulator)).toEqual(simulator);
    // cheap: (1 M × 1 + 0.5 M × 2) / 1 M = 2 USD = 1 € over 10 conversation-days.
    expect(simulator?.models.map((m) => [m.model, m.current, m.eurPerConversationDay])).toEqual([
      ['dear', false, 1],
      ['cheap', true, 0.1],
    ]);
    expect(simulator?.perCreatorMonthEur).toEqual({ media: 0, telegram: 0, instagram: 0 });
  });

  it('shares next month’s realistic of each other line among the creators', () => {
    const HER = '00000000-0000-4000-8000-000000000001';
    const OTHER = '00000000-0000-4000-8000-000000000002';
    const days = Array.from({ length: 14 }, (_, i) =>
      new Date(Date.parse('2026-11-21T00:00:00Z') + (i - 14) * 86_400_000).toISOString().slice(0, 10),
    );
    const rows: ForecastRow[] = days.flatMap((day) => [
      { day, line: 'chatting', creatorId: HER, usd: 2, conversations: 4, inputTokens: 0, outputTokens: 0 },
      { day, line: 'chatting', creatorId: OTHER, usd: 2, conversations: 4, inputTokens: 0, outputTokens: 0 },
      { day, line: 'telegram', creatorId: HER, usd: 2, conversations: 0, inputTokens: 0, outputTokens: 0 },
    ]);
    const forecast = aiForecast({
      rows,
      sales: [],
      creatorNames: new Map([
        [HER, 'Créatrice A'],
        [OTHER, 'Créatrice B'],
      ]),
      today: '2026-11-21',
      usdPerEur: 2,
      capEur: 20,
    });
    const telegram = forecast?.lines.find((line) => line.line === 'telegram')?.nextMonth.realistic ?? 0;
    expect(telegram).toBeGreaterThan(0);
    const simulator = aiSimulator(input({ forecast }));
    expect(simulator?.perCreatorMonthEur.telegram).toBeCloseTo(telegram / (forecast?.creators.length ?? 1));
    expect(simulator?.perCreatorMonthEur.media).toBe(0);
  });
});

describe('chattingTokens', () => {
  it('sums the chatting of the fourteen full days before today, nothing else', () => {
    const row = (day: string, line: ForecastRow['line'], conversations: number): ForecastRow => ({
      day,
      line,
      creatorId: null,
      usd: 1,
      conversations,
      inputTokens: 100,
      outputTokens: 10,
    });
    expect(
      chattingTokens(
        [
          row('2026-11-20', 'chatting', 3),
          row('2026-11-07', 'chatting', 2),
          // Fifteen days back, today, another line: left out.
          row('2026-11-06', 'chatting', 5),
          row('2026-11-21', 'chatting', 5),
          row('2026-11-20', 'telegram', 0),
        ],
        '2026-11-21',
      ),
    ).toEqual({ inputTokens: 200, outputTokens: 20, conversationDays: 5 });
  });
});
