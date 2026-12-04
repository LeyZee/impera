import { APICallError } from 'ai';
import { MockLanguageModelV4 } from 'ai/test';
import { describe, expect, it } from 'vitest';

import { budgetStatus } from './budget';
import { createInMemoryCallLog, createPersistentCallLog, type LlmCallRecord } from './call-log';
import { DEFAULT_LLM_CONFIG, type ModelRef } from './config';
import { createLlmGateway, type VoiceInput } from './gateway';

/**
 * What the daily cap counts when things go wrong (grande recette 04/12): a provider that cannot be reached bills
 * nothing, an answer without usage counts the prudent estimate, and a reload in flight forgets no call.
 */

const USAGE = {
  inputTokens: { total: 1_000, noCache: 1_000, cacheRead: 0, cacheWrite: 0 },
  outputTokens: { total: 100, text: 100, reasoning: 0 },
};
const NO_USAGE = {
  inputTokens: { total: undefined, noCache: undefined, cacheRead: undefined, cacheWrite: undefined },
  outputTokens: { total: undefined, text: undefined, reasoning: undefined },
};
const BUBBLES = JSON.stringify({ bubbles: ['Coucou toi'] });

const INPUT: VoiceInput = {
  creatorName: 'Inventée',
  personaSheet: 'identity:\n  first_name: Inventée',
  fanNotes: '',
  history: [{ from: 'fan', text: 'Salut' }],
  brief: {
    intent: 'small_talk',
    sentiment: 'positive',
    factsProposed: [],
    kycMissing: [],
    risks: [],
    action: 'reply',
    replyBrief: 'Répondre.',
    toneHints: [],
  },
};

/** What `fetch` throws on a failed connection: the SDK wraps it, no status, retryable; `code` says which failure. */
const networkFails = (code: string): MockLanguageModelV4 =>
  new MockLanguageModelV4({
    doGenerate: () =>
      Promise.reject(
        new APICallError({
          message: 'Cannot connect to API: fetch failed',
          url: 'https://example.invalid',
          requestBodyValues: {},
          isRetryable: true,
          cause: new TypeError('fetch failed', { cause: Object.assign(new Error(code), { code }) }),
        }),
      ),
  });
const networkDown = (): MockLanguageModelV4 => networkFails('ECONNREFUSED');

const ok = (usage: typeof USAGE | typeof NO_USAGE = USAGE): MockLanguageModelV4 =>
  new MockLanguageModelV4({
    doGenerate: () =>
      Promise.resolve({
        content: [{ type: 'text', text: BUBBLES }],
        finishReason: { unified: 'stop', raw: 'stop' },
        usage,
        warnings: [],
      }),
  });

function setup(models: { xai?: MockLanguageModelV4; mistral?: MockLanguageModelV4 }) {
  const log = createInMemoryCallLog();
  const resolveModel = (ref: ModelRef) =>
    ref.provider === 'xai' ? models.xai : ref.provider === 'mistral' ? models.mistral : undefined;
  const t = { now: Date.parse('2026-12-04T12:00:00Z') };
  const gateway = createLlmGateway({
    config: DEFAULT_LLM_CONFIG,
    credentials: { LLM_XAI_API_KEY: 'k', LLM_MISTRAL_API_KEY: 'k' },
    resolveModel,
    log,
    now: () => new Date((t.now += 10)),
    sleep: () => Promise.resolve(),
  });
  return { gateway, log, at: () => new Date(t.now) };
}

describe('the daily cap when a provider fails', () => {
  it('counts nothing for a provider that cannot be reached, only the fallback that answered', async () => {
    const { gateway, log, at } = setup({ xai: networkDown(), mistral: ok() });
    const result = await gateway.voice(INPUT);
    expect(result.ok && result.value.meta.provider).toBe('mistral');
    const records = log.since(new Date(0));
    expect(records.map((r) => r.outcome)).toEqual(['unavailable', 'unavailable', 'unavailable', 'ok']);
    const realEur = (records.at(-1)?.costUsd ?? 0) / DEFAULT_LLM_CONFIG.dailyBudget.usdPerEur;
    expect(budgetStatus(DEFAULT_LLM_CONFIG.dailyBudget, 25, log, at()).spentEur).toBeCloseTo(realEur, 10);
  });

  it('counts the estimate for a connection cut after the request left: it may have been billed', async () => {
    const { gateway, log, at } = setup({ xai: networkFails('ECONNRESET'), mistral: ok() });
    await gateway.voice(INPUT);
    const records = log.since(new Date(0));
    expect(records.slice(0, 3).map((r) => r.outcome)).toEqual(['error', 'error', 'error']);
    expect(budgetStatus(DEFAULT_LLM_CONFIG.dailyBudget, 25, log, at()).spentEur).toBeGreaterThan(0.1);
  });

  it('counts the prudent estimate for an answer that says no usage, never a free call', async () => {
    const { gateway, log, at } = setup({ xai: ok(NO_USAGE) });
    const result = await gateway.voice(INPUT);
    expect(result.ok).toBe(true);
    const [record] = log.since(new Date(0));
    expect(record?.outcome).toBe('ok');
    expect(record?.costUsd).toBeUndefined();
    expect(budgetStatus(DEFAULT_LLM_CONFIG.dailyBudget, 25, log, at()).spentEur).toBeGreaterThan(0);
  });
});

describe('the persistent journal', () => {
  it('keeps counting a call written while a reload was in flight', async () => {
    const rows: LlmCallRecord[] = [];
    let releaseSelect: (() => void) | undefined;
    let snapshot: LlmCallRecord[] = [];
    let slow = false;
    const store = {
      insert: (record: LlmCallRecord) => {
        rows.push(record);
        return Promise.resolve();
      },
      listSince: () => {
        if (!slow) return Promise.resolve([...rows]);
        // La lecture voit la table telle qu'elle était au début de la requête.
        snapshot = [...rows];
        return new Promise<LlmCallRecord[]>((resolve) => {
          releaseSelect = () => {
            resolve(snapshot);
          };
        });
      },
    };
    const now = new Date('2026-12-04T12:00:00Z');
    const log = await createPersistentCallLog(store, {
      timeZone: 'Europe/Paris',
      onError: () => undefined,
      now: () => now,
    });
    slow = true;
    const reloading = log.refresh();
    log.append({
      at: now,
      role: 'voice',
      provider: 'xai',
      model: 'grok-4.7',
      promptHash: 'h',
      outcome: 'ok',
      latencyMs: 1,
      isFallback: false,
      costUsd: 1,
    });
    await Promise.resolve();
    await Promise.resolve();
    expect(log.since(new Date(0))).toHaveLength(1);
    releaseSelect?.();
    await reloading;
    // In the store now, missing from the reload's read: still counted here until the next reload.
    expect(log.since(new Date(0))).toHaveLength(1);
    slow = false;
    await log.refresh();
    expect(log.since(new Date(0))).toHaveLength(1);
  });
});
