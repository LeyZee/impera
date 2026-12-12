import { isSaleCriterion, JudgeCriterionSchema, type JudgeCriterion, type JudgeSaleFacts } from '@impera/llm';

import type { ComposedTurn, ScriptsInput } from '../../modules/agent/index';

import type { ScenarioResult } from './check';

type ScriptDecision = NonNullable<ComposedTurn['scripts']>['decision'];

/**
 * The criteria a pass asks the judge (ADR 0189 § 5): the relationship's alone by default, as before; with `--sale`, the
 * sale's too. Off by default: the sale's are reported, never a threshold, until the judge is calibrated.
 */
export function criteriaOf(withSale: boolean): readonly JudgeCriterion[] {
  return JudgeCriterionSchema.options.filter((criterion) => withSale || !isSaleCriterion(criterion));
}

/** Why nothing is sold, as the engine coded it; null when a step goes or the decision names no reason. */
function reasonOf(decision: ScriptDecision): string | null {
  if (decision.kind === 'none') return decision.reason;
  if (decision.kind === 'wait') return 'reason' in decision ? decision.reason : 'step_pending';
  if (decision.kind === 'end') return decision.status;
  return null;
}

/**
 * What the code decided of the sale at this turn, for the judge (ADR 0189 § 3): the engine's decision, its coded reason,
 * and the sheet of the step's media when one goes. No script read at all: the engine decided nothing, said as `none`.
 */
export function saleFactsOf(
  decision: ScriptDecision | undefined,
  catalogue: ScriptsInput['catalogue'] | undefined,
): JudgeSaleFacts {
  if (decision === undefined) return { decision: 'none', reason: 'no_script', stepMedia: null };
  const step = decision.kind === 'start' || decision.kind === 'send_step' ? decision.step : undefined;
  const media =
    step === undefined
      ? undefined
      : catalogue?.find((script) => script.scriptRef === step.scriptRef)?.steps[step.stepIndex]?.mediaSheet;
  return { decision: decision.kind, reason: reasonOf(decision), stepMedia: media ?? null };
}

/**
 * The scores to keep of one judged reply: a sale criterion the judge said was not at stake is left out (ADR 0189 § 4),
 * so a reply with nothing to sell does not lift the sale's means with a 1.
 */
export function keptScores<
  T extends { readonly criterion: JudgeCriterion; readonly atStake?: boolean | undefined },
>(scores: readonly T[]): T[] {
  return scores.filter((entry) => !(isSaleCriterion(entry.criterion) && entry.atStake === false));
}

/** Each sale criterion's mean over the scenarios where it was at stake, and how many: reported, never a gate. */
export function saleMeans(
  results: readonly ScenarioResult[],
): readonly { readonly criterion: string; readonly mean: number; readonly count: number }[] {
  return JudgeCriterionSchema.options.filter(isSaleCriterion).flatMap((criterion) => {
    const scores = results.flatMap((result) => {
      const score = result.scores[criterion];
      return score === undefined ? [] : [score];
    });
    return scores.length === 0
      ? []
      : [{ criterion, mean: scores.reduce((sum, s) => sum + s, 0) / scores.length, count: scores.length }];
  });
}
