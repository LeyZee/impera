import type { LlmFailure, LlmGateway, ReviewInput, ReviewOutput } from '@impera/llm';
import { describe, expect, it } from 'vitest';

import { BRIEF, fakeGateway, type GatewaySeen } from '../../../../__tests__/support/llm';
import { DEFAULT_GUARD_SETTINGS } from '../../domain/guards';
import { composeTurn, type ComposerPersona, type ComposeTurnInput } from '../compose';
import { reviewHint } from '../compose-review';

/** The reviewer before sending and the phase told to the voice (ADR 0179). Invented persona and messages only. */

const NOW = new Date('2026-12-04T20:00:00Z');

const PERSONA: ComposerPersona = {
  creatorName: 'Lina',
  personaSheet: 'Fiche de démonstration : Lina, inventée.',
  guardSettings: DEFAULT_GUARD_SETTINGS,
  playsJealous: false,
  spokenLanguages: ['french'],
  languageExamples: {},
};

const INPUT: ComposeTurnInput = {
  history: [{ from: 'fan', text: 'grosse journée au boulot', at: NOW }],
  fanText: 'grosse journée au boulot',
  media: [],
  fanNotes: '',
  situation: {
    now: NOW,
    timeZone: 'Europe/Paris',
    relationshipStartedAt: new Date('2026-11-20T10:00:00Z'),
    spentCents: 0,
  },
  trace: { creatorId: 'creator-demo', conversationId: 'conversation-demo', draftId: 'draft-demo' },
  random: () => 0,
};

const META = {
  provider: 'xai',
  model: 'grok-4.3',
  promptVersion: '1.0.0',
  promptHash: 'reviewer-v1',
  isFallback: false,
  latencyMs: 800,
  costUsd: 0.004,
} as const;

function withReviewer(
  gateway: LlmGateway,
  answer: ReviewOutput | LlmFailure,
  read: ReviewInput[],
): LlmGateway {
  return {
    ...gateway,
    review: (input) => {
      read.push(input);
      return Promise.resolve(
        'verdict' in answer
          ? { ok: true, value: { output: answer, meta: META } }
          : { ok: false, error: answer },
      );
    },
  };
}

async function turn(
  review: ReviewOutput | LlmFailure | undefined,
  bubbles = ['ah raconte, il s’est passé quoi'],
) {
  const seen: GatewaySeen = { voiceCalls: 0, traces: [], voiceInputs: [], brainInputs: [] };
  const read: ReviewInput[] = [];
  const base = fakeGateway({ brief: BRIEF, voice: { bubbles } }, seen);
  const gateway = review === undefined ? base : withReviewer(base, review, read);
  const composed = await composeTurn(gateway, PERSONA, INPUT);
  return { composed, seen, read };
}

describe('reviewer before sending (ADR 0179 § 2)', () => {
  it('off: nothing read twice, one voice call', async () => {
    const { composed, seen } = await turn(undefined);
    expect(seen.voiceCalls).toBe(1);
    expect(composed.review).toBeUndefined();
    expect(composed.rewritten).toBeUndefined();
  });

  it('send: her answer leaves as written, the review counted in the cost and the time', async () => {
    const off = await turn(undefined);
    const { composed, seen, read } = await turn({ verdict: 'send', problems: [] });
    expect(seen.voiceCalls).toBe(1);
    expect(read).toHaveLength(1);
    expect(read[0]?.bubbles).toEqual(composed.bubbles);
    expect(composed.review?.verdict).toBe('send');
    expect(composed.costUsd).toBeCloseTo(off.composed.costUsd + META.costUsd);
    expect(composed.latencyMs).toBe(off.composed.latencyMs + META.latencyMs);
  });

  it('rewrite: the voice writes once more, told why in the code’s words, and is not read again', async () => {
    const { composed, seen, read } = await turn({ verdict: 'rewrite', problems: ['repetition'] });
    expect(seen.voiceCalls).toBe(2);
    expect(read).toHaveLength(1);
    expect(seen.voiceInputs?.[1]?.brief.toneHints).toContain(reviewHint(['repetition']));
    expect(composed.rewritten).toBe(true);
    expect(composed.retried).toBeUndefined();
  });

  it('a failed review never holds her answer back', async () => {
    const { composed, seen } = await turn({ code: 'all_models_failed', attempts: [] });
    expect(seen.voiceCalls).toBe(1);
    expect(composed.review?.verdict).toBe('failed');
    expect(composed.isBlocked).toBe(false);
  });

  it('an answer the guards already send back is not reviewed: one rewrite at most', async () => {
    const { seen, read } = await turn({ verdict: 'rewrite', problems: ['repetition'] }, ['.']);
    expect(read).toHaveLength(0);
    expect(seen.voiceCalls).toBe(2);
  });
});

describe('phase told to the voice (ADR 0179 § 1)', () => {
  it('getting to know him is the relation: no phase said', async () => {
    const { seen } = await turn(undefined);
    expect(seen.voiceInputs?.[0]?.phase).toBeUndefined();
  });
});
