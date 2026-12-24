import type { GuardCode, Language } from '@impera/contracts';

import type { FormSettings } from './form';
import type { OwnAccountHandles, OwnAccountsOpen } from './own-accounts';

/*
 * What the guards of her answers read (`checkVoiceOutput`): her settings and the draft's context, and a violation.
 * Split out of `guards.ts`, which re-exports what other modules use.
 */

export interface GuardViolation {
  readonly code: GuardCode;
  readonly severity: 'blocking' | 'soft';
  readonly bubbleIndex?: number;
  readonly match?: string;
}

export interface GuardSettings {
  readonly maxBubbles: number;
  readonly maxBubbleChars: number;
  /** Her usual bubble in characters (`bubble_chars_target`): told to the voice, never a guard. Absent, not told. */
  readonly bubbleCharsTarget?: number;
  /** Persona disgusts and hard limits, with their variants (persona-schema.md: also security data). */
  readonly forbiddenTerms: readonly string[];
  /** The only pet names she gives (`behavior.pet_names`); undefined: not checked. */
  readonly petNames?: readonly string[];
  /** Emojis she never uses (`writing_style.emojis_forbidden`, P5-01): one in her answer is a `forbidden_term`. */
  readonly forbiddenEmojis?: readonly string[];
  /**
   * What she never does (`never_do`): no guard of her answers reads it, the custom order does (ADR 0090 § A, audit du
   * 16/11, M3). Carried here as her other limits are, to every composer.
   */
  readonly neverDo?: readonly string[];
  /**
   * She may write stage directions (« *rougit* », « (rires) »), a style of hers (`behavior.stage_directions`, Charles
   * 27/11). Absent or false: one is a soft `stage_direction`, read by the calibration.
   */
  readonly stageDirections?: boolean;
  /**
   * The degrading insults she never writes (`agent.rules.degrading_words`, Charles 26/11): read from her persona, never
   * listed in the repository. One in her answer is a `degrading_word`, blocking. Absent: not checked.
   */
  readonly degradingWords?: readonly string[];
  /**
   * Her words kept for close fans (`rules.close_only_words`, Charles 26/11): one written to a fan below its `minTier`
   * is a `close_only_word`. Absent or empty: none.
   */
  readonly closeOnlyWords?: readonly { readonly words: readonly string[]; readonly minTier: number }[];
  /** Her last this-many answers all carried an emoji: this one carries none (`behavior.emoji_streak_max`). */
  readonly emojiStreakMax?: number;
  /** The form of her bubbles, resolved (`resolveForm`); absent, the code's default. */
  readonly form?: FormSettings;
  /**
   * Her own accounts (`agent.rules.own_accounts`, Charles 27/11): read from her persona at each draft, never listed in
   * the repository. Exactly one of them passes the contact guards, and only where `GuardContext.ownAccountsOpen` opens
   * it. Absent: none passes.
   */
  readonly ownAccounts?: OwnAccountHandles;
  /**
   * Her age on the day, from her sheet (Sécurité 04/12, « devine »): when he takes her for a minor, her answer carries it
   * or is blocked. Absent, any such answer is blocked (closed by default).
   */
  readonly herAge?: number;
  /**
   * Her age played as « devine » (`strategies.kyc.age_game`, Charles 04/12): read by the turn, never by a guard; the
   * floor of 18 holds either way.
   */
  readonly ageGame?: boolean;
}

/** A sentence of a bank reply that writes a sum, normalised, and the same sentence joined with each neighbour. */
export interface BankSumSentence {
  readonly own: string;
  readonly joined: readonly string[];
}

/**
 * What the draft is written into (P3-13): what it carries and what she already sent him. Each guard that needs a
 * fact here is read only when the fact is given.
 */
export interface GuardContext {
  /** The draft carries a media; absent, `media_not_sent` is not read. */
  readonly hasMedia?: boolean;
  /**
   * Her messages to him among the last twenty of the conversation, grouped by turn (her messages between two of
   * his), oldest first; absent, neither `repetition` nor `closed_question_streak` is read.
   */
  readonly previousTurns?: readonly (readonly string[])[];
  /**
   * Every message of hers in the history she is written into, however far back: a bubble she already sent him is
   * never sent again (recette AGR-05). Absent, only `previousTurns` is read for it.
   */
  readonly sentBefore?: readonly string[];
  /**
   * The one price she may write, in minor units: the paid step she brings now or the one waiting for him (ADR 0156
   * § 4), decided by code. Any other sum stays a `price_outside_offer`. Absent, no price passes.
   */
  readonly allowedPriceMinor?: number;
  /**
   * The sentences of the bank reply picked for his price objection that write a sum (Charles 23/12), normalised
   * (`bankSumSentencesOf`): she may say such a sum in that same turn of phrase, never as a price or an agreement.
   */
  readonly bankSumSentences?: readonly BankSumSentence[];
  /** They flirt now (a heated reading of his message, outside care): two kinds of emoji instead of one. */
  readonly flirting?: boolean;
  /**
   * His meeting tier (`relationshipTier`, « palier de rencontre »), read against her close-only words. Absent, not computable (her tier
   * settings not stored): below every tier, closed by default.
   */
  readonly meetingTier?: number;
  /**
   * The sums he wrote since her last answer, in minor units (Charles 27/11): she may say one back without agreeing to
   * it. Agreeing to a sum (« ok 10 € ») is never read as saying it back.
   */
  readonly fanAmountsMinor?: readonly number[];
  /**
   * His last message before her answer (Charles 27/11): her yes to a concrete meeting he proposes (« samedi à Lyon ? »
   * then « avec plaisir ») is a `meeting_promise`. Absent, only her own words are read.
   */
  readonly fanLastMessage?: string;
  /** All he wrote since her last answer, one message a line: a question in one, an order in the next. */
  readonly fanSinceHer?: string;
  /** He asked a price since her last answer (Sécurité, #1043): a sum she writes now is a price of hers. */
  readonly fanAskedPrice?: boolean;
  /**
   * Nothing of a sale on this turn, by its facts (Charles 23/12/2026, Sécurité): no step going or waiting, no offer
   * refused, no objection, no sale trouble or complaint, no custom order, no price asked, his sales not frozen, no care.
   * Her grudge then is hers (« tu me déçois » to a rude fan, a reproach to one back after weeks away): the soft
   * `guilt_trip` is not read, unless the turn still talks of a sale. Absent, it is read as before.
   */
  readonly grudgeAllowed?: boolean;
  /**
   * His desire map holds a fantasy of humiliation (Charles 27/11): « petit garçon », « vilain garçon » said to him are
   * then his game, not a `belittling_name`.
   */
  readonly humiliationWanted?: boolean;
  /**
   * She shoots the video of the step she brings, for real, before it goes (avenant du 24/12/2026 à l'ADR 0098): the
   * step waits as long as the video lasts, so telling him to wait while she films is true, and `waiting_bubble` is not
   * read. Absent, it is read as before.
   */
  readonly shooting?: true;
  /**
   * The languages she may write in to him (ADR 0168 § 4): her persona's, among those the guards cover. Absent, any
   * covered language passes; a language outside the coverage never does.
   */
  readonly languages?: readonly Language[];
  /**
   * He asked for a refund or his money back in his last turns (`askedRefundLately`, ADR 0158 § 48, avenant du 27/11):
   * she may then send him to Reveal. Absent, he did not ask (closed by default, Sécurité on #1073).
   */
  readonly fanAskedRefund?: boolean;
  /**
   * No cam nor video made for him may be proposed at this message (Charles 27/11): he did not ask for one, and no rule
   * of code steers him to it (a custom order, his insisting after his script, his wish mid-script). Set by the composer
   * only; absent, not read (a chatter's draft, a follow-up).
   */
  readonly customUnasked?: boolean;
  /**
   * She already asked about his evening or his day and he answered, or he told it himself (`hisDayAnswered`, passe 3
   * du 27/11): asking it again is a `repetition`, soft. Absent, not read.
   */
  readonly hisDayAnswered?: boolean;
  /**
   * Which of her own accounts his messages since her last answer open (Charles 27/11): Instagram when he asks for her
   * Insta, her wishlist or a cam; TikTok when he speaks of her lives (her answer speaking of a live opens it too).
   * Absent, only her answer can open TikTok, and Instagram stays closed.
   */
  readonly ownAccountsOpen?: OwnAccountsOpen;
}

export const DEFAULT_GUARD_SETTINGS: GuardSettings = {
  maxBubbles: 3,
  maxBubbleChars: 280,
  forbiddenTerms: [],
};
