import type { LlmGateway, ReviewInput, ReviewProblem, VoiceInput } from '@impera/llm';

/**
 * What the voice reads when the reviewer sends her answer back (ADR 0182 § 2): written by code from the closed list,
 * never by the reviewer, so nothing a fan wrote reaches the voice this way.
 */
const REVIEW_REASONS: Readonly<Record<ReviewProblem, string>> = {
  contradiction: 'elle y contredisait ce qu’elle lui a déjà dit ou sa fiche',
  repetition: 'elle y redisait ce qu’elle lui a déjà écrit',
  promise_on_media: 'elle y promettait ou décrivait ce que l’envoi ne contient pas',
  ignores_him: 'elle y passait à côté de ce qu’il vient d’écrire',
  interrogation: 'elle y enchaînait les questions sur lui',
  not_her_voice: 'elle n’y sonnait pas comme elle',
  unasked_sale: 'elle y parlait d’argent sans que la consigne le demande',
};

export function reviewHint(problems: readonly ReviewProblem[]): string {
  const reasons = [...new Set(problems)].map((problem) => REVIEW_REASONS[problem]);
  return `sa première réponse a été relue et refusée (${reasons.join(', ')}) : réécris-la autrement`;
}

/** The reviewer's reading of a first answer, as the turn keeps it. */
export interface ReviewOutcome {
  /** `send`, `rewrite`, or `failed`: the reviewer did not answer, and her answer went as the guards let it. */
  readonly verdict: 'send' | 'rewrite' | 'failed';
  readonly problems: readonly ReviewProblem[];
  readonly costUsd: number;
  readonly latencyMs: number;
}

/**
 * Her first answer read by the reviewer, when it is on (`gateway.review`). Never in the way of an answer: a failure
 * (timeout, budget, unreadable verdict) lets it go as the guards let it, since the hard rules are the code's.
 */
export async function reviewAnswer(
  gateway: LlmGateway,
  voiceInput: VoiceInput,
  bubbles: readonly string[],
): Promise<ReviewOutcome | undefined> {
  if (gateway.review === undefined || bubbles.length === 0) return undefined;
  const sentMedia = voiceInput.scriptStep?.mediaSheet ?? voiceInput.currentStepSheet;
  const input: ReviewInput = {
    creatorName: voiceInput.creatorName,
    personaSheet: voiceInput.personaSheet,
    history: voiceInput.history,
    brief: voiceInput.brief,
    bubbles,
    ...(sentMedia !== undefined && { sentMedia }),
    ...(voiceInput.trace !== undefined && { trace: voiceInput.trace }),
  };
  const reviewed = await gateway.review(input);
  if (!reviewed.ok) return { verdict: 'failed', problems: [], costUsd: 0, latencyMs: 0 };
  const { output, meta } = reviewed.value;
  return {
    verdict: output.verdict,
    problems: output.problems,
    costUsd: meta.costUsd ?? 0,
    latencyMs: meta.latencyMs,
  };
}
