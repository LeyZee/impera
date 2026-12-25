import type { BriefIntent } from '@impera/contracts';

/**
 * Her voice answers him by herself on an ordinary turn (`VOICE_LEADS`, essai du 23/12/2026, Charles): the brain still
 * reads his message and code still decides, but the sentence the brain prepared (« À dire ») is not given to her. Off by
 * default. The same test tells plain talk, on which her prompt leaves out its passages for a sale, a script or a sexual
 * turn, the sentence kept (`PLAIN_TALK_PROMPT`, 25/12/2026). Every doubt leaves the turn led as before: only what is plainly small talk is hers.
 */

/** What this test reads of the brain's reading: its closed fields, never a type of a provider. */
interface ReadingOfTurn {
  readonly intent: BriefIntent;
  readonly sentiment: string;
  readonly risks: readonly string[];
  readonly occasion?: string | undefined;
  readonly asksHerNextParty?: boolean | undefined;
  readonly returnsAfterInsult?: boolean | undefined;
  readonly alertsSeen?: readonly string[] | undefined;
  readonly replyBrief: string;
}

/** What else happens on this turn: any of it, and she follows the brief as before. */
export interface OrdinaryTurnFacts {
  /** The brain's reading; absent (it failed), the turn is not ordinary. */
  readonly brief: ReadingOfTurn | undefined;
  readonly voiceBrief: { readonly action: string; readonly replyBrief: string };
  /** True when anything of the code leads her answer: care, a trap, a sale, a script, a sexual turn, a goodbye… */
  readonly led: boolean;
  readonly hasMedia: boolean;
}

const ORDINARY_INTENTS: readonly BriefIntent[] = ['small_talk', 'kyc_answer', 'flirt'];

export function isOrdinaryTurn({ brief, voiceBrief, led, hasMedia }: OrdinaryTurnFacts): boolean {
  return (
    brief !== undefined &&
    !led &&
    !hasMedia &&
    ORDINARY_INTENTS.includes(brief.intent) &&
    brief.sentiment !== 'aroused' &&
    brief.sentiment !== 'frustrated' &&
    brief.risks.length === 0 &&
    brief.occasion === undefined &&
    brief.asksHerNextParty !== true &&
    brief.returnsAfterInsult !== true &&
    (brief.alertsSeen ?? []).length === 0 &&
    voiceBrief.action === 'reply' &&
    // Code wrote the brief in the brain's place (a compliment, a slow-down, a refused offer): that rule stands.
    voiceBrief.replyBrief === brief.replyBrief
  );
}
