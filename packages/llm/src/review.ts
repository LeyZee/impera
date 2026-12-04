import { z } from 'zod';

import type { LlmRoleConfig } from './config';

/**
 * What the reviewer may find in an answer before it leaves (ADR 0182 § 2): a closed list. It never writes a word for
 * her: code turns each problem into the sentence the voice reads when it writes again (`reviewHint` in the agent), so
 * nothing a fan wrote reaches the voice through the reviewer.
 */
export const REVIEW_PROBLEMS = [
  /** She says something that goes against what she already told him, or against her sheet. */
  'contradiction',
  /** She says again what she already said to him (a formula, a question, a story). */
  'repetition',
  /** She promises or describes what the media sent does not hold, or makes a stock media his. */
  'promise_on_media',
  /** She talks past what he just wrote. */
  'ignores_him',
  /** Two questions about him in a row, a questionnaire. */
  'interrogation',
  /** She sounds like an assistant: a lesson, a list, a polished or formal text, a machine's phrase. */
  'not_her_voice',
  /** She speaks of money, a price or paid content while the brief asks nothing of the kind. */
  'unasked_sale',
] as const;

const ReviewProblemSchema = z.enum(REVIEW_PROBLEMS);
export type ReviewProblem = z.infer<typeof ReviewProblemSchema>;

/** The reviewer's verdict: `send`, or `rewrite` with at least one problem of the closed list. */
export const ReviewOutputSchema = z
  .object({
    verdict: z.enum(['send', 'rewrite']),
    problems: z.array(ReviewProblemSchema).max(REVIEW_PROBLEMS.length).default([]),
  })
  .refine((review) => review.verdict === 'send' || review.problems.length > 0, {
    message: 'a rewrite names at least one problem',
    path: ['problems'],
  });
export type ReviewOutput = z.infer<typeof ReviewOutputSchema>;

/**
 * The reviewer's model (ADR 0182 § 3): small and cheap, read under the role `judge` of the journal (its own prompt
 * hash tells it apart), no fallback. Short patience: past it, the answer leaves as the guards let it, never late.
 * Changing the model is Charles's choice, with its cost.
 */
export const REVIEWER_ROLE: LlmRoleConfig = {
  provider: 'xai',
  model: 'grok-4.3',
  temperature: 0,
  maxOutputTokens: 300,
  timeoutMs: 10_000,
  reasoningEffort: 'low',
};

/** How many of the last messages the reviewer reads: enough to see a repetition, short enough to stay cheap. */
export const REVIEW_HISTORY_MAX = 12;
