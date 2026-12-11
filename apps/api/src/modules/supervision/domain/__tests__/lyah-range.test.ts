import { CreatorIdSchema } from '@impera/contracts';
import { describe, expect, it } from 'vitest';

import { lyahRange, type LyahRangeFacts } from '../lyah-range';

/* Invented figures (CLAUDE.md, rule 8 bis): two creators, one week. */
const NORA = CreatorIdSchema.parse('0192f3a0-0000-7000-8000-0000000000c1');
const LINA = CreatorIdSchema.parse('0192f3a0-0000-7000-8000-0000000000c2');
const FROM = new Date('2026-11-01T23:00:00.000Z');
const TO = new Date('2026-11-08T23:00:00.000Z');

const facts = (over: Partial<LyahRangeFacts> = {}): LyahRangeFacts => ({
  ai: { conversations: 4, sales: 2, salesEurMinor: 1000, salesUsdMinor: 0 },
  human: { conversations: 3, sales: 1, salesEurMinor: 700, salesUsdMinor: 0 },
  aiCostMicroUsd: 2_000_000,
  ...over,
});

describe('Lyah face à l’équipe over a named range (ADR 0194 § 2, item 6)', () => {
  it('keeps each side apart and counts the AI at the budget’s rate', () => {
    const range = lyahRange({
      from: FROM,
      to: TO,
      creators: [{ ...facts(), creatorId: NORA }],
      usdRate: null,
      usdPerEur: 2,
    });
    expect(range).toEqual({
      from: FROM.toISOString(),
      to: TO.toISOString(),
      creators: [
        {
          creatorId: NORA,
          ai: { conversations: 4, sales: 2, salesEurMinor: 1000 },
          human: { conversations: 3, sales: 1, salesEurMinor: 700 },
          // 2 000 000 µ$ = 2 $ = 200 cents of a dollar, at 2 $ the euro: 100 cents.
          aiCostEurMinor: 100,
        },
      ],
      dollarsUnconverted: false,
    });
  });

  it('converts dollars at the latest rate, and says so when none is known yet', () => {
    const dollars = facts({ human: { conversations: 1, sales: 1, salesEurMinor: 0, salesUsdMinor: 1000 } });
    const converted = lyahRange({
      from: FROM,
      to: TO,
      creators: [{ ...dollars, creatorId: LINA }],
      usdRate: { rateMicros: 500_000, day: '2026-11-06' },
      usdPerEur: 2,
    });
    expect(converted.creators[0]?.human.salesEurMinor).toBe(500);
    expect(converted.dollarsUnconverted).toBe(false);
    const short = lyahRange({
      from: FROM,
      to: TO,
      creators: [{ ...dollars, creatorId: LINA }],
      usdRate: null,
      usdPerEur: 2,
    });
    expect(short.creators[0]?.human.salesEurMinor).toBe(0);
    expect(short.dollarsUnconverted).toBe(true);
  });
});
