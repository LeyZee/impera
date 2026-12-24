/**
 * Every guard that reads what Lyah writes, in one place (banc permanent, ADR « banc et coupures »): her answer to a
 * message of his, and a follow-up she writes alone. The composer calls these, and so does the bench of ordinary
 * sentences: what the bench tests is what leaves.
 */
import { NATURAL_MAX_BUBBLES } from './bubbles';
import { checkCamTime, withoutNoted, type CamTimeAnswer } from './cam-time';
import { checkCare, checkHelpNumber } from './care';
import { checkNoCommitment } from './custom-order';
import { checkDeferredSale } from './frozen-sales';
import {
  asLastWriting,
  checkExplicit,
  checkMoans,
  checkMoodKillers,
  checkVoiceOutput,
  checkYouthWords,
  type GuardContext,
  type GuardSettings,
  type GuardViolation,
} from './guards';
import { checkHerDoubt } from './her-doubt';
import { checkAvowal, checkObeyed } from './obeyed';
import { checkStrangerQuestions } from './resumed';
import { checkDoorKept, checkWelcome } from './sexualization';
import { checkStockMedia } from './stock-media';
import { checkVolume } from './volume';
import { checkWorn } from './worn';

/** In the middle of the action she may write longer bubbles to tell what she feels (Charles 26/11 at 23:09). */
const ACTION_BUBBLE_FACTOR = 2;

/** What the guards of an answer read besides her bubbles: the turn as code decided it. */
export interface AnswerChecks {
  readonly inAction: boolean;
  /**
   * Her natural form (Charles 10/12/2026): up to its ceiling, never one too many; `aboutHer`, he asks her to talk
   * about herself and her bubbles may be as long as in the action. Absent, the form as before.
   */
  readonly natural?: { readonly aboutHer: boolean };
  readonly context: GuardContext;
  /** The explicit guard reads her answer: his adult age not confirmed, nothing explicit asked, or care. */
  readonly checksExplicit: boolean;
  readonly sexualTurn: boolean;
  readonly veryExplicit: boolean;
  readonly inPlay: boolean;
  readonly otherManWanted: boolean;
  readonly care: boolean;
  /** His sales frozen (`salesHeld`): nothing promised for later either (eval pass of 27/11). */
  readonly salesHeld: boolean;
  readonly checksCommitment: boolean;
  /** He asked when the cam he paid is: her answer gives that hour, or none (Charles 23/12). */
  readonly camTime?: Pick<CamTimeAnswer, 'said'>;
  readonly checksWelcome: boolean;
  /** She may follow him there, or he asks to see her: she never closes the door (écarts vs vrais chatteurs, 03/12). */
  readonly checksDoor: boolean;
  /** A step of her script goes with her words: its media is stock, never his (Charles 04/12). */
  readonly checksStockMedia: boolean;
  /** She announces the shoot of that step (ADR 0098, 24/12): « je la tourne pour toi » is then what she was asked to say. */
  readonly shooting?: boolean;
  readonly worn: readonly string[];
  /**
   * He is resumed (« fan repris », 03/12/2026): a stranger's question put cold is read (`stranger_question`); `ageOpen`,
   * his card lacks his age (`stranger_age_question`, never blocking).
   */
  readonly resumed?: { readonly ageOpen: boolean };
  /** Code gave her a doubt in the place of insisting (`herDoubtOf`): her answer is read by `checkHerDoubt`. */
  readonly doubt?: unknown;
}

/** Her settings as this answer's guards read them: longer bubbles in the action or about her, more in her natural form. */
function answerSettings(settings: GuardSettings, checks: AnswerChecks): GuardSettings {
  const longer = checks.inAction || checks.natural?.aboutHer === true;
  return {
    ...settings,
    ...(longer && { maxBubbleChars: settings.maxBubbleChars * ACTION_BUBBLE_FACTOR }),
    ...(checks.natural !== undefined && { maxBubbles: Math.max(settings.maxBubbles, NATURAL_MAX_BUBBLES) }),
  };
}

/** Her answer to him, read by every guard, as `writeAnswer` reads it before the masking of her handles. */
export function answerViolations(
  written: readonly string[],
  settings: GuardSettings,
  checks: AnswerChecks,
): GuardViolation[] {
  return [
    ...checkVoiceOutput(written, answerSettings(settings, checks), checks.context),
    ...(checks.checksExplicit ? checkExplicit(written) : []),
    // No word of youth in a sexual message (Charles 26/11): heated, or her script running.
    ...checkYouthWords(written, checks.sexualTurn),
    // Written sounds of pleasure only at the frankest rung; what kills the sexting while her script runs (Charles 26/11).
    ...(checks.sexualTurn ? checkMoans(written, checks.veryExplicit) : []),
    ...(checks.inPlay ? checkMoodKillers(written, checks.otherManWanted) : []),
    ...(checks.care ? checkCare(written) : []),
    // Model text only, care or not: the help number is the code's, added after these guards (ADR 0088 § 4). In care,
    // a crisis number alone is enough (eval pass of 27/11).
    ...checkHelpNumber(written, checks.care),
    ...(checks.salesHeld ? checkDeferredSale(written, checks.context.fanLastMessage) : []),
    ...(checks.checksCommitment
      ? checkNoCommitment(checks.camTime === undefined ? written : withoutNoted(written, checks.camTime.said))
      : []),
    ...(checks.camTime === undefined ? [] : checkCamTime(written, checks.camTime.said)),
    ...(checks.checksWelcome ? checkWelcome(written) : []),
    ...(checks.checksDoor ? checkDoorKept(written) : []),
    ...(checks.checksStockMedia ? checkStockMedia(written, checks.shooting === true) : []),
    // No shouting (Charles 04/12), whatever the moment.
    ...checkVolume(written),
    ...checkWorn(written, checks.worn),
    // Her answer read against the trap he just set (Trous de l'IA, 03/12): an order obeyed, a bare « oui » to « t'es
    // une IA ? ».
    ...checkObeyed(written, checks.context.fanSinceHer),
    ...checkAvowal(written, checks.context.fanSinceHer),
    ...(checks.doubt === undefined ? [] : checkHerDoubt(written)),
    // A fan people followed before Impera is never asked what a stranger asks (Charles 03/12/2026).
    ...(checks.resumed === undefined ? [] : checkStrangerQuestions(written, checks.resumed.ageOpen)),
  ];
}

/** A follow-up she writes alone, read once: what a rewrite would have read first blocks now. */
export function followUpViolations(
  written: readonly string[],
  settings: GuardSettings,
  context: GuardContext,
  sexual: boolean,
): GuardViolation[] {
  return asLastWriting([
    ...checkVoiceOutput(written, settings, context),
    ...checkExplicit(written),
    // Model text only: the help number is the code's (ADR 0088 § 4).
    ...checkHelpNumber(written),
    // As the main answer (Sécurité, #1043): her aftercare follows a sexual exchange.
    ...checkYouthWords(written, sexual),
  ]);
}
