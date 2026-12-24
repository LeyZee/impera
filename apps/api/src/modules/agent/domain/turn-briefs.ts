import {
  normaliseWords,
  type AfterSaleType,
  type BriefIntent,
  type CustomOrderReading,
  type ObjectionKind,
  type ScriptAfterMediaTrigger,
} from '@impera/contracts';

import { CARE_BRIEF, CARE_TONE_HINTS } from './care';
import type { CustomOrderDecision } from './custom-order';
import { DEFAULT_EMOJI_STREAK_MAX, emojiStreakReached } from './emojis';
import { previousTurnsOf, type GuardSettings } from './guards';
import { discountAsked } from './objections';
import type { SexualizationDecision } from './sexualization';
import type { TrapAssessment } from './traps';
import type { HistoryTurn } from './turn-history';
import {
  AFTERCARE_WHAT,
  CAME_BACK_BRIEF,
  COMPLIMENT_BRIEF,
  COMPLIMENT_TONE_HINTS,
  FLIRT_HINT,
  FROZEN_MEDIA_BRIEF,
  NO_EMOJI_HINT,
  QUESTION_STREAK_HINT,
  NAMED_MEDIA_HINT,
  NO_OPENING_HINT,
  refusedOfferBrief,
  STEER_BACK_BRIEF,
  SUGGESTIVE_HINT,
} from './turn-texts';

/**
 * What code reads and rewrites of the brain's brief (`Brief` of the models' gateway, structurally): every other field
 * goes through untouched, so each function returns the same kind of brief it was given.
 */
export interface ShapedBrief {
  readonly intent: BriefIntent;
  readonly risks: readonly string[];
  readonly action: 'reply' | 'offer' | 'wait' | 'follow_up' | 'handoff';
  readonly replyBrief: string;
  readonly toneHints: readonly string[];
}

/**
 * What the turn's decisions read of the brain's brief, besides what they rewrite (the models' `Brief`, structurally:
 * the domain does not import the gateway).
 */
export interface TurnReading extends ShapedBrief {
  readonly sentiment: string;
  readonly factsProposed: readonly {
    readonly key: string;
    readonly value: string;
    readonly kind: string;
    readonly confidence: number;
  }[];
  readonly desireSignals?: readonly string[] | undefined;
  readonly occasion?: 'says_love' | 'asks_proof' | 'partner_returns' | 'unsolicited_explicit' | undefined;
  readonly scriptPick?: string | undefined;
  readonly scriptReply?: 'refused' | 'answers_step' | 'claims_bought' | undefined;
  readonly asksHerNextParty?: boolean | undefined;
  readonly returnsAfterInsult?: boolean | undefined;
  readonly objection?: ObjectionKind | undefined;
  readonly customOrder?: CustomOrderReading | undefined;
}

/** A brief code writes whole, never the brain's: nothing read, nothing to buy. */
export interface CodeBrief {
  readonly intent: 'other';
  readonly sentiment: 'neutral' | 'positive' | 'aroused';
  readonly factsProposed: never[];
  readonly kycMissing: never[];
  readonly risks: never[];
  readonly action: 'reply';
  readonly replyBrief: string;
  readonly toneHints: string[];
}

/** A follow-up as the voice writes it: how long he has been silent, and her own way of following up if she wrote one. */
export interface FollowUpTurn {
  readonly silentHours: number;
  /** `follow_ups.text` when her type is « custom »: the spirit of her follow-ups, written by the team. */
  readonly spirit: string | null;
}

export interface AftercareTurn {
  /** What he paid for: a step of her script, or a tip. */
  readonly saleType: AfterSaleType;
  /** His run is still open: he bought a step in the middle of the script, the moment goes on. */
  readonly scriptGoesOn: boolean;
  /**
   * He bought a step and stayed silent (avenant du 24/12/2026 à l'ADR 0156): the bridge that follows it goes to him,
   * offered, in the `<script_step>` block.
   */
  readonly bridge?: true;
}

/** A message after the media of a step of her script (ADR 0112 § 9 bis): which one. */
export interface AfterMediaTurn {
  readonly trigger: ScriptAfterMediaTrigger;
}

export const NEUTRAL_BRIEF: CodeBrief = {
  intent: 'other',
  sentiment: 'neutral',
  factsProposed: [],
  kycMissing: [],
  risks: [],
  action: 'reply',
  replyBrief: 'Lui répondre dans la continuité de la conversation.',
  toneHints: [],
};

/** The brief with these hints added after its own. */
export function withHints<B extends ShapedBrief>(brief: B, hints: readonly string[]): B {
  return { ...brief, toneHints: [...brief.toneHints, ...hints] };
}

/**
 * Her last answers that all asked him something before she has none (fan simulé, semaine 1 : a question in every
 * message reads as « un interrogatoire »). A technical pace, not a rule of the agency.
 */
const QUESTION_STREAK_MAX = 3;

/** A question word anywhere in a clause, or a clause that ends the way a spoken question does (« … ou pas », « … quoi »). */
const ASKS_IN_CLAUSE =
  /\b(?:qu est ce|est ce que|c est quoi|comment|pourquoi|combien|quel|quelle|quels|quelles)\b|\bou pas$|\bquoi$|^et toi\b/u;

/**
 * Whether one of her bubbles asks him something. Her questions often go without « ? » (« c'est quoi qui t'a plu », « t'as
 * quel âge toi »), as her prompt itself shows: read on the words too, or her streak of questions is never seen (20 paires
 * du 18/12, a question in nearly every answer).
 */
export function asksHim(bubble: string): boolean {
  if (bubble.includes('?')) return true;
  return bubble
    .split(/[.!…,;\n]+/u)
    .map(normaliseWords)
    .some((clause) => clause !== '' && ASKS_IN_CLAUSE.test(clause));
}

/**
 * The brief with `NO_EMOJI_HINT` when her emoji streak is reached, so the guard never asks a paid rewrite for it, and
 * with `QUESTION_STREAK_HINT` when her last answers all asked him something.
 */
export function withoutEmojiIfDue<B extends ShapedBrief>(
  brief: B,
  history: readonly HistoryTurn[],
  settings: GuardSettings,
): B {
  const turns = previousTurnsOf(history.map((turn) => ({ fromFan: turn.from === 'fan', text: turn.text })));
  const asked = turns.slice(-QUESTION_STREAK_MAX);
  const questioning = asked.length === QUESTION_STREAK_MAX && asked.every((turn) => turn.some(asksHim));
  const hints = [
    ...(emojiStreakReached(turns, settings.emojiStreakMax ?? DEFAULT_EMOJI_STREAK_MAX)
      ? [NO_EMOJI_HINT]
      : []),
    ...(questioning ? [QUESTION_STREAK_HINT] : []),
  ];
  return hints.length === 0 ? brief : withHints(brief, hints);
}

/** What the voice writes for a follow-up: decided by code, never by the brain (CLAUDE.md rule 3). */
export function followUpBrief(followUp: FollowUpTurn): CodeBrief {
  const hours = Math.max(1, Math.round(followUp.silentHours));
  const spirit = followUp.spirit === null ? '' : ` Dans l’esprit de ses relances : ${followUp.spirit}`;
  return {
    intent: 'other',
    sentiment: 'neutral',
    factsProposed: [],
    kycMissing: [],
    risks: [],
    action: 'reply',
    replyBrief: `Il ne lui a rien répondu depuis ${String(hours)} h. Elle lui écrit un petit message léger qui rebondit sur ce dont ils parlaient ou prend de ses nouvelles, sans reproche, sans rien proposer de payant, sans parler de prix.${spirit}`,
    toneHints: [NO_OPENING_HINT, 'court, une seule bulle'],
  };
}

/**
 * Her word after a sale of his (ADR 0156 § 2), decided by code, never by the brain (CLAUDE.md rule 3): thanks and
 * tenderness, without overdoing it, nothing to buy, no sulking.
 */
export function aftercareBrief(aftercare: AftercareTurn): CodeBrief {
  // He paid and fell silent: she offers him the bridge of her script once, to bring him back into the moment.
  if (aftercare.bridge === true) {
    return {
      intent: 'other',
      sentiment: 'aroused',
      factsProposed: [],
      kycMissing: [],
      risks: [],
      action: 'reply',
      replyBrief:
        'Il a pris l’étape de son script et ne dit plus rien depuis. Elle lui offre le petit teaser de l’étape du bloc, en cadeau, tendre, joueuse et complice, pour le ramener dans le moment, sans reproche sur son silence, sans rien proposer de payant, sans parler de prix ni d’argent.',
      toneHints: [NO_OPENING_HINT, 'court, une seule bulle', 'dans la séduction, jamais commerciale'],
    };
  }
  // In the middle of a script she stays in the moment and checks he is still with her: the tender aftercare is for its
  // end (Charles, 20/11).
  if (aftercare.scriptGoesOn) {
    return {
      intent: 'other',
      sentiment: 'aroused',
      factsProposed: [],
      kycMissing: [],
      risks: [],
      action: 'reply',
      replyBrief: `${AFTERCARE_WHAT.ppv} Elle lui demande, complice et chaude, si ça lui a plu et comment il se sent, en restant dans la tension du moment, sans rien proposer de payant, sans parler de prix ni d’argent.`,
      toneHints: ['court, une seule bulle', 'dans la séduction, jamais commerciale'],
    };
  }
  return {
    intent: 'other',
    sentiment: 'positive',
    factsProposed: [],
    kycMissing: [],
    risks: [],
    action: 'reply',
    replyBrief: `${AFTERCARE_WHAT[aftercare.saleType]} Elle lui écrit un petit mot tendre, sincère et complice, qui le remercie sans en faire trop, sans rien proposer de payant, sans parler de prix ni d’argent, sans reproche.`,
    toneHints: [NO_OPENING_HINT, 'court, une seule bulle', 'chaleureuse, jamais commerciale'],
  };
}

/**
 * A message after the media (ADR 0112 § 9 bis), decided by code, never by the brain (CLAUDE.md rule 3): the agency's
 * base text, in the `<script_step>` block, said in her words. « Juste après » keeps him in the moment; the nudge is the
 * only one of the step, light, never a reproach, a discount or a price.
 */
function afterMediaBrief(afterMedia: AfterMediaTurn): CodeBrief {
  const what =
    afterMedia.trigger === 'just_after'
      ? 'Elle vient de lui envoyer l’étape de son script. Elle lui dit juste après le texte de base de l’agence, avec ses mots, pour lui donner envie et le garder dans le moment.'
      : 'Il n’a pas encore ouvert ou pris l’étape qu’elle lui a envoyée. Elle le relance une seule fois avec le texte de base de l’agence, avec ses mots, légère et joueuse.';
  return {
    intent: 'other',
    sentiment: 'aroused',
    factsProposed: [],
    kycMissing: [],
    risks: [],
    action: 'reply',
    replyBrief: `${what} Sans reproche, sans remise, sans parler de prix ni d’argent, sans rien promettre de plus que ce que contient l’envoi.`,
    toneHints: [NO_OPENING_HINT, 'court, une seule bulle', 'dans la séduction, jamais commerciale'],
  };
}

/** The brief of a turn with nothing of his to read: a follow-up, her word after a sale, or a message after the media. */
export function quietBriefOf(
  followUp: FollowUpTurn | undefined,
  aftercare: AftercareTurn | undefined,
  afterMedia?: AfterMediaTurn,
): CodeBrief {
  return followUp !== undefined
    ? followUpBrief(followUp)
    : aftercare !== undefined
      ? aftercareBrief(aftercare)
      : afterMedia !== undefined
        ? afterMediaBrief(afterMedia)
        : NEUTRAL_BRIEF;
}

/** « Fais-moi un prix »: a price objection, whatever else the brain read (passe 2 du 26/11, conversation 23). */
export function withDiscountAsked<B extends ShapedBrief>(asked: B, fanText: string): B {
  return discountAsked(asked.intent, fanText)
    ? { ...asked, intent: 'price_objection', objection: 'asks_discount' }
    : asked;
}

/** A trap overrides whatever the brain suggested: she does not play along (agent/domain/traps.ts). */
export function trappedBrief<B extends ShapedBrief>(read: B, trap: TrapAssessment): B {
  return trap.replyBrief === undefined
    ? read
    : {
        ...read,
        action: 'reply',
        replyBrief: trap.replyBrief,
        toneHints: [...(trap.toneHints ?? [])],
      };
}

/**
 * The brief as the cursor lets the voice write it. His age is asked at most once, and never right after he gave it
 * (`ageAsked`): she slows down without asking it again; a fan resumed is asked it by a detour (`resumed`). A flirt she
 * may not take further is still welcomed, in code's words (`COMPLIMENT_BRIEF`).
 */
export function withinCursor<B extends ShapedBrief>(
  brief: B,
  decision: SexualizationDecision,
  ageAsked: boolean,
  resumed = false,
): B {
  if (decision.kind === 'steer_back') {
    const reason =
      decision.reason !== 'age_unconfirmed'
        ? decision.reason
        : ageAsked
          ? 'too_early'
          : resumed
            ? 'age_unconfirmed_resumed'
            : 'age_unconfirmed';
    return { ...brief, action: 'reply', replyBrief: STEER_BACK_BRIEF[reason] };
  }
  if (decision.kind === 'no_opening')
    return brief.intent === 'flirt' && brief.action === 'reply'
      ? {
          ...brief,
          replyBrief: COMPLIMENT_BRIEF,
          toneHints: [...COMPLIMENT_TONE_HINTS, FLIRT_HINT, NO_OPENING_HINT],
        }
      : {
          ...brief,
          toneHints: [...brief.toneHints, ...(brief.intent === 'flirt' ? [FLIRT_HINT] : []), NO_OPENING_HINT],
        };
  if (decision.kind === 'suggestive_only')
    return { ...brief, toneHints: [...brief.toneHints, SUGGESTIVE_HINT] };
  return brief;
}

/** She waited once already: no second wait, a light « tu es revenu ? » (P3-11). */
export function cameBackIfWaited<B extends ShapedBrief>(within: B, waited: boolean): B {
  return waited && within.action === 'wait'
    ? {
        ...within,
        action: 'reply',
        replyBrief: CAME_BACK_BRIEF,
        toneHints: [...within.toneHints, NO_OPENING_HINT],
      }
    : within;
}

/**
 * He asks for her content and she answers with words only: a media he names is never said to exist nor to come. His
 * sales frozen, `FROZEN_MEDIA_BRIEF` already keeps her from speaking of any.
 */
function withNamedMedia<B extends ShapedBrief>(brief: B, salesHeld: boolean): B {
  return brief.intent === 'asks_for_media' && brief.action === 'reply' && !salesHeld
    ? { ...brief, toneHints: [...brief.toneHints, NAMED_MEDIA_HINT] }
    : brief;
}

/**
 * The brief once the offer is decided: the step code decided sets the action (a paid one offers, any other answers);
 * an offer refused is written as an answer, nothing to buy. A brief code already set on this turn (`byCode`: slowing
 * him down, a trap, his coming back) is kept as it is: its rule outranks the sale's (Sécurité, réserve sur #1307).
 */
export function offeredBrief<B extends ShapedBrief>(
  cursored: B,
  scriptStepKind: 'free' | 'paid' | 'bridge' | undefined,
  refused: boolean,
  salesHeld = false,
  byCode = false,
): B {
  const decidedBrief: B =
    scriptStepKind === undefined
      ? cursored
      : { ...cursored, action: scriptStepKind === 'paid' ? 'offer' : 'reply' };
  if (refused) {
    return byCode
      ? { ...cursored, action: 'reply' }
      : withNamedMedia(
          { ...cursored, action: 'reply', replyBrief: refusedOfferBrief(cursored, salesHeld) },
          salesHeld,
        );
  }
  // His sales frozen, he asks for her content and nothing is offered: the same brief, whether the brain proposed an
  // offer or not (eval pass of #1300, « on va y aller à mon rythme »).
  return salesHeld &&
    !byCode &&
    scriptStepKind === undefined &&
    decidedBrief.action === 'reply' &&
    cursored.intent === 'asks_for_media'
    ? { ...decidedBrief, replyBrief: FROZEN_MEDIA_BRIEF }
    : byCode || scriptStepKind !== undefined
      ? decidedBrief
      : withNamedMedia(decidedBrief, salesHeld);
}

/** What the voice writes in the care mode: the code's brief, whatever the brain or a trap suggested (ADR 0088 § 3). */
export function careBrief<B extends ShapedBrief>(read: B): B {
  return { ...read, action: 'reply', replyBrief: CARE_BRIEF, toneHints: [...CARE_TONE_HINTS] };
}

/** The brief she answers from: the care brief, the custom order's answer, or the brief once the offer is decided. */
export function answeredBrief<B extends ShapedBrief>(
  care: boolean,
  read: B,
  customOrder: CustomOrderDecision | undefined,
  offered: B,
): B {
  return care
    ? careBrief(read)
    : customOrder?.kind === 'reply'
      ? {
          ...offered,
          action: 'reply',
          replyBrief: customOrder.brief,
          toneHints: [...offered.toneHints, NO_OPENING_HINT],
        }
      : offered;
}
