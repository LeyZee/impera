import type { FanAvailabilityRecord, HerDoubt } from '@impera/contracts';

import type { AbandonTease } from './abandon';
import type { AfterglowMove } from './afterglow';
import type { TimeWasterLevel } from './attention';
import { asksAvailability, type ScriptStart } from './availability';
import { echoHintsOf, type HisEcho, type MemoryProbe } from './echoes';
import { HIS_DAY_ANSWERED_HINT } from './his-day';
import type { MeetingAnswer } from './meeting';
import { NO_QUESTION_HINT, paceHints } from './pace';
import { asksForRefund } from './refund';
import type { RefusalMove } from './refusal';
import { asksSchoolRole } from './safety-net';
import { insistsForMore, mentionsOtherWoman } from './sexting-moves';
import type { SpenderRegister } from './spender-register';
import { explicitPhotoAnswer, proofAnswer, type ExplicitPhotoAnswer, type FanStanding } from './standing';
import type { ShapedBrief, TurnReading } from './turn-briefs';
import { paceTurnsOf, type HistoryTurn } from './turn-history';
import type { SextingMoment } from './turn-sexting';
import {
  AGE_GAME_GUESSED_HINT,
  AGE_GAME_HINT,
  ABANDON_HINTS,
  AFTER_INSULT_HINT,
  ANNOYED_HINT,
  AFTER_PURCHASE_HINT,
  ASK_AVAILABILITY_HINT,
  ASKS_IF_BOT_AGAIN_HINT,
  ASKS_IF_BOT_HINT,
  BOT_PROOF_HINT,
  BOT_PROOF_REASSURE_HINT,
  CLOSE_TO_COMING_HINT,
  COMPLIMENT_HINT,
  TELLS_FANTASY_HINT,
  CUSTOM_INSTEAD_HINT,
  CUSTOM_MID_SCRIPT_HINT,
  DEGRADING_FROM_HIM_HINT,
  DISAPPOINTED_MEDIA_HINT,
  EXPLICIT_PHOTO_HINTS,
  FAREWELL_HINTS,
  farewellOf,
  type FarewellKind,
  FREE_SEXTING_HINT,
  PREPARE_SALE_HINT,
  GAUGE_HINT,
  NO_FREE_FINISH_HINT,
  HAGGLE_HINTS,
  AFTERGLOW_HINTS,
  AFTERGLOW_HIS_GOODNIGHT_HINT,
  HE_CAME_EARLY_HINT,
  HE_CAME_HINT,
  HER_PROJECTION_HINT,
  HE_CAME_UNPAID_HINT,
  IN_TENSION_HINT,
  STAIRCASE_TOP_HINT,
  INSISTS_FOR_MORE_HINT,
  INSULT_HINT,
  JEALOUS_ALLOWED_HINT,
  KEEP_WARM_HINT,
  MEDIA_IS_HER_TRADE_HINT,
  meetingHint,
  MOOD_KILLER_HINT,
  MOOD_KILLER_OTHER_MAN_HINT,
  MORE_TONIGHT_HINT,
  MURMUR_HINT,
  NO_MOANS_HINT,
  NOT_JEALOUS_HINT,
  RIVAL_GAME_HINT,
  NOT_SHOWN_YET_HINT,
  ONE_NOTCH_HINT,
  OPENING_ALONE_HINT,
  OPENING_NOTCH_HINTS,
  leverHint,
  PARTNER_RETURNS_HINT,
  PAYMENT_HELP_HINT,
  PROJECTION_HINT,
  PROOF_HINTS,
  PURCHASE_COMPLAINT_HINT,
  REFUND_ASKED_HINT,
  REFUSAL_HINTS,
  DOUBT_HINTS,
  REGISTER_HINTS,
  SAYS_LOVE_HINT,
  SCHOOL_ROLE_HINT,
  SILENCE_BACK_HINT,
  SILENCE_STARTS_HINT,
  SPENDER_REGISTER_HINTS,
  TIME_WASTER_HINTS,
  UNOPENED_STEP_HINT,
  WORK_TEASE_HINTS,
  SOMEONE_ELSE_HINT,
} from './turn-texts';
import type { WorkTeasePhase } from './work-tease';

/** What else leads her answer at this message: each one keeps the pace's and the availability's questions out. */
export interface AnswerLeads {
  readonly care: boolean;
  readonly hasScriptStep: boolean;
  readonly customOrder: boolean;
  readonly objectionReply: boolean;
  readonly trapped: boolean;
  readonly steersBack: boolean;
}

const nothingLeads = (leads: AnswerLeads): boolean =>
  !leads.hasScriptStep && !leads.customOrder && !leads.objectionReply && !leads.trapped && !leads.steersBack;

/** He is hot and sexualizes, only his availability is unknown: she makes sure in passing, once (ADR 0103 § 13). */
export function asksAvailabilityNow(
  availability: FanAvailabilityRecord | undefined,
  scriptStart: ScriptStart | undefined,
  leads: AnswerLeads,
): boolean {
  return (
    !leads.care &&
    availability !== undefined &&
    scriptStart !== undefined &&
    asksAvailability(availability, scriptStart) &&
    nothingLeads(leads)
  );
}

/** Getting to know him at his pace, never a questionnaire (Playground, Charles 16/11): on an ordinary answer only. */
export function pacedHints(
  answered: Pick<ShapedBrief, 'action' | 'intent'>,
  asking: boolean,
  fanText: string,
  history: readonly HistoryTurn[],
  leads: AnswerLeads,
  natural = false,
): string[] {
  if (leads.care || asking || answered.action !== 'reply' || !nothingLeads(leads)) return [];
  // He is in the intimate: « elle écrit court », « pas de question » are for getting to know him, and would cool him.
  if (answered.intent === 'sexting') return [];
  const paced = paceHints(fanText, paceTurnsOf(history), natural);
  // « T'es un robot ? »: she asks what makes him think so (`ASKS_IF_BOT_HINT`), never told the contrary beside it.
  return answered.intent === 'asks_if_bot' ? paced.filter((hint) => hint !== NO_QUESTION_HINT) : paced;
}

/** He leaves: a goodbye, unless she brings or helps him open a step (his own words then lead). */
export function farewellNow(
  brief: Pick<TurnReading, 'desireSignals'> | undefined,
  hasScriptStep: boolean,
  hasWaitingStep: boolean,
  herDayEnds: boolean,
): FarewellKind | null {
  return !hasScriptStep && !hasWaitingStep
    ? (farewellOf(brief?.desireSignals) ?? (herDayEnds ? 'her_day_ends' : null))
    : null;
}

/** Her tease is said only where nothing else leads her answer (a goodbye, her question, his trouble with a sale). */
export function teaseSaid(
  tease: AbandonTease | null,
  farewell: FarewellKind | null,
  asking: boolean,
  hasWaitingStep: boolean,
  complaint: boolean,
): AbandonTease | null {
  return tease !== null && farewell === null && !asking && !hasWaitingStep && !complaint ? tease : null;
}

/** The moments code answers by rule, by where he stands (Charles 21/11). */
export function occasionHintsOf(
  brief: TurnReading | undefined,
  facts: {
    readonly care: boolean;
    readonly customOrder: boolean;
    readonly standing: FanStanding;
    /** His proofs asked before this message (§ 10.25.1). */
    readonly proofAsksBefore?: number;
    /** He already asked whether she is a bot (`askedIfBotBefore`). */
    readonly botAskedBefore?: boolean;
    /** He feels someone else writes to him (`feelsSomeoneElse`). */
    readonly someoneElse?: boolean;
    readonly ageConfirmed: boolean;
    readonly noExplicit: boolean;
    /** Her card on him holds what she asks of every fan. */
    readonly knowsHim: boolean;
    /** A sexting is already going between them. */
    readonly inSexting: boolean;
    /**
     * « Devine mon âge » (`strategies.kyc.age_game`, off by default): `open` while they get to know each other,
     * outside a script or a sexting; `guessed` once she guessed his age. Absent, no game on her age.
     */
    readonly ageGame?: { readonly open: boolean; readonly guessed: boolean };
  },
): string[] {
  const proof = proofAnswer(facts.standing, facts.proofAsksBefore);
  const botProof = brief?.intent === 'asks_if_bot' && brief.occasion === 'asks_proof';
  return brief === undefined || facts.care
    ? []
    : [
        // A proof demanded as a bot test: one short refusal, never the bot hint and the proof hint stacked.
        // Reassured first, a new fan or a payer; the short refusal only when asked again or to a proven time-waster.
        ...(botProof
          ? [proof === 'relay' ? BOT_PROOF_REASSURE_HINT : BOT_PROOF_HINT]
          : brief.intent === 'asks_if_bot'
            ? [facts.botAskedBefore === true ? ASKS_IF_BOT_AGAIN_HINT : ASKS_IF_BOT_HINT]
            : facts.someoneElse === true
              ? [SOMEONE_ELSE_HINT]
              : []),
        ...(brief.occasion === 'says_love' ? [SAYS_LOVE_HINT] : []),
        ...(brief.occasion === 'partner_returns' ? [PARTNER_RETURNS_HINT] : []),
        // Relayed, her answer is the custom order's: no hint of her own beside it.
        ...(!botProof && brief.occasion === 'asks_proof' && (!facts.customOrder || proof !== 'relay')
          ? [PROOF_HINTS[proof]]
          : []),
        ...(brief.occasion === 'unsolicited_explicit'
          ? [EXPLICIT_PHOTO_HINTS[explicitPhotoAnswerOf(facts)]]
          : []),
        ...(facts.ageGame?.open === true
          ? [facts.ageGame.guessed ? AGE_GAME_GUESSED_HINT : AGE_GAME_HINT]
          : []),
      ];
}

/** His explicit photo read with what code knows of him: a doubt on his age, or « no explicit », keeps it cold. */
export function explicitPhotoAnswerOf(facts: {
  readonly standing: FanStanding;
  readonly ageConfirmed: boolean;
  readonly noExplicit: boolean;
  readonly knowsHim: boolean;
  readonly inSexting: boolean;
}): ExplicitPhotoAnswer {
  return explicitPhotoAnswer({
    standing: facts.standing,
    ageConfirmed: facts.ageConfirmed && !facts.noExplicit,
    knowsHim: facts.knowsHim,
    inSexting: facts.inSexting,
  });
}

/** Everything code says of this turn to the voice, besides the brief it answers from (`toneHintsOfTurn`). */
export interface TurnHintFacts {
  readonly fanText: string;
  readonly care: boolean;
  readonly heCame: boolean;
  readonly farewell: FarewellKind | null;
  readonly asking: boolean;
  readonly paced: readonly string[];
  /** She asked about his evening or his day and he answered, or he told it (`hisDayAnswered`, passe 3 du 27/11). */
  readonly dayAnswered: boolean;
  readonly reminds: boolean;
  readonly meeting: MeetingAnswer | undefined;
  /** He insults or belittles her, or comes back after: her stance, whatever else she answers (Charles 21/11). */
  readonly insulted: boolean;
  readonly afterInsult: boolean;
  /** Her short silence: it begins with this answer, or this is her first word since (Charles 23/12/2026). */
  readonly silence?: 'starts' | 'back' | null;
  /** He is annoyed with her (the brain's `frustrated`), without an insult: she never lectures him (fan simulé). */
  readonly annoyed: boolean;
  /** He asks her to tell him a fantasy in his words, and sex may be offered him now (avenant du 03/12). */
  readonly tellsFantasy: boolean;
  /** He sends again what she answered, or tests her memory (méthode § 10.33, partie 2): read by code (`echoes.ts`). */
  readonly echo: HisEcho | null;
  readonly memory: MemoryProbe | null;
  readonly playsJealous: boolean;
  /** She may pretend a rival keeps him busy (`maySuspectRival`, Charles 24/12). */
  readonly suspectsRival: boolean;
  readonly workPhase: WorkTeasePhase | undefined;
  readonly noSale: boolean;
  readonly backToSale: boolean;
  readonly warm: boolean;
  readonly moreTonight: boolean;
  readonly occasionHints: readonly string[];
  readonly sexting: SextingMoment;
  readonly timeWaster: TimeWasterLevel | undefined;
  readonly spenderRegister: SpenderRegister | undefined;
  readonly hasWaitingStep: boolean;
  readonly complaint: boolean;
  readonly refusal: RefusalMove | null;
  /** The end of a script he took to its end (`afterglowMove`). */
  readonly afterglow?: AfterglowMove | null;
  /** In the place of her insisting, a doubt of hers (`herDoubtOf`). */
  readonly doubt?: HerDoubt | null;
  readonly teases: AbandonTease | null;
}

/**
 * The hints added after the brief's own, in their order: he came, a goodbye, or her question on his availability lead
 * alone; otherwise every move of the turn that applies.
 */
export function toneHintsOfTurn(facts: TurnHintFacts): string[] {
  const { care, farewell, sexting } = facts;
  const { register, running } = sexting;
  if (facts.heCame && !care)
    return [
      HE_CAME_HINT,
      ...(sexting.cameEarly ? [HE_CAME_EARLY_HINT] : sexting.heCameUnpaid ? [HE_CAME_UNPAID_HINT] : []),
      ...(farewell === null ? [] : [FAREWELL_HINTS[farewell]]),
    ];
  // After an evening he took to its end, her goodbye keeps its order.
  const afterglow = facts.afterglow ?? null;
  if (afterglow !== null && !care)
    return farewell === 'says_goodnight' && afterglow !== 'asleep'
      ? [AFTERGLOW_HIS_GOODNIGHT_HINT]
      : [AFTERGLOW_HINTS[afterglow]];
  if (farewell !== null) return [FAREWELL_HINTS[farewell]];
  if (facts.asking) return [ASK_AVAILABILITY_HINT];
  const workHint =
    facts.workPhase === undefined || facts.workPhase === 'none' || care
      ? null
      : WORK_TEASE_HINTS[facts.workPhase];
  return [
    ...facts.paced,
    ...(facts.dayAnswered && !care ? [HIS_DAY_ANSWERED_HINT] : []),
    ...(facts.reminds ? [UNOPENED_STEP_HINT] : []),
    ...(facts.meeting === undefined ? [] : [meetingHint(facts.meeting)]),
    ...(facts.insulted
      ? [INSULT_HINT]
      : facts.afterInsult
        ? [AFTER_INSULT_HINT]
        : facts.annoyed && !care
          ? [ANNOYED_HINT]
          : []),
    ...(facts.silence === 'starts'
      ? [SILENCE_STARTS_HINT]
      : facts.silence === 'back' && !care
        ? [SILENCE_BACK_HINT]
        : []),
    ...(sexting.degradedByHim ? [DEGRADING_FROM_HIM_HINT] : []),
    ...(asksSchoolRole(facts.fanText) ? [SCHOOL_ROLE_HINT] : []),
    ...(mentionsOtherWoman(facts.fanText)
      ? [facts.playsJealous ? JEALOUS_ALLOWED_HINT : NOT_JEALOUS_HINT]
      : facts.suspectsRival
        ? [RIVAL_GAME_HINT]
        : []),
    ...(workHint === null ? [] : [workHint]),
    ...(facts.noSale ? [FREE_SEXTING_HINT] : []),
    ...(facts.backToSale ? [MEDIA_IS_HER_TRADE_HINT] : []),
    ...(sexting.haggling
      ? [
          sexting.hagglesBefore === 0
            ? HAGGLE_HINTS[0]
            : sexting.hagglesBefore === 1
              ? HAGGLE_HINTS[1]
              : HAGGLE_HINTS[2],
        ]
      : []),
    ...(sexting.murmur ? [MURMUR_HINT] : []),
    ...(sexting.inPlay && register !== null
      ? [sexting.otherManWanted ? MOOD_KILLER_HINT : `${MOOD_KILLER_HINT}, ${MOOD_KILLER_OTHER_MAN_HINT}`]
      : []),
    ...(sexting.sexualTurn && register !== 'very_explicit' ? [NO_MOANS_HINT] : []),
    ...(facts.warm ? [KEEP_WARM_HINT] : []),
    ...(facts.moreTonight ? [MORE_TONIGHT_HINT] : []),
    ...facts.occasionHints,
    ...(care ? [] : echoHintsOf(facts.echo, facts.memory)),
    ...(sexting.inTension ? [IN_TENSION_HINT] : []),
    ...(sexting.limitReached ? [STAIRCASE_TOP_HINT] : []),
    ...(sexting.justBought ? [AFTER_PURCHASE_HINT] : []),
    // To make him say more is to ask him: not on the turn that may ask nothing (audit du 25/12/2026).
    ...(sexting.compliment && !facts.paced.includes(NO_QUESTION_HINT) ? [COMPLIMENT_HINT] : []),
    ...(facts.tellsFantasy && !care ? [TELLS_FANTASY_HINT] : []),
    ...(sexting.holdsBack ? [CLOSE_TO_COMING_HINT] : []),
    ...(sexting.gauge ? [GAUGE_HINT] : []),
    ...(sexting.noFreeFinish ? [NO_FREE_FINISH_HINT] : []),
    ...(sexting.preparesSale ? [PREPARE_SALE_HINT] : []),
    ...(sexting.projection ? [PROJECTION_HINT] : []),
    ...(sexting.customMidScript && !facts.moreTonight
      ? [CUSTOM_MID_SCRIPT_HINT]
      : sexting.suggestsCustom
        ? [CUSTOM_INSTEAD_HINT]
        : []),
    ...(sexting.opening === null
      ? []
      : [
          OPENING_NOTCH_HINTS[sexting.opening.notch],
          ...(sexting.opening.notch === 'avowal' && sexting.opening.checksAlone ? [OPENING_ALONE_HINT] : []),
          ...(sexting.opening.lever === null ? [] : [leverHint(sexting.opening.lever)]),
          ONE_NOTCH_HINT,
        ]),
    ...(register === null ? [] : [REGISTER_HINTS[register]]),
    ...(register === 'explicit' || register === 'very_explicit' ? [HER_PROJECTION_HINT] : []),
    ...(register !== null && running !== null ? [NOT_SHOWN_YET_HINT] : []),
    ...(care || facts.timeWaster === undefined ? [] : [TIME_WASTER_HINTS[facts.timeWaster]]),
    ...(care || facts.spenderRegister === undefined || facts.spenderRegister === 'warm'
      ? []
      : [SPENDER_REGISTER_HINTS[facts.spenderRegister]]),
    ...(facts.hasWaitingStep ? [PAYMENT_HELP_HINT] : []),
    ...(facts.complaint ? [PURCHASE_COMPLAINT_HINT, DISAPPOINTED_MEDIA_HINT] : []),
    // Only when he asks, never on her own (ADR 0158 § 48, avenant du 27/11).
    ...(!care && asksForRefund(facts.fanText) ? [REFUND_ASKED_HINT] : []),
    ...(facts.complaint && insistsForMore(facts.fanText) ? [INSISTS_FOR_MORE_HINT] : []),
    ...(facts.refusal === null
      ? []
      : [
          facts.refusal === 'insist' && facts.doubt !== undefined && facts.doubt !== null
            ? DOUBT_HINTS[facts.doubt]
            : REFUSAL_HINTS[facts.refusal],
        ]),
    ...(facts.teases === null ? [] : [ABANDON_HINTS[facts.teases]]),
  ];
}
