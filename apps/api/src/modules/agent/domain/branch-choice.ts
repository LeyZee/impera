import type { BranchCondition, ScriptStepKind } from '@impera/contracts';

import type { StepTexts } from './step-texts';

/**
 * The branches of one step of her script (ADR 0112 § A, § B), as the agent plays them: each is a step the platform
 * sends, with its own `stepRef`, media and price, and the condition the agency set. Pure: the code alone decides, in
 * the order of § 6; a condition in text is the brain's to read, and a script with one is not played by this engine yet
 * (the catalogue keeps it out).
 */

/** One branch as the agent reads it: what the platform sends by its `stepRef`, and when it applies. */
export interface ScriptBranchView {
  readonly stepRef: string;
  readonly kind: ScriptStepKind;
  /** The platform's price in minor units, for a paid branch only; `null` otherwise. */
  readonly priceMinor: number | null;
  /** The vault media it sends, by their platform ref. */
  readonly mediaRefs: readonly string[];
  /** The agency's texts around its media, when she plays them (ADR 0112 § 4). */
  readonly texts?: StepTexts;
  /** Set by the agency (ADR 0112 § 5): the step's default (`none`), a structured rule, or a sentence for the brain. */
  readonly condition: BranchCondition;
}

/** What a structured condition reads of him (ADR 0112 § 5): never a model's reading. */
export interface BranchContext {
  /**
   * What he paid her in all, as Reveal says it, in minor units of the account's currency. Absent: unknown, a rule on
   * it never holds.
   */
  readonly spentMinor?: number;
  /** The branches already taken in his run, by their `stepRef`. */
  readonly takenRefs: ReadonlySet<string>;
}

/** How a branch was chosen (ADR 0112 § 7): what `script_branch_taken` says. */
export type BranchChosenBy = 'structured' | 'default';

export type BranchChoice =
  | { readonly kind: 'branch'; readonly branch: ScriptBranchView; readonly chosenBy: BranchChosenBy }
  /** Nothing applies to him and the step has no default: the run stops (ADR 0112 § 6). */
  | { readonly kind: 'no_branch' };

/** Whether a structured rule holds for him: a spend at or above its amount, or a branch he already went by. */
function holds(condition: BranchCondition, context: BranchContext): boolean {
  if (condition.kind !== 'structured') return false;
  const { rule } = condition;
  if (rule.kind === 'previous_branch') return context.takenRefs.has(rule.stepRef);
  // Counted in the account's currency: the catalogue keeps out a rule written in another (`agentScriptViewOf`).
  return context.spentMinor !== undefined && context.spentMinor >= rule.amountMinor;
}

/**
 * The branch of a step that goes to him (ADR 0112 § 6), in the agency's order: the first structured condition that
 * holds, without asking the brain; else the step's default; else nothing, and the run stops. A branch whose media he
 * already received is never chosen (§ 11). A condition in text is never chosen here.
 */
export function chooseBranch(
  branches: readonly ScriptBranchView[],
  context: BranchContext,
  received: ReadonlySet<string> = new Set(),
): BranchChoice {
  const playable = branches.filter((branch) => !branch.mediaRefs.some((ref) => received.has(ref)));
  const structured = playable.find((branch) => holds(branch.condition, context));
  if (structured !== undefined) return { kind: 'branch', branch: structured, chosenBy: 'structured' };
  const fallback = playable.find((branch) => branch.condition.kind === 'none');
  if (fallback !== undefined) return { kind: 'branch', branch: fallback, chosenBy: 'default' };
  return { kind: 'no_branch' };
}
