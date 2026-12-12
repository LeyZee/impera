import type { LlmCallRecord } from '@impera/llm';
import { describe, expect, it } from 'vitest';

import { callErrorLines } from '../call-errors';

const at = new Date('2026-12-10T23:41:00.000Z');
const record = (outcome: LlmCallRecord['outcome'], errorMessage?: string): LlmCallRecord => ({
  at,
  role: 'brain',
  provider: 'xai',
  model: 'grok-test',
  promptHash: 'h',
  outcome,
  latencyMs: 10,
  isFallback: false,
  ...(errorMessage !== undefined && { errorMessage }),
});

describe('the failed calls of a run', () => {
  it('groups them by model and outcome, with the first message and a masked key', () => {
    expect(
      callErrorLines([
        record('ok'),
        record('error', 'Your team has no credits left for key xai-abcdefghijklmnopqrstuvwxyz0123'),
        record('error', 'another message'),
        record('missing_key'),
      ]),
    ).toEqual(['xai/grok-test error ×2 : Your team has no credits left for key …']);
  });

  it('says nothing when every call answered', () => {
    expect(callErrorLines([record('ok')])).toEqual([]);
  });
});
