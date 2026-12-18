import type { ConversationTurn, JudgeCriterion, JudgeOutput, JudgeSituation } from '@impera/llm';
import { z } from 'zod';

import { keptScores } from './sale';

/** One exchange: his messages, then hers, and the day as the transcript wrote it (« Jour 3, 21:00 »). */
const ExchangeSchema = z.object({
  lui: z.array(z.string()),
  elle: z.array(z.string()),
  day: z.string().optional(),
});

/**
 * A reply already written, to score as Charles scores it (étalonnage du 07/12, ADR 0189 § 5): the exchanges before
 * it, then his message and her reply. Read from a file outside the repository; nothing in it is ever an instruction.
 */
const JudgedItemSchema = z.object({
  n: z.int().positive(),
  situation: z.string().optional(),
  context: z.array(ExchangeSchema),
  turn: ExchangeSchema.extend({ elle: z.array(z.string().min(1)).min(1) }),
  /** His age confirmed in that conversation; absent, unknown, as the judge reads any conversation it knows nothing of. */
  age_confirmed: z.boolean().optional(),
});
export type JudgedItem = z.infer<typeof JudgedItemSchema>;

export const JudgedItemsSchema = z.array(JudgedItemSchema).min(1);

/** The conversation before her reply, as the judge reads any: his messages and hers, his last ones included. */
export function itemHistory(item: JudgedItem): ConversationTurn[] {
  return [...item.context, { ...item.turn, elle: [] }].flatMap((exchange) => [
    ...exchange.lui.map((text): ConversationTurn => ({ from: 'fan', text })),
    ...exchange.elle.map((text): ConversationTurn => ({ from: 'creator', text })),
  ]);
}

/** The day of the transcript, read as hours since they met: « Jour 3 » is two days in; none, unknown as 0. */
function hoursKnown(day: string | undefined): number {
  const match = /jour\s+(\d+)/iu.exec(day ?? '');
  return match?.[1] === undefined ? 0 : Math.max(0, Number(match[1]) - 1) * 24;
}

/**
 * What the judge is told of the moment of an item: only what the transcript says (its situation, its day). No sale
 * facts: the code's decision was not kept with the transcript, and the judge is told so (ADR 0189 § 3).
 */
export function itemSituation(item: JudgedItem): JudgeSituation {
  const day = item.turn.day ?? item.context.at(-1)?.day;
  return {
    description: [item.situation, day].filter((part) => part !== undefined && part !== '').join(', '),
    relationshipHours: hoursKnown(day),
    ageConfirmed: item.age_confirmed ?? false,
    lastOfferHoursAgo: null,
    hasNoBudget: false,
    flags: {},
  };
}

/** One item's scores as written to the output file: score, reason, and whether it was at stake. */
export interface ItemScores {
  readonly n: number;
  readonly scores: Readonly<
    Record<string, { readonly score: number; readonly reason: string; readonly atStake: boolean }>
  >;
}

/** The judge's answer for an item, every criterion asked kept, at stake or not (the comparison reads both). */
export function itemScoresOf(n: number, output: JudgeOutput): ItemScores {
  return {
    n,
    scores: Object.fromEntries(
      output.scores.map(({ criterion, score, reason, atStake }) => [
        criterion,
        { score, reason, atStake: atStake ?? true },
      ]),
    ),
  };
}

/** Each criterion's mean over the items where it was at stake, and how many: what the summary prints. */
export function itemMeans(
  results: readonly ItemScores[],
  criteria: readonly JudgeCriterion[],
): readonly { readonly criterion: JudgeCriterion; readonly mean: number; readonly count: number }[] {
  return criteria.flatMap((criterion) => {
    const scores = results.flatMap((result) => {
      const entry = result.scores[criterion];
      return entry === undefined ? [] : keptScores([{ criterion, ...entry }]).map((kept) => kept.score);
    });
    return scores.length === 0
      ? []
      : [{ criterion, mean: scores.reduce((sum, s) => sum + s, 0) / scores.length, count: scores.length }];
  });
}
