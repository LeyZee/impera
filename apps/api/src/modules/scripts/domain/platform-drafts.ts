import { PLATFORM_SCRIPT_NAME_MAX, type Currency, type PreparedScriptContent } from '@impera/contracts';

/**
 * What a script in preparation becomes at the platform (ADR 0161 § 9): one script per branch of each step, in the
 * order of the steps. What the platform cannot hold (order, conditions, rhythm, teaser, messages after the media)
 * stays in Impera, which plays it.
 */
interface BranchDraft {
  /** The branch it comes from: what the platform's id is kept against. */
  readonly branchKey: string;
  /** From 0, for a refusal said at its place on the screen. */
  readonly step: number;
  readonly name: string;
  readonly text: string;
  readonly mediaRefs: readonly string[];
  readonly priceMinor: number;
  readonly currency: Currency;
}

/** @public Read by the creation at Reveal, once its screen is there. */
export function platformDraftsOf(content: PreparedScriptContent): BranchDraft[] {
  const alone = content.steps.length === 1 && content.steps[0]?.branches.length === 1;
  return content.steps.flatMap((step, at) =>
    step.branches.map((branch, order) => {
      const branchPart = step.branches.length > 1 ? ` · branche ${String(order + 1)}` : '';
      const suffix = alone ? '' : ` · étape ${String(at + 1)}${branchPart}`;
      // The end tells two steps apart: the script's own name is what gets cut.
      const name = content.name
        .trim()
        .slice(0, PLATFORM_SCRIPT_NAME_MAX - suffix.length)
        .trimEnd();
      return {
        branchKey: branch.key,
        step: at,
        name: `${name}${suffix}`,
        text: branch.offerText,
        mediaRefs: branch.media.map((media) => media.ref),
        priceMinor: branch.priceMinor,
        currency: branch.currency,
      };
    }),
  );
}
