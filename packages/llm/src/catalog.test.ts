import type { LanguageModelUsage } from 'ai';
import { describe, expect, it } from 'vitest';

import { costUsd, findModel } from './catalog';
import { DEFAULT_LLM_CONFIG } from './config';

const usage = (inputTokens: number, outputTokens: number, cacheReadTokens = 0): LanguageModelUsage => ({
  inputTokens,
  outputTokens,
  totalTokens: inputTokens + outputTokens,
  inputTokenDetails: { noCacheTokens: inputTokens - cacheReadTokens, cacheReadTokens, cacheWriteTokens: 0 },
  outputTokenDetails: { textTokens: outputTokens, reasoningTokens: 0 },
});

const at = new Date('2026-12-24T12:00:00Z');

describe('prices of the catalog', () => {
  it('knows a price for every model a role writes or falls back with: the daily cap never counts a guess', () => {
    for (const role of Object.values(DEFAULT_LLM_CONFIG.roles)) {
      expect(findModel(role)?.pricing, role.model).toBeDefined();
      if (role.fallback !== undefined)
        expect(findModel(role.fallback)?.pricing, role.fallback.model).toBeDefined();
    }
  });

  it('bills a short Grok request at the standard rates, cached input apart', () => {
    const grok = { provider: 'xai', model: 'grok-4.7' } as const;
    expect(costUsd(grok, usage(100_000, 100_000), { at })).toBeCloseTo(0.8, 6);
    expect(costUsd(grok, usage(100_000, 0, 100_000), { at })).toBeCloseTo(0.05, 6);
  });

  it('bills every token of a Grok request at the long rates once its prompt reaches 200 000 tokens', () => {
    const grok = { provider: 'xai', model: 'grok-4.7' } as const;
    expect(costUsd(grok, usage(199_999, 1_000), { at })).toBeCloseTo((199_999 * 2 + 1_000 * 6) / 1e6, 6);
    expect(costUsd(grok, usage(200_000, 1_000), { at })).toBeCloseTo((200_000 * 4 + 1_000 * 12) / 1e6, 6);
  });

  it('gives no cost for a model without a price', () => {
    expect(costUsd({ provider: 'venice', model: 'unknown' }, usage(10, 10), { at })).toBeUndefined();
  });

  it('takes what xAI says it billed over the price of its tokens', () => {
    const grok = { provider: 'xai', model: 'grok-4.7' } as const;
    const providerMetadata = { xai: { costInUsdTicks: 60_000_000 } };
    expect(costUsd(grok, usage(1_000, 1_000), { at, providerMetadata })).toBeCloseTo(0.006, 10);
  });

  it('keeps the price of the tokens when xAI gives no amount, or another provider gives one', () => {
    const grok = { provider: 'xai', model: 'grok-4.7' } as const;
    const gemini = { provider: 'google', model: 'gemini-3.8-flash' } as const;
    const zero = { xai: { costInUsdTicks: 0 } };
    expect(costUsd(grok, usage(1_000, 1_000), { at, providerMetadata: zero })).toBeCloseTo(0.008, 8);
    const foreign = { xai: { costInUsdTicks: 37_756_000 } };
    expect(costUsd(gemini, usage(1_000, 1_000), { at, providerMetadata: foreign })).toBeCloseTo(0.0045, 8);
  });

  it('takes an announced price from its date on, never before', () => {
    const gemini = { provider: 'google', model: 'gemini-3.8-flash' } as const;
    const tokens = usage(1_000_000, 1_000_000);
    expect(costUsd(gemini, tokens, { at: new Date('2026-12-31T23:59:59Z') })).toBeCloseTo(4.5, 6);
    expect(costUsd(gemini, tokens, { at: new Date('2027-01-01T00:00:00Z') })).toBeCloseTo(9, 6);
  });

  it('does not believe an amount far under the price of the tokens: the daily cap would count too little', () => {
    const grok = { provider: 'xai', model: 'grok-4.7' } as const;
    const providerMetadata = { xai: { costInUsdTicks: 1_000 } };
    expect(costUsd(grok, usage(1_000, 1_000), { at, providerMetadata })).toBeCloseTo(0.008, 8);
  });
});
