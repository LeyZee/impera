import type {
  BranchCondition,
  BranchTexts,
  BranchTextsDraft,
  PreparedBranch,
  PreparedScriptContent,
} from '@impera/contracts';

/**
 * « Écrire les textes » (ADR 0100): Lyah writes the texts of one branch of a script in preparation, on the agency's
 * click. The rules of the sale stay here: the branch and its media come from the script as the editor holds it, a
 * text never carries a price, and an offered branch keeps its « juste après » alone. The person reads and corrects.
 */

/** One step around the branch, as Lyah reads it: its first branch, or the branch to write on its own step. */
interface TextsStep {
  readonly number: number;
  readonly paid: boolean;
  readonly teaser: string;
  readonly offerText: string;
}

export interface BranchToWrite {
  /** Its step's number in the editor, from 1. */
  readonly step: number;
  readonly branch: PreparedBranch;
  readonly paid: boolean;
  /** Its condition in words when its step has several branches; never an amount. */
  readonly condition: string | null;
  readonly steps: readonly TextsStep[];
}

/** A condition said without a number: what Lyah needs to aim the branch, never a price nor a threshold. */
function conditionWords(condition: BranchCondition | null): string | null {
  if (condition === null || condition.kind === 'none') return null;
  if (condition.kind === 'text') return condition.text;
  return condition.rule.kind === 'spent_at_least'
    ? 'il a déjà beaucoup dépensé chez elle'
    : 'il a pris une autre branche plus tôt dans le script';
}

/** The branch to write and the script around it; `null` when no step holds this key. */
export function branchToWrite(content: PreparedScriptContent, branchKey: string): BranchToWrite | null {
  const index = content.steps.findIndex((step) => step.branches.some((branch) => branch.key === branchKey));
  const step = content.steps[index];
  const branch = step?.branches.find((one) => one.key === branchKey);
  if (step === undefined || branch === undefined) return null;
  const steps = content.steps.map((one, at): TextsStep => {
    const shown = at === index ? branch : one.branches[0];
    return {
      number: at + 1,
      paid: (shown?.priceMinor ?? 0) > 0,
      teaser: shown?.teaser ?? '',
      offerText: shown?.offerText ?? '',
    };
  });
  return {
    step: index + 1,
    branch,
    paid: branch.priceMinor > 0,
    condition: step.branches.length > 1 ? conditionWords(branch.condition) : null,
    steps,
  };
}

/** An amount of money in a text: digits next to a currency, in words or as a sign; a currency named, even in letters (« douze euros »). */
const PRICE =
  /\d[\d\s.,]*\s*(?:€|\$|£|eur(?:os?)?\b|dollars?\b|balles\b)|(?:€|\$|£)\s*\d|\b(?:euros?|dollars?)\b/iu;

/** What the code refuses in an answer, by rule name; the person never reads a refused text. */
export type TextsFault = 'price' | 'blocked';

export function textsFaults(draft: BranchTextsDraft, blocking: readonly string[]): TextsFault[] {
  const texts = [draft.teaser, draft.offerText, draft.justAfter, draft.unread, draft.readNotBought];
  const faults: TextsFault[] = [];
  if (texts.some((text) => PRICE.test(text))) faults.push('price');
  if (blocking.length > 0) faults.push('blocked');
  return faults;
}

/** The texts as the branch's fields hold them: an offered branch never carries the two reminders of a sale. */
export function branchTextsOf(draft: BranchTextsDraft, paid: boolean): BranchTexts {
  return {
    teaser: draft.teaser,
    offerText: draft.offerText,
    afterMedia: {
      justAfter: draft.justAfter,
      unread: paid ? draft.unread : '',
      readNotBought: paid ? draft.readNotBought : '',
    },
  };
}

/** The texts of her scripts the agency wrote, one example per script, branch by branch. */
export function exampleOf(content: PreparedScriptContent): string {
  const lines = content.steps.flatMap((step, at) =>
    step.branches
      .slice(0, 1)
      .flatMap((branch) =>
        [
          `Étape ${String(at + 1)}, ${branch.priceMinor > 0 ? 'payante' : 'offerte'}`,
          branch.teaser === '' ? '' : `Teaser : ${branch.teaser}`,
          `Texte d’offre : ${branch.offerText}`,
          branch.afterMedia.justAfter === '' ? '' : `Juste après : ${branch.afterMedia.justAfter}`,
          branch.afterMedia.unread === '' ? '' : `Pas lu : ${branch.afterMedia.unread}`,
          branch.afterMedia.readNotBought === '' ? '' : `Lu, pas acheté : ${branch.afterMedia.readNotBought}`,
        ].filter((line) => line !== ''),
      ),
  );
  return [`Script « ${content.name} »`, ...lines].join('\n');
}
