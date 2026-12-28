import { AsyncLocalStorage } from 'node:async_hooks';

import { UNBILLED_OUTCOMES, UNKNOWN_CALL_COST_USD, type LlmCallLog, type LlmCallRecord } from '@impera/llm';

/** What a call cost, counted as the gateway's cap counts it: a billed call with no price is a dear one. */
function billedUsd(record: LlmCallRecord): number {
  if (record.costUsd !== undefined) return record.costUsd;
  return UNBILLED_OUTCOMES.has(record.outcome) ? 0 : UNKNOWN_CALL_COST_USD;
}

export interface CostMeter {
  /** The journal to give the gateway: every call still goes to `log`, and to the work that made it. */
  readonly log: LlmCallLog;
  /** Total for this pass, including calls outside a measured conversation and across midnight. */
  readonly spentEur: () => number;
  /** Runs `work` and says what its own calls cost, in euros, whatever else runs at the same time. */
  measure<T>(work: () => Promise<T>): Promise<{ readonly value: T; readonly costEur: number }>;
}

/**
 * Tells apart the cost of conversations played at once on one gateway: each call is counted to the work whose
 * async context made it.
 */
export function createCostMeter(log: LlmCallLog, usdPerEur: number): CostMeter {
  const current = new AsyncLocalStorage<{ usd: number }>();
  let spentUsd = 0;
  return {
    log: {
      append(record) {
        log.append(record);
        const costUsd = billedUsd(record);
        spentUsd += costUsd;
        const tally = current.getStore();
        if (tally !== undefined) tally.usd += costUsd;
      },
      since: (from) => log.since(from),
    },
    spentEur: () => spentUsd / usdPerEur,
    async measure(work) {
      const tally = { usd: 0 };
      const value = await current.run(tally, work);
      return { value, costEur: tally.usd / usdPerEur };
    },
  };
}
