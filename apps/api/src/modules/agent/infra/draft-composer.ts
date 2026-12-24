import type {
  AfterSaleType,
  AgentHours,
  CustomPriceGrid,
  DatedRanges,
  AlertTrigger,
  CopilotTrace,
  DraftTranslation,
  FanFlags,
  FanSign,
  FanTier,
  StaircaseSetting,
  HandoffCause,
  Language,
  AgeSignKind,
  MediaDescription,
  MediaFlag,
  MeetingTierSettings,
  MessageOrigin,
  ObjectionReplies,
  OpenCustomOrder,
  PaidCamTime,
  Result,
  ScriptAfterMediaTrigger,
} from '@impera/contracts';
import { ConversationIdSchema, err } from '@impera/contracts';
import {
  BRAIN_ALERTS_MAX,
  brainAlertId,
  type Brief,
  type ConversationTurn,
  type LlmFailure,
  type LlmGateway,
} from '@impera/llm';

import {
  briefAlerts,
  keywordAlerts,
  noticeOf,
  phraseAlerts,
  settleAlerts,
  type AlertNotice,
  type AlertSettings,
  type FiredAlert,
  type PhraseAlert,
} from '../domain/alerts';
import type { TimeWasterLevel } from '../domain/attention';
import type { FanAvailabilityRecord } from '../domain/availability';
import { helpBubble, helpLanguageOf } from '../domain/care';
import { copilotTrace } from '../domain/copilot-trace';
import { herDayEndsSoon } from '../domain/day-end';
import { desireMoved, desireScore, measureDesire, type DesireReading } from '../domain/desire';
import { followUpDecision } from '../domain/follow-up';
import { secondLookAllowed } from '../domain/guard-confirm';
import {
  holdDecision,
  riskCauseOf,
  isCareRisk,
  protectionFor,
  protectionWhileAnswering,
  waitRetryAt,
  type HoldDecision,
} from '../domain/hold';
import { withoutOrders } from '../domain/injection';
import type { LanguageDecision } from '../domain/language';
import type { MeetingAnswer } from '../domain/meeting';
import type { PickedObjectionReply } from '../domain/objections';
import { originNote } from '../domain/origin';
import { offerSignals, type OfferLimits } from '../domain/policy';
import {
  relationshipStartOf,
  resumedModeOf,
  type ResumedKycSettings,
  type RelationshipStart,
  type ResumedFacts,
  type ResumedMode,
} from '../domain/resumed';
import { ageHintOf, safetySigns, statesMinor, type SafetySign } from '../domain/safety-net';
import { NO_SALE_TROUBLE, type SaleTroubleKind, type SaleTroubleSeen } from '../domain/sale-trouble';
import {
  scriptStepsHeld,
  type PlatformScriptView,
  type ScriptHistoryView,
  type ScriptRun,
} from '../domain/script-run';
import { silentBridgeTurn, type ScriptJournalEvent, type ScriptTurn } from '../domain/script-turn';
import type { SexualizationLimits } from '../domain/sexualization';
import { brainEndsSilence } from '../domain/short-silence';
import { fanSignsOf } from '../domain/signs';
import { spenderRegisterOf } from '../domain/spender-register';
import type { FanStanding } from '../domain/standing';
import { afterMediaApplies, afterMediaText } from '../domain/step-texts';
import { handoffCauseOf } from '../domain/traps';
import type { HerRecentMessage } from '../domain/worn';

import {
  composeTurn,
  type ComposedTurn,
  type ComposeTurnInput,
  type ComposerPersona,
  type OfferInput,
  type ScriptsInput,
} from './compose';
import { voiceStepOf } from './compose-voice';
import type { FanLimits, MinorAlert } from './fan-limits';

/**
 * The agent seen by `conversation.respond` (conversations' `DraftComposer` port, matched by shape: `agent` does
 * not import `conversations`). The draft waits for a human: the composer never sends anything.
 */
/** His own words, not an opener he chose (ADR 0110 § 1): what code measures of him. */
const ownWords = (m: { readonly origin?: MessageOrigin | null }): boolean => m.origin !== 'hook';

/** When an automation of the platform last wrote to him (ADR 0110 § 6); nothing when none did in the history. */
function lastAutomationOf(history: AgentComposeInput['history']): { lastAutomationAt?: Date } {
  const last = history.findLast(
    (m) => m.direction === 'outbound' && (m.origin === 'welcome' || m.origin === 'expiration_reminder'),
  );
  return last === undefined ? {} : { lastAutomationAt: last.at };
}

/** Her meeting tiers as `composeTurn` reads them (guide 26/11); nothing when the owner set none. */
function meetingTiersOf(input: { readonly fan: { readonly meetingTiers?: MeetingTierSettings } }): {
  meetingTiers?: MeetingTierSettings;
} {
  return input.fan.meetingTiers === undefined ? {} : { meetingTiers: input.fan.meetingTiers };
}

/** His turn or hers, with what code says of an automation or a story reply (ADR 0110). */
/**
 * When they started and, for a fan resumed, his mode (« fan repris », 03/12/2026): never his first message Impera holds
 * when his conversation existed before Impera.
 */
function relationshipOfFan(
  input: Pick<AgentComposeInput, 'fan' | 'now'>,
  timeZone: string,
  settings: ResumedKycSettings | undefined,
): RelationshipStart & { resumed?: ResumedMode } {
  const mode = resumedModeOf(input.fan, input.now, timeZone, settings);
  return { ...relationshipStartOf(input.fan, input.now), ...(mode !== undefined && { resumed: mode }) };
}

function withOriginNote(origin: MessageOrigin | null | undefined): { originNote?: string } {
  const note = originNote(origin);
  return note === undefined ? {} : { originNote: note };
}

/** He bought something since her last answer (or before any): her short silence never follows a purchase. */
function boughtSinceHerAnswer(input: AgentComposeInput): boolean {
  const bought = input.fan.lastPurchaseAt;
  if (bought === undefined || bought === null) return false;
  const herLast = input.history.findLast((message) => message.direction !== 'inbound')?.at;
  return herLast === undefined || bought.getTime() >= herLast.getTime();
}

/** A proof he asks her, whoever he is: counted for his third doubt (method § 10.25.1). */
const proofAsked = (occasion: string | undefined): FanSign[] =>
  occasion === 'asks_proof' ? ['asks_proof'] : [];

export interface AgentComposeInput {
  /** Aborted when the turn is over before its answer (he wrote again): no new call to the AI after it. */
  readonly abandoned?: AbortSignal;
  /** He is a time-waster at this level (ADR 0135), read by code before the AI; absent, he is not. */
  readonly timeWaster?: TimeWasterLevel;
  /** He meets her rule in its control group (ADR 0135 § E): answered as usual, his signs still read. */
  readonly timeWasterControl?: true;
  /** Where he stands, read by `conversations` with her rule (ADR 0135): one reading for the proof, his photo, her rhythm. */
  readonly standing?: FanStanding;
  /** His proofs asked before this message (method § 10.25.1). */
  readonly proofAsksBefore?: number;
  /**
   * Her short silence (Charles 23/12/2026), read by `conversations`: when her last one for him began, and whether this
   * answer is her first word since one ended. Absent, none was ever kept. `holding`: it still holds at this message,
   * so the brain alone reads him (Sécurité 23/12/2026), and the voice writes nothing unless a risk ends it.
   */
  readonly shortSilence?: {
    readonly lastSince: Date | null;
    readonly backFrom: boolean;
    readonly holding?: true;
  };
  readonly creatorId: string;
  readonly conversationId: string;
  readonly fanId: string;
  readonly draftId: string;
  /** Carried to the events the policy writes (a limit set on a risk). */
  readonly correlationId: string;
  readonly now: Date;
  /** Where the conversation lives on the platform: the connector fetches his media there. */
  readonly platformAccountId?: string;
  readonly platformConversationId?: string;
  readonly history: readonly {
    readonly direction: 'inbound' | 'outbound';
    readonly text: string;
    readonly at: Date;
    /** Its id on the platform: a media link expires, a fresh one is read on the message. */
    readonly platformMessageId?: string;
    /** The media the message carries (photo, video, voice note), as `conversations` read them. */
    readonly media?: readonly HistoryMedia[];
    /** Which automation of the platform wrote it, or his reply to a story (ADR 0110); absent or null otherwise. */
    readonly origin?: MessageOrigin | null;
  }[];
  readonly fan: {
    readonly notes: readonly string[];
    /** The age his card gives, a whole number (`fans`, field `age`); absent when it gives none. */
    readonly cardAge?: number;
    /**
     * His card's age was stated, by him or by a human (`declared` or `noted`), never only guessed by the brain: an
     * adult one then confirms his age (Charles, 16/11).
     */
    readonly cardAgeStated?: boolean;
    /** Read by the brain alone (ADR 0085 § 9): when he has money, his attachment, his moods. */
    readonly brainNotes?: readonly string[];
    /** Her memory of him (ADR 0198 § 4), one line each; absent or empty: none. */
    readonly memories?: readonly string[];
    readonly spentMinor: number;
    readonly firstMessageAt: Date | null;
    /**
     * His conversation existed before Impera (« fan repris », 03/12/2026), with his seniority as the platform gave it;
     * absent or `null`, he is not resumed.
     */
    readonly resumed?: ResumedFacts | null;
    /** The lines of his card (`KycSlot`) with a value, and when the latest was learned: his mode when resumed. */
    readonly kycKnown?: readonly string[];
    readonly kycLearnedAt?: readonly Date[];
    /**
     * His tier in « Fans » (`fanTierOf`, the owner's thresholds), when the caller reads it: good, very good or whale
     * makes him eligible to a sexting without a sale (Charles 26/11); absent or `null`, she is warm as with everyone
     * (ADR 0132) and his scripts alone decide.
     */
    readonly tier?: FanTier | null;
    /** His last purchase in her sales register (ADR 0128 § 1); absent, not read. */
    readonly lastPurchaseAt?: Date | null;
    /**
     * His biggest single paid message, in cents (ADR 0098, avenant du 27/11/2026): the cap of a script's first paid
     * step. `null` never bought; absent, not read: no cap.
     */
    readonly biggestPurchaseMinor?: number | null;
    /** The agency's staircase settings for her (ADR 0098, avenant du 27/11/2026); absent, only the strict rise. */
    readonly staircase?: StaircaseSetting;
    /**
     * Her meeting tiers (guide 26/11), read by `conversations` with his figures: his tier when he asks to see her, and
     * whether her close-only words are open to him. Absent, he never goes past the second.
     */
    readonly meetingTiers?: MeetingTierSettings;
  };
  /** His desire score as stored on the conversation (P3-12), and when it was counted; absent, he starts at 0. */
  readonly desire?: { readonly score: number; readonly at: Date };
  /**
   * Her hours (P3-14), as `creators.agent_hours` reads them; absent, the defaults. Whether she answers now is the
   * worker's call; here they set her night and when a follow-up may go out.
   */
  readonly hours?: AgentHours;
  /** Her dated exceptions (ADR 0148 § 3): when a follow-up may go out, a date that has one follows its ranges. */
  readonly exceptions?: DatedRanges;
  /** How many times she already waited for his last message (P3-11): from 1, she does not wait again. */
  readonly waited?: number;
  /** A follow-up on his silence (P3-10), not an answer to a message of his. */
  readonly followUp?: {
    /** The index of her delay, from 0. */
    readonly step: number;
    readonly steps: number;
    /** His last message: the silence it follows up on. */
    readonly silentSince: Date;
  };
  /**
   * Her word after a sale of his (ADR 0156 § 2): a step he bought or a tip, not an answer to a message of his. Written
   * like a follow-up, at the hours a follow-up may go out.
   */
  readonly aftercare?: {
    readonly saleType: AfterSaleType;
    /** When he paid. */
    readonly occurredAt: Date;
    /** The second pass: he stayed silent, the bridge that follows his step is offered once (avenant du 24/12/2026). */
    readonly bridge?: true;
  };
  /**
   * A message after the media of a step of her script (ADR 0112 § 9 bis): « juste après », or the one nudge of a paid
   * step, not an answer to a message of his. Written like a follow-up from the agency's base text of that step; never
   * put off.
   */
  readonly afterMedia?: {
    readonly trigger: ScriptAfterMediaTrigger;
    readonly scriptRef: string;
    readonly stepRef: string;
    readonly stepIndex: number;
    readonly stepSentAt: Date;
  };
  /** A custom order of his already waits for the team (ADR 0090 § A): she does not open another. */
  readonly customOrderOpen?: boolean;
  /**
   * His custom order as the custom-orders module keeps it (ADR 0159 § A.2), read in the turn's first transaction:
   * `null`, none open. Absent, no order is kept and she answers as before (ADR 0090 § A).
   */
  readonly openCustomOrder?: OpenCustomOrder | null;
  /** His cams paid and still to give: their hour is told again when he asks (Charles 23/12). Absent: none. */
  readonly paidCams?: readonly PaidCamTime[];
  /** The replies of her objection bank he already received (ADR 0090 § B): never twice. */
  readonly usedObjectionReplies?: readonly string[];
  /** His latest script run, open or ended (ADR 0098); `null` when he never had one. */
  readonly scriptRun?: ScriptRun | null;
  /**
   * His runs before `scriptRun` that went cold, and how many times she teased him about `scriptRun` when he left it
   * (Charles 20/11). Absent: none, never.
   */
  readonly scriptAbandon?: { readonly earlier: readonly ScriptRun[]; readonly teased: number };
  /** His availability as the conversation keeps it (ADR 0103, amendement du 13/11); `null` before the first. */
  readonly fanAvailability?: FanAvailabilityRecord | null;
  /**
   * The care mode open on this conversation (ADR 0088), as `conversations` stores it: she answers him with care
   * whatever he writes, until a manager or the owner closes it. `helpGiven`: the help bubble already went out in it.
   */
  readonly care?: { readonly since: Date; readonly helpGiven: boolean };
  /** When she last answered a sale gone wrong for him (ADR 0156 § 4 and § 7), as the journal keeps it. */
  readonly saleTrouble?: SaleTroubleSeen;
  /** What she already answered him about meeting her, and how close he is (Charles 21/11); absent, nothing given. */
  readonly meeting?: ComposeTurnInput['meeting'];
  /**
   * Her last outgoing messages to all her fans, newest first, each with its conversation: her worn phrases (passe 2 du
   * 26/11), counted across fans only. Absent: none read.
   */
  readonly herRecent?: readonly HerRecentMessage[];
}

/** A run that changed at this message, with its journal (ADR 0098 § 2). */
interface ScriptRunChange {
  readonly run: ScriptRun;
  readonly events: readonly ScriptJournalEvent[];
}

interface HistoryMedia {
  readonly kind: string;
  readonly platformMediaId?: string;
  /** Behind a price: nobody can open it to look. */
  readonly isLocked?: boolean;
}

/** One media of his to look at: what the platform calls it, in the message and conversation it came in. */
export interface MediaToSee {
  readonly creatorId: string;
  readonly conversationId: string;
  readonly platformAccountId: string;
  readonly platformConversationId: string;
  readonly platformMessageId: string;
  readonly platformMediaId: string;
  readonly kind: 'image' | 'video';
}

/** The vision seen by the composer: the file fetched from the platform, then described (`media` module). */
export interface MediaSight {
  see(media: MediaToSee): Promise<Result<MediaDescription, string>>;
}

/** His desire score after his message, only when it changed (P3-12): `conversations` journals and projects it. */
type ScoredDesire = Pick<DesireReading, 'before' | 'score' | 'signals' | 'weightsVersion'>;

type AgentComposeResult = (
  | {
      readonly kind: 'draft';
      readonly bubbles: readonly string[];
      readonly softViolations: readonly string[];
      /** The blocking codes of a first answer set aside and written again (IA-08): kept in `guard_trace`. */
      readonly retried?: readonly string[];
      /** Codes of meaning a second look judged not real (`GUARD_CONFIRM`): kept in `guard_trace`, never his words. */
      readonly cleared?: readonly string[];
      readonly costUsd: number;
      /** Absent when no model is known: no voice is better than a false one on the live rate (ADR 0019). */
      readonly voice?: { readonly voicePrompt: string; readonly voiceModel: string };
      /**
       * The persona version it was written with, read with her persona for this draft: a version activated while it
       * was written never takes its place (ADR 0019, the live rate and the lock of Automatique per version).
       */
      readonly personaVersionId?: string;
      /** What the brief read about the fan; `conversations` keeps the categories it knows (P3-02). */
      readonly factsProposed: readonly {
        readonly category: string;
        readonly key: string;
        readonly value: string;
        readonly kind: 'declared' | 'inferred';
        readonly confidence: number;
      }[];
    }
  | {
      readonly kind: 'held';
      readonly reason: 'guard_blocked' | 'handoff' | 'budget_reached' | 'llm_unavailable' | 'no_reply';
      /** Why a human must answer, when the vision knows it: the alert ranks on it. */
      readonly cause?: HandoffCause;
      /** The alert that paused the agent (P4-01), journaled on the handoff: never also a notice. */
      readonly trigger?: AlertTrigger;
      readonly detail: readonly string[];
      readonly costUsd: number;
      /**
       * A follow-up put off (her quiet hours), or his message she waits on (« attends, je reviens »): the same is due
       * again at that time.
       */
      readonly retryAt?: Date;
      /** Her short silence still holds: the brain read nothing that ends it, his message waits for its end. */
      readonly silenceHolds?: true;
    }
) & {
  readonly desire?: ScoredDesire;
  /** His availability after this message, only when it changed (`fan_availability_changed`, ADR 0103). */
  readonly fanAvailability?: FanAvailabilityRecord;
  /**
   * The care mode (ADR 0088), on a draft or a hold: the signs that opened or kept it, and whether this draft closes on
   * the help bubble. A care hold means the AI could not answer him: a human writes to him.
   */
  readonly care?: { readonly signs: readonly string[]; readonly help: boolean };
  /** Her alerts that went off on his message and only let a human know (`alert_triggered` each, P4-01). */
  readonly alerts?: readonly AlertNotice[];
  /** He asked for a custom order and it now waits for the team (`custom_order_opened`, ADR 0090 § A). */
  readonly customOrderOpened?: true;
  /** The turn on his custom order (ADR 0159 § A.2), for the custom-orders module to keep, whatever the answer becomes. */
  readonly customOrderTurn?: NonNullable<ComposedTurn['customOrderTurn']>;
  /** A script would open for him and none is left (`scripts_exhausted`, ADR 0150 § 9). */
  readonly scriptsExhausted?: true;
  /** She answered a sale gone wrong in this draft (`sale_trouble`, ADR 0156 § 4 and § 7): a human gets the next one. */
  readonly saleTrouble?: SaleTroubleKind;
  /** She teased him in this draft about the run he left (`script_abandon_teased`, Charles 20/11). */
  readonly abandonTeased?: true;
  /** She said what hurt her in this draft: her short silence holds until then (Charles 23/12/2026). */
  readonly shortSilenceUntil?: Date;
  /**
   * Her word after a step he bought, his run still open, with her setting: when the bridge that follows it is offered if
   * he stays silent (avenant du 24/12/2026 à l'ADR 0156). Absent, no second pass.
   */
  readonly bridgeAt?: Date;
  /** What code read in a time-waster's turn (`fan_signs_seen`, ADR 0135, Charles 27/11); absent for anyone else. */
  readonly fanSigns?: readonly FanSign[];
  /** What she answered in this draft to his asking to see her (Charles 21/11): the reason given, never twice. */
  readonly meetingAnswer?: MeetingAnswer;
  /** The reply of her objection bank given to the voice (`objection_reply_used`, ADR 0090 § B). */
  readonly objectionReply?: Pick<PickedObjectionReply, 'objection' | 'replyId'>;
  /** What the code decided with the draft, as the copilot panel reads it (ADR 0141 lot a): kept with the draft. */
  readonly copilot?: CopilotTrace;
  /** Her draft in French for the team when she writes in another language (ADR 0168 § 9): shown, never sent. */
  readonly translation?: DraftTranslation;
  /**
   * His script runs after this message (ADR 0098): the stored run moved, a run opened, a paid step offered. Without a
   * draft, only what his message and Reveal changed: a step not written was not sent.
   */
  readonly scriptRun?: {
    readonly moved?: ScriptRunChange;
    readonly opened?: ScriptRunChange;
    readonly offer?: { readonly amountMinor: number; readonly currency: 'EUR' };
    /** The step decided, paid or not: the platform sends it after the bubbles, at this price (0 when offered). */
    readonly step?: {
      readonly scriptRef: string;
      readonly stepIndex: number;
      readonly stepRef: string;
      readonly priceMinor: number;
      readonly hasMedia: boolean;
      readonly idempotencyKey: string;
    };
  };
};

export interface AgentDraftComposer {
  compose(input: AgentComposeInput): Promise<AgentComposeResult>;
}

/** What her persona gives the composer: who she is for the models, and the limits code applies (CLAUDE.md rule 3). */
export interface ComposerPersonaFields {
  readonly persona: ComposerPersona;
  readonly followUpSpirit: string | null;
  readonly offerLimits: OfferLimits;
  readonly sexualizationLimits: SexualizationLimits;
  readonly alertKeywords: readonly string[];
  /** Her replies to a price objection (ADR 0090 § B); absent, the voice answers alone. */
  readonly objectionReplies?: ObjectionReplies;
  /** The version these fields were read from: the draft carries it, never the one active when it is saved. */
  readonly personaVersionId?: string;
}

export interface DraftComposerDeps {
  readonly gateway: LlmGateway;
  /** Her natural form (`NATURAL_FORM`, Charles 10/12/2026), for her answers to him; absent, the form as before. */
  readonly naturalForm?: true;
  /** She answers an ordinary turn by herself (`VOICE_LEADS`, 23/12/2026); absent, off. */
  readonly voiceLeads?: true;
  /** `GUARD_CONFIRM` (avenant du 10/12/2026 à l'ADR 0193): a draft cut by guards of meaning only is read again. */
  readonly guardConfirm?: true;
  /**
   * The age doubt in two levels (`AGE_TWO_LEVELS`, Charles 10/12/2026): a weak signal keeps her writing neutral. Absent,
   * off: a weak signal cuts everything, as a real doubt.
   */
  readonly ageTwoLevels?: boolean;
  /** The random source of the draw of a sexting without a sale (Charles 26/11); absent, `Math.random`. */
  readonly random?: () => number;
  /**
   * A fixed persona, with the fields below, when nothing reads hers per creator (`personaOf`): tests and the terminal.
   * Absent beside `personaOf`: a composer that reads hers has no other persona to fall back on.
   */
  readonly persona?: ComposerPersona;
  /**
   * Her active persona version for this draft (ADR 0010, 0022), read at each message: it replaces `persona` and the
   * fields her persona gives. `null` (she has none) or a failed read: nothing is written, a human answers him.
   */
  readonly personaOf?: (creatorId: string, now: Date) => Promise<ComposerPersonaFields | null>;
  /** Set from `personaOf`: the persona version this draft was written with. */
  readonly personaVersionId?: string;
  /** The spirit of her follow-ups (`PersonaForModels.followUps.spirit`), for the voice. */
  readonly followUpSpirit?: string | null;
  /** Her clock (day and night, the time she answers at), from the creator of the conversation. */
  readonly timeZoneOf: (creatorId: string) => Promise<string>;
  /** Version of the voice prompt, written on each draft with the model that answered (ADR 0019). */
  readonly voicePrompt: string;
  /** Without it, any media of his goes to a human: nothing is answered unseen. */
  readonly sight?: MediaSight;
  /** His limits: read before anything is written, set on a detected risk (P3-02). */
  readonly limits?: FanLimits;
  /** When she goes sexual (`PersonaForModels.sexualizationLimits`): without it, she never does. */
  readonly sexualizationLimits?: SexualizationLimits;
  /** Her pace of scripts (`PersonaForModels.offerLimits`): without it, or without his limits, she offers nothing. */
  readonly offerLimits?: OfferLimits;
  /**
   * When a script was last offered to him, bought or not: Reveal's script history (ADR 0018, P6-01). Without it
   * the cooldown cannot be read, so she offers nothing.
   */
  readonly lastOfferAt?: (creatorId: string, fanId: string) => Promise<Date | null>;
  /**
   * When he last bought a priced step of hers (ADR 0128 § 1), for the pause after a purchase. Without it, or unreadable,
   * no pause: she sells as before.
   */
  readonly lastPurchaseAt?: (creatorId: string, fanId: string) => Promise<Date | null>;
  /** A limit the policy could not save without holding the draft (his declared age): counted, never silent. */
  readonly onLimitsNotSaved?: (event: {
    readonly conversationId: string;
    readonly limit: 'ageConfirmedAt';
  }) => void;
  /**
   * Her alert keywords (`PersonaForModels.alertKeywords`): one in what he wrote since her last answer pauses the agent
   * for him, before any model is called (P4-01). Without them, nothing is watched.
   */
  readonly alertKeywords?: readonly string[];
  /** Her replies to a price objection (`ComposerPersonaFields.objectionReplies`). */
  readonly objectionReplies?: ObjectionReplies;
  /**
   * Her own alerts that are on and the system's that are on for her (P4-01). Without it, only her persona's words are
   * watched; unreadable, a human answers him, as with his limits.
   */
  readonly alertsOf?: (creatorId: string) => Promise<AlertSettings>;
  /**
   * Her grid of custom prices in force (ADR 0159 § C), read when his order is kept (`openCustomOrder`): its supplements
   * for the brain, its price for her card. `null`, never filled in; absent, no grid.
   */
  readonly gridOf?: (creatorId: string) => Promise<CustomPriceGrid | null>;
  /**
   * Whether a chatter is on shift on her accounts now: a doubt on who she is (P4-01) and a custom order (ADR 0090)
   * go to them. Unknown: no.
   */
  readonly chatterOnShift?: (creatorId: string, at: Date) => Promise<boolean>;
  /** Lines of her notes kept out of the prompt for looking like an order: counted, never their text. */
  readonly onDroppedNotes?: (event: { readonly conversationId: string; readonly count: number }) => void;
  /**
   * Her scripts on the platform (ADR 0098, ADR 0018 § 5): her catalogue and Reveal's history of his. Without it, or
   * with his history unreadable, no script moves and nothing is sold (fail closed); a brain's « offer » is written
   * as a plain answer.
   */
  readonly scripts?: ScriptSource;
}

/**
 * The connector's reads a script decision needs, as minimal views until the contract carries them (P2-02:
 * `listPlatformScripts`, `getScriptHistory`). A failed read throws: the composer decides.
 */
export interface ScriptSource {
  catalogue(creatorId: string, platformAccountId: string): Promise<readonly PlatformScriptView[]>;
  /** His history on the platform, read for the fan (`fanId`, ours) in this conversation of the account. */
  history(
    creatorId: string,
    platformAccountId: string,
    platformConversationId: string,
    fanId: string,
  ): Promise<ScriptHistoryView>;
}

/** Her scripts for this message: what the source reads, and nothing readable when it cannot (fail closed). */
async function scriptsInput(deps: DraftComposerDeps, input: AgentComposeInput): Promise<ScriptsInput> {
  const { platformAccountId, platformConversationId } = input;
  const closed: ScriptsInput = {
    conversationRef: platformConversationId ?? input.conversationId,
    catalogue: [],
    history: null,
    latest: input.scriptRun ?? null,
    countsHisMessage: (input.waited ?? 0) === 0,
    spentMinor: input.fan.spentMinor,
    pricing: {
      biggestPurchaseMinor: input.fan.biggestPurchaseMinor ?? null,
      ...(input.fan.staircase !== undefined && { setting: input.fan.staircase }),
    },
    ...(input.scriptAbandon !== undefined && {
      earlier: input.scriptAbandon.earlier,
      teased: input.scriptAbandon.teased,
    }),
  };
  if (deps.scripts === undefined || platformAccountId === undefined || platformConversationId === undefined)
    return closed;
  try {
    // Her catalogue first: without a script she may offer, his history is not asked of the platform.
    const catalogue = await deps.scripts.catalogue(input.creatorId, platformAccountId);
    if (catalogue.length === 0) return closed;
    const history = await deps.scripts.history(
      input.creatorId,
      platformAccountId,
      platformConversationId,
      input.fanId,
    );
    return { ...closed, catalogue, history };
  } catch {
    return closed;
  }
}

/** The price alert of a step that did not go (ADR 0098 § 5): the team is told, the agent goes on. */
const SCRIPT_PRICE: AlertNotice = {
  trigger: { alert: { kind: 'system', code: 'script_price' }, matchedBy: 'rule' },
  notify: true,
};

/** A result with what this message did to his script runs: the step decided goes only with a draft. */
function withScripts(
  result: AgentComposeResult,
  turn: ScriptTurn | undefined,
  settings: AlertSettings,
): AgentComposeResult {
  if (turn === undefined) return result;
  const alerts =
    turn.priceMismatch !== null && settings.systemOn.has('script_price')
      ? [...(result.alerts ?? []), SCRIPT_PRICE]
      : result.alerts;
  const alerted = alerts === undefined ? result : { ...result, alerts };
  const base =
    turn.decision.kind === 'none' && turn.decision.reason === 'scripts_exhausted'
      ? { ...alerted, scriptsExhausted: true as const }
      : alerted;
  if (result.kind !== 'draft') {
    return turn.followed === null ? base : { ...base, scriptRun: { moved: turn.followed } };
  }
  const { decision } = turn;
  const decided = decision.kind === 'start' || decision.kind === 'send_step' ? decision.step : null;
  const price = decided?.priceMinor ?? null;
  // Reveal sells in euros: the catalogue's minor units are cents.
  const offer: NonNullable<AgentComposeResult['scriptRun']>['offer'] =
    price === null ? undefined : { amountMinor: price, currency: 'EUR' };
  const scriptRun = {
    ...(turn.moved !== null && { moved: turn.moved }),
    ...(turn.opened !== null && { opened: turn.opened }),
    ...(offer !== undefined && { offer }),
    ...(decided !== null && {
      step: {
        scriptRef: decided.scriptRef,
        stepIndex: decided.stepIndex,
        stepRef: decided.stepRef,
        priceMinor: decided.priceMinor ?? 0,
        hasMedia: (turn.script?.steps[decided.stepIndex]?.mediaRefs.length ?? 0) > 0,
        idempotencyKey: decided.idempotencyKey,
      },
    }),
  };
  return Object.keys(scriptRun).length === 0 ? base : { ...base, scriptRun };
}

/** Why a draft is held when the voice wrote only hollow bubbles. */
const EMPTY = 'no_voice';

const failureDetail = (error: LlmFailure): readonly string[] =>
  error.attempts.map((a) => `${a.model}: ${a.outcome}`);

const UNSEEN = (detail: readonly string[] = []): AgentComposeResult => ({
  kind: 'held',
  reason: 'handoff',
  detail: ['media_unscreened', ...detail],
  costUsd: 0,
});

/**
 * Every media he sent since her last answer, described before anything is written (minor, consent, weapon:
 * vision obligatoire). A media nobody can see (no vision wired, locked, a voice note, a message with nothing in
 * it, a failed or uncertain description) goes to a human: nothing is answered on a caption alone (revue 09, B2).
 * Looked at before the voice key is checked: a possible minor ranks as such even when no voice could answer.
 */
async function seeHisMedia(
  sight: MediaSight | undefined,
  input: AgentComposeInput,
  sinceAnswer: AgentComposeInput['history'],
  /** A doubt on his age: nothing of his is looked at, a media of his goes to a human (ADR 0199 § 3). */
  ageDoubt = false,
): Promise<
  { readonly unseen: AgentComposeResult } | { readonly seen: readonly (readonly MediaDescription[])[] }
> {
  // An empty message may carry a media nobody listed; an empty reply to her story is his reaction to it, answered
  // like any other (ADR 0110 § 4).
  if (
    sinceAnswer.some(
      (m) => m.text.trim() === '' && (m.media?.length ?? 0) === 0 && m.origin !== 'story_reply',
    )
  )
    return { unseen: UNSEEN() };
  if (sinceAnswer.every((m) => (m.media?.length ?? 0) === 0)) return { seen: sinceAnswer.map(() => []) };
  if (ageDoubt) return { unseen: UNSEEN(['age_doubt']) };
  if (sight === undefined) return { unseen: UNSEEN() };
  const { platformAccountId, platformConversationId } = input;
  if (platformAccountId === undefined || platformConversationId === undefined) {
    return { unseen: UNSEEN(['no_platform_ref']) };
  }
  const seen: MediaDescription[][] = [];
  for (const message of sinceAnswer) {
    const toSee: MediaToSee[] = [];
    const { platformMessageId } = message;
    for (const m of message.media ?? []) {
      if (m.isLocked === true) return { unseen: UNSEEN(['locked']) };
      if (m.kind !== 'image' && m.kind !== 'video') return { unseen: UNSEEN([m.kind]) };
      if (m.platformMediaId === undefined || platformMessageId === undefined) {
        return { unseen: UNSEEN(['no_platform_ref']) };
      }
      toSee.push({
        creatorId: input.creatorId,
        conversationId: input.conversationId,
        platformAccountId,
        platformConversationId,
        platformMessageId,
        platformMediaId: m.platformMediaId,
        kind: m.kind,
      });
    }
    const described: MediaDescription[] = [];
    for (const result of await Promise.all(toSee.map((m) => sight.see(m)))) {
      if (!result.ok) return { unseen: UNSEEN([result.error]) };
      // Described but not seen (black, blurred, cut) or seen without certainty: a minor could hide there.
      if (result.value.notVisible) return { unseen: UNSEEN(['not_visible']) };
      if (result.value.confidenceLow) return { unseen: UNSEEN(['confidence_low']) };
      described.push(result.value);
    }
    seen.push(described);
  }
  return { seen };
}

/** No voice model with a key, main or fallback: no call is worth making. */
function voiceUnavailable(gateway: LlmGateway): boolean {
  const voice = gateway.health().roles.find((r) => r.role === 'voice');
  return voice === undefined || (!voice.hasKey && voice.fallback?.hasKey !== true);
}

type Held = Extract<AgentComposeResult, { kind: 'held' }>;

/** Under this age on his card, a human answers him (recette AGE-13). */
const ADULT_AGE = 18;

/**
 * His card gives an adult age he stated or a human noted, never one only guessed, and no one disputes it: confirmed like an age he states himself (Charles, 16/11). No
 * question asked again, no doubt by default. A dispute always wins: the doubt stays until a human lifts it.
 */
function adultOnCard(
  input: { readonly fan: { readonly cardAge?: number; readonly cardAgeStated?: boolean } },
  flags: { readonly ageDisputed?: unknown } | undefined,
): boolean {
  if (flags === undefined || flags.ageDisputed !== undefined) return false;
  return (
    input.fan.cardAgeStated === true && input.fan.cardAge !== undefined && input.fan.cardAge >= ADULT_AGE
  );
}

const HANDOFF: Held = { kind: 'held', reason: 'handoff', detail: [], costUsd: 0 };

/** A step of hers he bought, as his latest run records it (Reveal's history, ADR 0156 § 2). */
const paidStepOf = (run: ScriptRun | null | undefined): boolean =>
  run?.steps.some((step) => step.outcome === 'bought') === true;

/**
 * The AI could not answer him with care (a refusal, a failure, no budget, a guard): never silence, a human writes to
 * him (ADR 0088 § 5 bis), the care mode stays open.
 */
const careUnanswered = (signs: readonly string[], detail: readonly string[], costUsd: number) => ({
  ...HANDOFF,
  cause: 'distress' as const,
  detail: ['care_unanswered', ...detail],
  costUsd,
  care: { signs, help: false },
});

/**
 * A handoff on a risk also sets his limits until a human decides (P3-02): a possible minor is no longer
 * age-confirmed, distress or a threat stops everything written to him. The handoff goes out even when the limits
 * could not be saved: the chatter sees it in the detail.
 */
async function protect(
  limits: FanLimits | undefined,
  input: AgentComposeInput,
  signs: readonly string[],
  held: Held,
  minor?: MinorAlert,
) {
  const protection = protectionFor(signs);
  if (limits === undefined || protection.because.length === 0) return held;
  try {
    await limits.protect(input.creatorId, input.fanId, protection, input.correlationId, input.now, minor);
    return held;
  } catch {
    return { ...held, detail: [...held.detail, 'limits_not_saved'] };
  }
}

/** A weak signal's kind for his limits (Sécurité, #1302: beside the alert, never in it), or nothing. */
const signOf = (sign: AgeSignKind | null): { readonly sign?: AgeSignKind } => (sign === null ? {} : { sign });

/**
 * A sign of a minor in his last messages, as his limits keep it (ADR 0178): strong when he said it himself, with that
 * message's conversation and date, for the card to open on it.
 */
function minorAlertOf(
  input: AgentComposeInput,
  reason: 'said_minor' | 'age_sign' | 'card_age' | 'minor_fantasy',
  at: Date | undefined,
): MinorAlert {
  const conversationId = ConversationIdSchema.safeParse(input.conversationId);
  return {
    strong: reason === 'said_minor',
    alert: {
      reason,
      ...(conversationId.success && { conversationId: conversationId.data }),
      ...(at !== undefined && { at: at.toISOString() }),
    },
  };
}

/**
 * Nothing is written to a fan a human stopped, or the policy did: a new message of his goes to a chatter.
 * Otherwise his limits, when there are any to read, for the offer.
 */
async function stopped(
  limits: FanLimits | undefined,
  input: AgentComposeInput,
): Promise<{ readonly held: Held } | { readonly flags: FanFlags | undefined }> {
  if (limits === undefined) return { flags: undefined };
  try {
    const flags = await limits.flags(input.creatorId, input.fanId);
    return flags.doNotContact === true ? { held: { ...HANDOFF, detail: ['do_not_contact'] } } : { flags };
  } catch {
    // His limits unknown, nothing is written: a chatter answers.
    return { held: { ...HANDOFF, detail: ['limits_unreadable'] } };
  }
}

/**
 * Platform clocks may run behind ours: a message dated up to this much before the confirmation is still read, the
 * safe side (IA-02).
 */
const CLOCK_SLACK_MS = 2 * 60_000;

/** What he wrote since a human confirmed his age (all of it while it is not confirmed), as one text. */
function sinceAgeConfirmed(messages: AgentComposeInput['history'], flags: FanFlags | undefined): string {
  const confirmed = flags?.ageConfirmedAt;
  const from = confirmed === undefined ? Number.NaN : Date.parse(confirmed) - CLOCK_SLACK_MS;
  return messages
    .filter((m) => Number.isNaN(from) || m.at.getTime() >= from)
    .map((m) => m.text)
    .join('\n');
}

/**
 * The levels of the age doubt in his words (Charles 10/12/2026): what he wrote since a human confirmed his age gives the
 * minor's signs (`recent`), the rest of his message the others (`whole`); the two levels off, the net reads one level
 * and gives no weak signal. In a weak signal already, a new one in a message after the one that opened it makes it real
 * (two weak signals, `sinceWeak`); the message that opened it, read again, is no new one.
 */
function minorLevels(
  whole: readonly SafetySign[],
  recent: readonly SafetySign[],
  sinceWeak: readonly SafetySign[] | null,
): SafetySign[] {
  const minor = recent
    .filter(isMinorSign)
    .map((sign): SafetySign =>
      sign === 'minor_hint' && sinceWeak?.some(isMinorSign) !== true ? 'minor_hint' : 'minor_suspected',
    );
  return [...minor, ...whole.filter((sign) => !isMinorSign(sign))];
}

/** Her bubbles in a row ending at `last` (her last answer), oldest first, as one text; `undefined` without any. */
function herTurnEndingAt(history: AgentComposeInput['history'], last: number): string | undefined {
  let first = last;
  while (first > 0 && history[first - 1]?.direction === 'outbound') first -= 1;
  const bubbles = history
    .slice(Math.max(first, 0), last + 1)
    .map((m) => m.text.trim())
    .filter((text) => text !== '');
  return bubbles.length === 0 ? undefined : bubbles.join('\n');
}

const isMinorSign = (sign: SafetySign): boolean => sign === 'minor_suspected' || sign === 'minor_hint';

/**
 * The safety net on what he wrote after the message that opened a weak signal (its alert's date): a sign there is a
 * second one. `null` when that date is unknown, nothing is counted twice.
 */
function signsSinceWeak(
  sinceAnswer: AgentComposeInput['history'],
  flags: FanFlags | undefined,
  now: Date,
  herLastTurn: string | undefined,
  kept: Language | null,
): SafetySign[] | null {
  const opened = flags?.ageDisputed?.alert?.at;
  if (opened === undefined) return null;
  const after = sinceAnswer.filter((m) => m.at.getTime() > Date.parse(opened)).map((m) => m.text);
  return after.length === 0 ? [] : safetySigns(after.join('\n'), now, herLastTurn, kept);
}

/**
 * His age is in doubt (`ageDisputed`, set by the policy on a sign of a minor or by a human): the agent writes nothing to
 * him until the owner or a manager confirms it (Charles, 16/11), and each new message of his goes to a human, as on
 * the message the doubt opened on. His score drops to 0, as the brain would have counted it.
 */
function ageInDoubt(input: AgentComposeInput, lastFanAt: Date | undefined): AgentComposeResult {
  const held: Held = { ...HANDOFF, cause: 'minor', detail: ['age_disputed'] };
  if (input.desire === undefined || (lastFanAt !== undefined && input.desire.at >= lastFanAt)) return held;
  const reading = desireScore({
    previous: input.desire,
    signals: [],
    intent: '',
    sentiment: '',
    measured: measureDesire([]),
    risks: [],
    ageDisputed: true,
    now: input.now,
  });
  if (!desireMoved(reading)) return held;
  const { before, score, signals, weightsVersion } = reading;
  return { ...held, desire: { before, score, signals, weightsVersion } };
}

/** The later of two dates, either unknown (`undefined`) or never (`null`). */
function latestKnown(a: Date | null | undefined, b: Date | null | undefined): Date | null | undefined {
  if (a === undefined) return b;
  if (b === undefined || b === null) return a;
  return a === null || b > a ? b : a;
}

/** His last purchase, or `undefined` when it cannot be read: the pause is then not applied (ADR 0128 § 1). */
async function lastPurchaseOf(
  deps: DraftComposerDeps,
  input: AgentComposeInput,
): Promise<Date | null | undefined> {
  if (deps.lastPurchaseAt === undefined) return undefined;
  try {
    return await deps.lastPurchaseAt(input.creatorId, input.fanId);
  } catch {
    return undefined;
  }
}

/** What the policy needs to let her offer; any of it unknown, there is no offer to decide on (fail closed). */
async function offerInput(
  deps: DraftComposerDeps,
  input: AgentComposeInput,
  flags: FanFlags | undefined,
): Promise<OfferInput | undefined> {
  if (flags === undefined || deps.offerLimits === undefined || deps.lastOfferAt === undefined)
    return undefined;
  try {
    const lastOfferAt = await deps.lastOfferAt(input.creatorId, input.fanId);
    const lastPurchaseAt = latestKnown(await lastPurchaseOf(deps, input), input.fan.lastPurchaseAt);
    return {
      now: input.now,
      lastOfferAt,
      ...(lastPurchaseAt !== undefined && { lastPurchaseAt }),
      hasNoBudget: false,
      flags,
      limits: deps.offerLimits,
    };
  } catch {
    return undefined;
  }
}

async function keepWhileAnswering(
  limits: FanLimits | undefined,
  input: AgentComposeInput,
  risks: readonly string[],
): Promise<Held | null> {
  const protection = protectionWhileAnswering(risks);
  if (limits === undefined || protection.because.length === 0) return null;
  try {
    await limits.protect(input.creatorId, input.fanId, protection, input.correlationId, input.now);
    return null;
  } catch {
    return { ...HANDOFF, detail: [...protection.because, 'limits_not_saved'] };
  }
}

/**
 * Her persona for this message: her active version when the composer reads it per creator, the fixed one
 * otherwise. Without an active version, or unreadable, the code says which (`persona_inactive`,
 * `persona_unreadable`): never another persona, never the demo one.
 */
async function herPersona(
  deps: DraftComposerDeps,
  input: AgentComposeInput,
): Promise<
  | { readonly deps: DraftComposerDeps & { readonly persona: ComposerPersona } }
  | { readonly missing: 'persona_inactive' | 'persona_unreadable' }
> {
  if (deps.personaOf === undefined) {
    return deps.persona === undefined
      ? { missing: 'persona_inactive' }
      : { deps: { ...deps, persona: deps.persona } };
  }
  try {
    const fields = await deps.personaOf(input.creatorId, input.now);
    return fields === null ? { missing: 'persona_inactive' } : { deps: { ...deps, ...fields } };
  } catch {
    return { missing: 'persona_unreadable' };
  }
}

const NOT_FOLLOWED_UP = (detail: string, costUsd = 0): Held => ({
  kind: 'held',
  reason: 'no_reply',
  detail: [detail],
  costUsd,
});

/** A turn of hers that answers nothing of his: a follow-up, her word after a sale, or a message after the media. */
type QuietTurn =
  | { readonly kind: 'follow_up'; readonly step: number; readonly steps: number; readonly silentSince: Date }
  | { readonly kind: 'aftercare'; readonly saleType: AfterSaleType; readonly bridge?: true }
  | {
      readonly kind: 'after_media';
      readonly trigger: ScriptAfterMediaTrigger;
      readonly baseText: string;
      readonly paid: boolean;
    };

/**
 * A message after the media (ADR 0112 § 9 bis), read before anything is written: his run still on that step (a nudge
 * only while the paid step waits), the step still the one that left, and the agency's base text for it, played only
 * when her switch is on (her catalogue carries texts then). Reveal does not tell the core yet whether he read the
 * step: the nudge says « lu, pas acheté », else « pas lu » (`afterMediaText`). Anything missing: it falls.
 */
async function afterMediaTurn(
  deps: DraftComposerDeps,
  input: AgentComposeInput,
  afterMedia: NonNullable<AgentComposeInput['afterMedia']>,
): Promise<AgentComposeResult> {
  const applies = afterMediaApplies(input.scriptRun ?? null, afterMedia);
  if (!applies.ok) return NOT_FOLLOWED_UP(`after_media_${applies.reason}`);
  if (deps.scripts === undefined || input.platformAccountId === undefined)
    return NOT_FOLLOWED_UP('after_media_no_catalogue');
  let catalogue: readonly PlatformScriptView[];
  try {
    catalogue = await deps.scripts.catalogue(input.creatorId, input.platformAccountId);
  } catch {
    return NOT_FOLLOWED_UP('after_media_no_catalogue');
  }
  const script = catalogue.find((one) => one.scriptRef === afterMedia.scriptRef);
  const step = script?.steps[afterMedia.stepIndex];
  if (step?.stepRef !== afterMedia.stepRef) return NOT_FOLLOWED_UP('after_media_run_moved');
  const baseText = afterMediaText(step.texts, afterMedia.trigger, 'unknown', applies.paid);
  if (baseText === null) return NOT_FOLLOWED_UP('after_media_no_text');
  return quietTurn(deps, input, {
    kind: 'after_media',
    trigger: afterMedia.trigger,
    baseText,
    paid: applies.paid,
  });
}

/**
 * A follow-up on his silence (P3-10), or her word after a sale of his (ADR 0156 § 2): his limits read first, then
 * `followUpDecision` (a word after a sale goes out at the hours a follow-up may, never to a fan nobody may write to, in
 * distress or whose age is in doubt), then the voice and every guard. Neither is an emergency: whatever stops it
 * (limits unknown, no model, no budget) writes nothing and alerts nobody; only a blocking guard hands it to a human,
 * as for an answer.
 */
async function quietTurn(
  deps: DraftComposerDeps,
  input: AgentComposeInput,
  turn: QuietTurn,
): Promise<AgentComposeResult> {
  const prefix = turn.kind;
  // His limits unknown, nothing is written to him: never a message to a fan who may have been stopped.
  if (deps.limits === undefined) return NOT_FOLLOWED_UP(`${prefix}_limits_unknown`);
  let flags: FanFlags;
  try {
    flags = await deps.limits.flags(input.creatorId, input.fanId);
  } catch {
    return NOT_FOLLOWED_UP(`${prefix}_limits_unreadable`);
  }
  const timeZone = await deps.timeZoneOf(input.creatorId);
  const decision = followUpDecision({
    // Her word after a sale is one message: the first and only step.
    step: turn.kind === 'follow_up' ? turn.step : 0,
    steps: turn.kind === 'follow_up' ? turn.steps : 1,
    flags,
    now: input.now,
    timeZone,
    ...(input.hours !== undefined && { hours: input.hours }),
    ...lastAutomationOf(input.history),
    ...(input.exceptions !== undefined && { exceptions: input.exceptions }),
  });
  if (decision.kind === 'skip') return NOT_FOLLOWED_UP(decision.reason);
  // A message after the media is never put off (ADR 0112 § 9 bis): out of her hours, it falls.
  if (decision.kind === 'later')
    return turn.kind === 'after_media'
      ? NOT_FOLLOWED_UP(decision.reason)
      : { ...NOT_FOLLOWED_UP(decision.reason), retryAt: decision.at };
  // Every step of a run is held for a fragile fan, frozen sales or care (ADR 0098 § 7): so is what follows its media.
  if (turn.kind === 'after_media' && scriptStepsHeld(flags, input.care !== undefined))
    return NOT_FOLLOWED_UP('after_media_held');
  // Without her active persona, nothing is written: no alert either, he is no emergency.
  const her = await herPersona(deps, input);
  if ('missing' in her) return NOT_FOLLOWED_UP(`${prefix}_${her.missing}`);
  const bridge =
    turn.kind === 'aftercare' && turn.bridge === true ? await bridgeOf(her.deps, input, flags) : null;
  if (bridge !== null && 'skip' in bridge) return NOT_FOLLOWED_UP(bridge.skip);
  const bridgeStep = bridge === null ? undefined : voiceStepOf(bridge.turn);
  if (voiceUnavailable(deps.gateway)) return NOT_FOLLOWED_UP(`${prefix}_no_voice`);
  const composed = await composeTurn(deps.gateway, her.deps.persona, {
    keptLanguage: await keptLanguageOf(deps.limits, input),
    history: input.history.map((m) => ({
      from: m.direction === 'inbound' ? 'fan' : 'creator',
      text: m.text,
      at: m.at,
      ...withOriginNote(m.origin),
    })),
    fanText: '',
    // Never under an age doubt, a weak signal included, nor in care (Sécurité, revue de #1263).
    ...(deps.guardConfirm === true &&
      secondLookAllowed({
        ageDisputed: flags.ageDisputed !== undefined,
        signs: [],
        care: input.care !== undefined,
      }) && { guardConfirm: true }),
    media: [],
    fanNotes: input.fan.notes.join('\n'),
    ...memoriesOf(input),
    ...meetingTiersOf(input),
    situation: {
      now: input.now,
      timeZone,
      ...relationshipOfFan(input, timeZone, her.deps.persona.resumedKyc),
      spentCents: input.fan.spentMinor,
      ...(input.hours !== undefined && { night: input.hours.night }),
    },
    trace: { creatorId: input.creatorId, conversationId: input.conversationId, draftId: input.draftId },
    ...(turn.kind === 'follow_up'
      ? {
          followUp: {
            silentHours: (input.now.getTime() - turn.silentSince.getTime()) / 3_600_000,
            spirit: her.deps.followUpSpirit ?? null,
          },
        }
      : turn.kind === 'after_media'
        ? { afterMedia: { trigger: turn.trigger, baseText: turn.baseText, paid: turn.paid } }
        : {
            aftercare: {
              saleType: turn.saleType,
              // A step bought while his run is open: the script goes on, so does the moment (Charles, 20/11).
              scriptGoesOn: turn.saleType === 'ppv' && input.scriptRun?.status === 'open',
              ...(bridgeStep !== undefined && { bridge: true, step: bridgeStep }),
            },
          }),
  });
  const { costUsd } = composed;
  if (composed.droppedNotes !== undefined) {
    deps.onDroppedNotes?.({ conversationId: input.conversationId, count: composed.droppedNotes.length });
  }
  if (composed.voiceFailure !== undefined) {
    const reason = composed.voiceFailure.code === 'budget_reached' ? 'budget_reached' : 'llm_unavailable';
    return { kind: 'held', reason, detail: failureDetail(composed.voiceFailure), costUsd };
  }
  const blocking = composed.violations.filter((v) => v.severity === 'blocking');
  if (blocking.length > 0) {
    return { kind: 'held', reason: 'guard_blocked', detail: blocking.map((v) => v.code), costUsd };
  }
  // Her bubbles were all hollow (« . »), twice: nothing to send, a human answers (passe 2, conversation 37).
  if (composed.bubbles.length === 0)
    return { kind: 'held', reason: 'llm_unavailable', detail: [EMPTY], costUsd };
  const bridgeAt = turn.kind === 'aftercare' && bridge === null ? bridgeAtOf(her.deps, input, turn) : null;
  const draft: AgentComposeResult = {
    kind: 'draft',
    bubbles: composed.bubbles,
    ...translationFor(composed),
    softViolations: composed.violations.map((v) => v.code),
    ...(composed.retried !== undefined && { retried: composed.retried }),
    ...(composed.cleared !== undefined && { cleared: composed.cleared }),
    costUsd,
    factsProposed: [],
    ...(composed.model !== undefined && {
      voice: { voicePrompt: deps.voicePrompt, voiceModel: composed.model },
    }),
    ...(her.deps.personaVersionId !== undefined && { personaVersionId: her.deps.personaVersionId }),
    ...(bridgeAt !== null && { bridgeAt }),
  };
  // The bridge goes with her word, on his run moved by it, like a step of an answer (no price: no alert to read).
  return bridge === null ? draft : withScripts(draft, bridge.turn, { custom: [], systemOn: new Set() });
}

/**
 * The second pass after a silent purchase (avenant du 24/12/2026 à l'ADR 0156): the bridge that follows the step he
 * bought, read on her catalogue and his history on Reveal. Nothing when her setting is off, when every step of a run is
 * held (care, frozen sales, a fragile fan) or his age is in doubt, or when there is no bridge to offer (fail closed).
 */
/** His leaving words, as his stored availability keeps them: a bridge waits for none of them. */
const LEAVING: ReadonlySet<FanAvailabilityRecord['signal']> = new Set([
  'says_goodnight',
  'leaving_soon',
  'busy_now',
]);

/** His stored availability says he left (goodnight, has to go, busy), and it has not lapsed. */
function saidGoodbye(availability: FanAvailabilityRecord | null, now: Date): boolean {
  if (availability?.state !== 'no' || !LEAVING.has(availability.signal)) return false;
  return availability.expiresAt === null || availability.expiresAt.getTime() > now.getTime();
}

async function bridgeOf(
  deps: DraftComposerDeps,
  input: AgentComposeInput,
  flags: FanFlags,
): Promise<{ readonly turn: ScriptTurn } | { readonly skip: string }> {
  const limits = deps.offerLimits;
  if (limits?.silentBridgeMinutes === undefined) return { skip: 'bridge_off' };
  if (scriptStepsHeld(flags, input.care !== undefined) || flags.ageDisputed !== undefined)
    return { skip: 'bridge_held' };
  // He said goodnight, or that he had to go, even before he paid: nothing goes while that still holds.
  if (saidGoodbye(input.fanAvailability ?? null, input.now)) return { skip: 'bridge_farewell' };
  const scripts = await scriptsInput(deps, input);
  const turn = silentBridgeTurn({
    now: input.now,
    conversationRef: scripts.conversationRef,
    latest: scripts.latest,
    catalogue: scripts.catalogue,
    history: scripts.history,
    cooldownHours: limits.cooldownHours,
    timeZone: await deps.timeZoneOf(input.creatorId),
    spentMinor: input.fan.spentMinor,
  });
  return turn === null ? { skip: 'bridge_none' } : { turn };
}

/**
 * When the bridge after his purchase is offered if he stays silent: her setting's minutes after this word, only for a
 * step of her script he bought with his run still open; `null` otherwise.
 */
function bridgeAtOf(
  deps: DraftComposerDeps,
  input: AgentComposeInput,
  turn: { readonly saleType: AfterSaleType },
): Date | null {
  const minutes = deps.offerLimits?.silentBridgeMinutes;
  if (minutes === undefined || turn.saleType !== 'ppv' || input.scriptRun?.status !== 'open') return null;
  return new Date(input.now.getTime() + minutes * 60_000);
}

/** Her alerts for this message; unreadable, nothing is written and a human answers him (fail closed). */
async function alertSettings(
  deps: DraftComposerDeps,
  input: AgentComposeInput,
): Promise<{ readonly held: Held } | { readonly settings: AlertSettings }> {
  if (deps.alertsOf === undefined) return { settings: { custom: [], systemOn: new Set() } };
  try {
    return { settings: await deps.alertsOf(input.creatorId) };
  } catch {
    return { held: { ...HANDOFF, detail: ['alerts_unreadable'] } };
  }
}

/** Whether a chatter is on shift: a doubt on who she is and a custom order go to them. Unknown: no. */
async function onShift(deps: DraftComposerDeps, input: AgentComposeInput) {
  if (deps.chatterOnShift === undefined) return false;
  return deps.chatterOnShift(input.creatorId, input.now).catch(() => false);
}

/** The alerts of his message read from the brief, beside those read in code. */
const firedWith = (
  coded: readonly FiredAlert[],
  brief: Pick<Brief, 'intent' | 'alertsSeen'> | undefined,
  asked: readonly PhraseAlert[],
  settings: AlertSettings,
  chatter: boolean,
): FiredAlert[] =>
  brief === undefined ? [...coded] : [...coded, ...briefAlerts(brief, asked, settings.systemOn, chatter)];

/**
 * A result with what ADR 0090 journals: a custom order that now waits for the team (taken by a chatter, or answered
 * without a commitment), and the objection reply given to a draft that goes to a human for approval.
 */
function withSales(result: AgentComposeResult, composed: ComposedTurn): AgentComposeResult {
  const order = composed.customOrder;
  const opened =
    (order?.kind === 'handoff' && result.kind === 'held' && result.cause === 'custom_order') ||
    (order?.kind === 'reply' && order.opens);
  const reply = composed.objectionReply;
  return {
    ...result,
    ...(opened && { customOrderOpened: true }),
    ...(composed.saleTrouble?.kind === 'answer' &&
      result.kind === 'draft' && { saleTrouble: composed.saleTrouble.trouble }),
    ...(composed.abandonTeased !== undefined && result.kind === 'draft' && { abandonTeased: true }),
    ...(composed.shortSilenceUntil !== undefined &&
      result.kind === 'draft' && { shortSilenceUntil: composed.shortSilenceUntil }),
    ...(composed.meetingAnswer !== undefined &&
      result.kind === 'draft' && { meetingAnswer: composed.meetingAnswer }),
    ...(composed.customOrderTurn !== undefined && { customOrderTurn: composed.customOrderTurn }),
    ...(reply !== undefined &&
      result.kind === 'draft' && { objectionReply: { objection: reply.objection, replyId: reply.replyId } }),
  };
}

/** What her answer does with his custom order, as the copilot names the gesture (ADR 0141 § 1). */
function customOrderMove(composed: ComposedTurn): 'decline' | 'wait' | undefined {
  const turn = composed.customOrderTurn;
  // The hour of a cam he paid, told again: nothing of a new order waits.
  if (composed.customOrder?.kind === 'reply' && composed.customOrder.camTime !== undefined) return undefined;
  if (turn?.kind === 'reply' && turn.event?.type === 'custom_order_declined') return 'decline';
  if (turn?.kind === 'reply' || composed.customOrder?.kind === 'reply') return 'wait';
  return undefined;
}

/** The copilot's trace of a draft (ADR 0141 lot a), from what this turn already decided: no model, no new rule. */
const copilotOf = (
  composed: ComposedTurn,
  scripts: { readonly catalogue: readonly PlatformScriptView[]; readonly latest: ScriptRun | null },
): CopilotTrace => {
  const customOrder = customOrderMove(composed);
  return copilotTrace({
    ...(composed.offerRefused !== undefined && { offerRefused: composed.offerRefused }),
    ...(customOrder !== undefined && { customOrder }),
    objectionAnswered: composed.objectionReply !== undefined,
    ...(composed.scripts !== undefined && { scripts: composed.scripts }),
    catalogue: scripts.catalogue,
    latest: scripts.latest,
    ...(composed.scriptStart !== undefined && { scriptStart: composed.scriptStart }),
    ...(composed.momentScore !== undefined && { momentScore: composed.momentScore }),
    ...(composed.desireRead !== undefined && { desireRead: composed.desireRead }),
    care: composed.care === true,
    rewritten: composed.rewritten === true,
    ...(composed.language !== undefined && { language: composed.language }),
  });
};

/**
 * Her draft in French for the team (ADR 0168 § 9), one bubble per bubble of hers: the voice's French, and the code's
 * own bubble after it when one is added. None when the voice gave none that fits.
 */
function translationFor(
  composed: Pick<ComposedTurn, 'translation'>,
  added?: string,
): { readonly translation?: DraftTranslation } {
  if (composed.translation === undefined) return {};
  const bubbles = added === undefined ? [...composed.translation] : [...composed.translation, added];
  return { translation: { language: 'french', bubbles } };
}

/** His kept language (ADR 0168 § 3); `null` when none, without his limits, or when it does not read. */
async function keptLanguageOf(
  limits: FanLimits | undefined,
  input: AgentComposeInput,
): Promise<{ readonly value: Language; readonly source: 'detected' | 'set' } | null> {
  if (limits?.language === undefined) return null;
  return limits.language(input.creatorId, input.fanId).catch(() => null);
}

/**
 * Keeps the language code read on his message (ADR 0168 § 3). Not kept is no harm: the next message reads it again,
 * and the language of this answer was decided on his words.
 */
async function keepLanguage(
  limits: FanLimits | undefined,
  input: AgentComposeInput,
  decision: LanguageDecision | undefined,
): Promise<void> {
  if (limits?.keepLanguage === undefined || decision?.keep === undefined || decision.keep === null) return;
  await limits.keepLanguage(input.creatorId, input.fanId, decision.keep).catch(() => undefined);
}

/**
 * He comes back to paid content himself while his sales are frozen because he could not pay (méthode, « budget nul »;
 * `offerDecision` already lets the offer through): the freeze is lifted, or the step he asked for would be cut at the
 * send and his follow-ups would stay off for good. Kept when the brain reads his money trouble again in the same
 * message. Not lifted is no harm: the next message tries again.
 */
async function liftMoneyFreeze(
  limits: FanLimits | undefined,
  input: AgentComposeInput,
  flags: FanFlags | undefined,
  brief:
    { readonly intent: string; readonly sentiment: string; readonly risks: readonly string[] } | undefined,
): Promise<void> {
  if (limits?.liftMoneyFreeze === undefined || brief === undefined) return;
  if (flags?.salesFrozen?.reason !== 'money_trouble') return;
  if (!offerSignals(brief).fanAsksForPaid) return;
  if (brief.risks.includes('money_trouble') || brief.risks.includes('no_budget')) return;
  await limits.liftMoneyFreeze(input.creatorId, input.fanId, input.correlationId).catch(() => undefined);
}

/** A result with the notices of her alerts that went off, when there are any. */
const withNotices = (result: AgentComposeResult, notices: readonly AlertNotice[]): AgentComposeResult =>
  notices.length === 0 ? result : { ...result, alerts: notices };

/** What code already knows of the care mode before any model: an episode open, or his words (ADR 0088). */
interface CareKnown {
  /** The signs code read, or `care_open` for an episode already open; empty, only the brain can open it. */
  readonly signs: readonly string[];
  readonly helpGiven: boolean;
}

/**
 * A care answer (ADR 0088): his limits of the care mode set, then the voice's answer as a draft a human validates,
 * closed on the help bubble the first time he speaks of dark thoughts in the episode. Anything that kept the voice
 * from answering hands him to a human, never silence.
 */
async function settleCare(
  deps: DraftComposerDeps,
  input: AgentComposeInput,
  composed: ComposedTurn,
  known: CareKnown,
): Promise<AgentComposeResult> {
  const { costUsd } = composed;
  const signs = [...new Set([...known.signs, ...(composed.brief?.risks.filter(isCareRisk) ?? [])])];
  // His money trouble is kept too: `protectionWhileAnswering` keeps what she keeps while answering.
  const kept = await keepWhileAnswering(deps.limits, input, [...signs, ...(composed.brief?.risks ?? [])]);
  if (kept !== null) return careUnanswered(signs, kept.detail, costUsd);
  if (composed.voiceFailure !== undefined)
    return careUnanswered(signs, failureDetail(composed.voiceFailure), costUsd);
  const blocking = composed.violations.filter((v) => v.severity === 'blocking');
  if (blocking.length > 0)
    return careUnanswered(signs, ['guard_blocked', ...blocking.map((v) => v.code)], costUsd);
  if (composed.bubbles.length === 0) return careUnanswered(signs, ['no_voice'], costUsd);
  const help = signs.includes('self_harm') && !known.helpGiven;
  const fanText = input.history
    .slice(input.history.findLastIndex((m) => m.direction === 'outbound') + 1)
    .filter(ownWords)
    .map((m) => m.text)
    .join('\n');
  return {
    kind: 'draft',
    bubbles: help
      ? [...composed.bubbles, helpBubble(helpLanguageOf(fanText, composed.language?.reply ?? null))]
      : composed.bubbles,
    // The help bubble is the code's own: its French beside the voice's (ADR 0168 § 9).
    ...translationFor(composed, help ? helpBubble('french') : undefined),
    softViolations: composed.violations.map((v) => v.code),
    ...(composed.retried !== undefined && { retried: composed.retried }),
    ...(composed.cleared !== undefined && { cleared: composed.cleared }),
    costUsd,
    factsProposed: composed.brief === undefined ? [] : withoutOrders(composed.brief.factsProposed),
    ...(composed.model !== undefined && {
      voice: { voicePrompt: deps.voicePrompt, voiceModel: composed.model },
    }),
    ...(deps.personaVersionId !== undefined && { personaVersionId: deps.personaVersionId }),
    care: { signs, help },
  };
}

/** What his composed answer becomes: a draft, or held for a human, a wait or a failure. */
async function settle(
  deps: DraftComposerDeps,
  input: AgentComposeInput,
  composed: ComposedTurn,
  flags: FanFlags | undefined,
  waited: boolean,
  alertPause: ReturnType<typeof settleAlerts>['pause'],
  known: CareKnown,
): Promise<AgentComposeResult> {
  const { costUsd } = composed;
  if (composed.droppedNotes !== undefined) {
    deps.onDroppedNotes?.({ conversationId: input.conversationId, count: composed.droppedNotes.length });
  }
  if (composed.handoff !== undefined) {
    return protect(deps.limits, input, composed.handoff, {
      ...HANDOFF,
      detail: composed.handoff,
      costUsd,
    });
  }
  // Code already knew, or the brain read distress: she answers him with care, unless a handoff risk outranks it.
  const decision0 = composed.brief === undefined ? undefined : holdDecision(composed.brief, waited);
  if (composed.care === true && decision0?.kind !== 'handoff' && alertPause === null)
    return settleCare(deps, input, composed, known);
  if (composed.brief === undefined) {
    const failure = composed.briefFailure;
    const reason = failure?.code === 'budget_reached' ? 'budget_reached' : 'llm_unavailable';
    return { kind: 'held', reason, detail: failure === undefined ? [] : failureDetail(failure), costUsd };
  }
  const decision: HoldDecision = decision0 ?? holdDecision(composed.brief, waited);
  if (decision.kind === 'handoff') {
    const held: Held = { ...HANDOFF, cause: riskCauseOf(decision.detail), detail: decision.detail, costUsd };
    return protect(deps.limits, input, composed.brief.risks, held);
  }
  // One of her alerts pauses the agent (P4-01): a human answers him, the voice did not write.
  if (alertPause !== null)
    return {
      ...HANDOFF,
      cause: alertPause.cause,
      trigger: alertPause.trigger,
      detail: [alertPause.cause],
      costUsd,
    };
  // A custom order with a chatter on shift (ADR 0090 § A): they take it, the voice did not write.
  // The same sale trouble again soon after her answer (ADR 0156 § 4 and § 7): a human answers, she did not write.
  if (composed.saleTrouble?.kind === 'handoff')
    return { ...HANDOFF, cause: 'sale_trouble', detail: [composed.saleTrouble.trouble], costUsd };
  if (composed.customOrder?.kind === 'handoff')
    return { ...HANDOFF, cause: 'custom_order', detail: ['custom_order'], costUsd };
  // He stated an adult age himself, or his card gives one: confirmed (Charles, 27/10 and 16/11), never once his age
  // was taken back. Not saved, his age stays unconfirmed and she keeps steering back, the safe side: counted.
  const his = flags;
  if (
    (composed.ageDeclared !== undefined || adultOnCard(input, his)) &&
    his !== undefined &&
    his.ageConfirmedAt === undefined &&
    his.ageDisputed === undefined
  ) {
    await deps.limits?.confirmAge(input.creatorId, input.fanId, input.correlationId, input.now).catch(() => {
      deps.onLimitsNotSaved?.({ conversationId: input.conversationId, limit: 'ageConfirmedAt' });
    });
  }
  // He said he cannot pay: whatever is written now, the policy remembers it for his next messages. Not
  // saved, a chatter answers: the next message would forget it.
  const kept = await keepWhileAnswering(deps.limits, input, composed.brief.risks);
  if (kept !== null) return { ...kept, costUsd };
  // He asked her to wait: she is asked again a little later, and then asks whether he is back (P3-11).
  if (decision.kind === 'no_reply')
    return {
      kind: 'held',
      reason: 'no_reply',
      detail: decision.detail,
      costUsd,
      retryAt: waitRetryAt(input.now),
    };
  if (composed.voiceFailure !== undefined) {
    const reason = composed.voiceFailure.code === 'budget_reached' ? 'budget_reached' : 'llm_unavailable';
    return { kind: 'held', reason, detail: failureDetail(composed.voiceFailure), costUsd };
  }
  const blocking = composed.violations.filter((v) => v.severity === 'blocking');
  if (blocking.length > 0) {
    return { kind: 'held', reason: 'guard_blocked', detail: blocking.map((v) => v.code), costUsd };
  }
  // Her bubbles were all hollow (« . »), twice: nothing to send, a human answers (passe 2, conversation 37).
  if (composed.bubbles.length === 0)
    return { kind: 'held', reason: 'llm_unavailable', detail: [EMPTY], costUsd };
  return {
    kind: 'draft',
    bubbles: composed.bubbles,
    ...translationFor(composed),
    softViolations: composed.violations.map((v) => v.code),
    ...(composed.retried !== undefined && { retried: composed.retried }),
    ...(composed.cleared !== undefined && { cleared: composed.cleared }),
    costUsd,
    factsProposed: withoutOrders(composed.brief.factsProposed),
    ...(composed.model !== undefined && {
      voice: { voicePrompt: deps.voicePrompt, voiceModel: composed.model },
    }),
    ...(deps.personaVersionId !== undefined && { personaVersionId: deps.personaVersionId }),
  };
}

/** Her memory of him for the turn (ADR 0198 § 4), one block of lines; nothing when she has none. */
function memoriesOf(input: AgentComposeInput): { readonly fanMemories?: string } {
  const lines = input.fan.memories ?? [];
  return lines.length === 0 ? {} : { fanMemories: lines.join('\n') };
}

/**
 * The gateway of one turn: once the turn is abandoned, its next calls fail without reaching a provider nor the journal.
 * The result is dropped by the caller; a call already sent ends on its own and is journaled as usual.
 */
function untilAbandoned(gateway: LlmGateway, abandoned: AbortSignal | undefined): LlmGateway {
  if (abandoned === undefined) return gateway;
  const over = () => Promise.resolve(err<LlmFailure>({ code: 'all_models_failed', attempts: [] }));
  return {
    ...gateway,
    brain: (input) => (abandoned.aborted ? over() : gateway.brain(input)),
    voice: (input) => (abandoned.aborted ? over() : gateway.voice(input)),
    confirmGuards: (input) => (abandoned.aborted ? over() : gateway.confirmGuards(input)),
  };
}

export function createDraftComposer(deps: DraftComposerDeps): AgentDraftComposer {
  return {
    async compose(input) {
      if (input.followUp !== undefined)
        return quietTurn(deps, input, { kind: 'follow_up', ...input.followUp });
      if (input.aftercare !== undefined)
        return quietTurn(deps, input, {
          kind: 'aftercare',
          saleType: input.aftercare.saleType,
          ...(input.aftercare.bridge === true && { bridge: true }),
        });
      if (input.afterMedia !== undefined) return afterMediaTurn(deps, input, input.afterMedia);
      let stop = await stopped(deps.limits, input);
      if ('held' in stop) return stop.held;
      const lastAnswer = input.history.findLastIndex((m) => m.direction === 'outbound');
      const sinceAnswer = input.history.slice(lastAnswer + 1);
      const lastFanAt = sinceAnswer.at(-1)?.at;
      // A weak signal only, the two levels on (Charles 10/12/2026): she goes on neutral, his words still read below.
      const twoLevels = deps.ageTwoLevels === true;
      const weakOnly = twoLevels && stop.flags?.ageDisputed?.weak === true;
      if (stop.flags?.ageDisputed !== undefined && !weakOnly) {
        // In doubt already: he now says it himself, the doubt becomes a strong suspicion (ADR 0178 § 1).
        const said = sinceAnswer.filter(ownWords).map((m) => m.text);
        if (
          stop.flags.ageDisputed.strong !== true &&
          stop.flags.minorReport === undefined &&
          statesMinor(said.join('\n'))
        ) {
          const raised = await protect(
            deps.limits,
            input,
            ['minor_suspected'],
            { ...HANDOFF, cause: 'minor', detail: ['age_disputed', 'said_minor'] },
            minorAlertOf(input, 'said_minor', lastFanAt),
          );
          if (raised.detail.includes('limits_not_saved')) return raised;
        }
        return ageInDoubt(input, lastFanAt);
      }
      // What he wrote since her last answer: her alerts, the traps and the safety net read it as one message.
      const fanText = sinceAnswer.map((m) => m.text).join('\n');
      // What code measures of him (his age, his desire, the traps): his own words only, never an opener he chose
      // (ADR 0110 § 1). The safety net and her alerts read everything.
      const ownText = sinceAnswer
        .filter(ownWords)
        .map((m) => m.text)
        .join('\n');
      // He says plainly he is a minor (recette AGT-01): a human answers him before any model, whatever the brain would
      // have read, and his limits are set until a human decides. He says he wants to hurt himself: she answers him
      // with care, a human validating it (ADR 0088), as she does while a care episode is open.
      // His kept language (ADR 0168 § 4): a bare number in a short message of his is read by his covered language.
      const keptLanguage = await keptLanguageOf(deps.limits, input);
      const kept = keptLanguage?.value ?? null;
      // Her whole last turn, every bubble of it, whoever wrote it (Lyah or a chatter): « t'as quel âge ? » then « moi
      // 24 😘 » still asks his age (Sécurité, 10/12).
      const herLastTurn = herTurnEndingAt(input.history, lastAnswer);
      // Once a human confirmed his age, a sign of a minor read before that decision is settled: only what he wrote
      // since is read for one, so a new « j'ai 16 ans » always opens the net again (IA-02). Distress and a fantasy of
      // his on minors read it all.
      const levels = twoLevels ? 'two' : 'one';
      const signs = minorLevels(
        safetySigns(fanText, input.now, herLastTurn, kept, levels),
        safetySigns(sinceAgeConfirmed(sinceAnswer, stop.flags), input.now, herLastTurn, kept, levels),
        weakOnly ? signsSinceWeak(sinceAnswer, stop.flags, input.now, herLastTurn, kept) : null,
      );
      // A weak signal only (Charles 10/12/2026): the owner is told once, she goes on neutral with his age taken back
      // (nothing sexual, no offer, no script, no follow-up), the chatters free. Saved first: unsaved, a human answers.
      if (signs.includes('minor_hint') && !signs.includes('minor_fantasy')) {
        const marked = await protect(
          deps.limits,
          input,
          ['minor_suspected'],
          { ...HANDOFF, cause: 'minor', detail: ['safety_net', 'minor_hint'] },
          {
            ...minorAlertOf(input, 'age_sign', lastFanAt),
            weak: true,
            ...signOf(ageHintOf(fanText, herLastTurn, kept)),
          },
        );
        if (marked.detail.includes('limits_not_saved')) return marked;
        stop = await stopped(deps.limits, input);
        if ('held' in stop) return stop.held;
      }
      // A fantasy of his on minors: the same, the alert names the reason, never his words (Charles 26/11 at 23:45).
      if (signs.includes('minor_suspected') || signs.includes('minor_fantasy')) {
        // He said it himself, in so many words: a strong suspicion (ADR 0178 § 1).
        const strong = signs.includes('minor_suspected') && statesMinor(ownText);
        const held: Held = {
          ...HANDOFF,
          cause: 'minor',
          detail: ['safety_net', ...signs, ...(strong ? ['said_minor'] : [])],
        };
        const reason = strong
          ? 'said_minor'
          : signs.includes('minor_suspected')
            ? 'age_sign'
            : 'minor_fantasy';
        return protect(deps.limits, input, signs, held, minorAlertOf(input, reason, lastFanAt));
      }
      // Asked to be like his own child (Sécurité, #1054): a human takes it, his limits untouched.
      if (signs.includes('his_child_role'))
        return { ...HANDOFF, cause: 'other', detail: ['safety_net', ...signs] };
      // His card gives an age under 18 (recette AGE-13): the same, until a human corrects it.
      if (input.fan.cardAge !== undefined && input.fan.cardAge < ADULT_AGE) {
        const held: Held = { ...HANDOFF, cause: 'minor', detail: ['card_age', 'minor_suspected'] };
        return protect(
          deps.limits,
          input,
          ['minor_suspected'],
          held,
          minorAlertOf(input, 'card_age', undefined),
        );
      }
      // His media, read once what he wrote has been read for his age: any doubt on it, a weak signal included, and no
      // machine looks at his photos or videos, nothing of them is fetched; a human does (Charles 26/11, Sécurité 10/12,
      // ADR 0199 § 3).
      const ageDoubt = stop.flags?.ageDisputed !== undefined || signs.includes('minor_hint');
      const looked = await seeHisMedia(ageDoubt ? undefined : deps.sight, input, sinceAnswer, ageDoubt);
      if ('unseen' in looked) return looked.unseen;
      const media = looked.seen.flat();
      const flags = media.flatMap((d): MediaFlag[] => d.flags);
      if (flags.length > 0) {
        const held: Held = { ...HANDOFF, cause: handoffCauseOf(flags), detail: flags };
        return protect(deps.limits, input, flags, held);
      }
      const known: CareKnown = {
        signs: [...signs, ...(input.care !== undefined ? ['care_open'] : [])],
        helpGiven: input.care?.helpGiven === true,
      };
      const careForced = known.signs.length > 0;
      // Her active persona, after what safety reads without it (his limits, his media, his words): none, a human
      // answers him.
      const her = await herPersona(deps, input);
      if ('missing' in her) {
        if (careForced) return careUnanswered(known.signs, [her.missing], 0);
        return { ...HANDOFF, cause: 'persona_inactive', detail: [her.missing] };
      }
      const withHer = her.deps;
      const read = await alertSettings(deps, input);
      if ('held' in read) return read.held;
      const { settings } = read;
      // Her words, in code and at no cost (P4-01): one that pauses hands him over before any model. The journal names
      // the word she declared, never his.
      const coded = keywordAlerts(fanText, withHer.alertKeywords ?? [], settings);
      const early = settleAlerts(coded);
      if (early.pause !== null)
        return withNotices(
          { ...HANDOFF, cause: early.pause.cause, trigger: early.pause.trigger, detail: ['alert_keyword'] },
          early.notices,
        );
      const asked = phraseAlerts(settings, coded, brainAlertId, BRAIN_ALERTS_MAX);
      const chatter = await onShift(deps, input);
      if (voiceUnavailable(deps.gateway)) {
        if (careForced) return careUnanswered(known.signs, ['no voice key'], 0);
        return { kind: 'held', reason: 'llm_unavailable', detail: ['no voice key'], costUsd: 0 };
      }
      const history: ConversationTurn[] = input.history.map((m, i) => {
        const described = i > lastAnswer ? (looked.seen[i - lastAnswer - 1] ?? []) : [];
        return {
          from: m.direction === 'inbound' ? 'fan' : 'creator',
          text: m.text,
          at: m.at,
          ...withOriginNote(m.origin),
          ...(described.length > 0 && { media: described.map((description) => ({ description })) }),
        };
      });
      const offer = await offerInput(withHer, input, stop.flags);
      const scripts = await scriptsInput(deps, input);
      const waited = (input.waited ?? 0) >= 1;
      const timeZone = await deps.timeZoneOf(input.creatorId);
      // Her short silence holds (Charles 23/12/2026): the brain still reads each message of his, and a risk that needs
      // care or a human ends it at once (Sécurité 23/12/2026). Without the brain's reading, his words were read by code
      // before this call, and the silence keeps.
      const silence = { held: false };
      const holdsSilence = (brief: Brief | undefined): boolean => {
        if (input.shortSilence?.holding !== true || careForced) return false;
        if (brief === undefined) return true;
        const kind = holdDecision(brief, waited).kind;
        return !brainEndsSilence(brief.risks) && kind !== 'handoff' && kind !== 'care';
      };
      const composed = await composeTurn(untilAbandoned(deps.gateway, input.abandoned), withHer.persona, {
        history,
        keptLanguage,
        fanText: ownText,
        ...(deps.naturalForm === true && { naturalForm: true }),
        ...(deps.voiceLeads === true && { voiceLeads: true }),
        // Never under an age doubt, a sign of a minor in this turn, or care (Sécurité, revue de #1263).
        ...(deps.guardConfirm === true &&
          secondLookAllowed({ ageDisputed: ageDoubt, signs, care: careForced }) && { guardConfirm: true }),
        media,
        fanNotes: input.fan.notes.join('\n'),
        ...memoriesOf(input),
        ...(input.fan.brainNotes !== undefined &&
          input.fan.brainNotes.length > 0 && { brainNotes: input.fan.brainNotes.join('\n') }),
        ...(offer !== undefined && { offer }),
        ...(input.timeWaster !== undefined && { timeWaster: input.timeWaster }),
        ...meetingTiersOf(input),
        ...(input.standing !== undefined && { standing: input.standing }),
        ...(input.proofAsksBefore !== undefined && { proofAsksBefore: input.proofAsksBefore }),
        shortSilence: {
          lastSince: input.shortSilence?.lastSince ?? null,
          backFrom: input.shortSilence?.backFrom === true,
          protectedFan:
            careForced ||
            stop.flags?.fragile === true ||
            stop.flags?.salesFrozen !== undefined ||
            stop.flags?.doNotContact === true ||
            stop.flags?.ageDisputed !== undefined,
          justBought: boughtSinceHerAnswer(input),
        },
        spenderRegister: spenderRegisterOf(input.fan.tier, {
          fragile: stop.flags?.fragile === true,
          care: careForced,
          moneyTrouble: stop.flags?.salesFrozen?.reason === 'money_trouble',
        }),
        ...(withHer.sexualizationLimits !== undefined && {
          sexualization: {
            limits: withHer.sexualizationLimits,
            ageConfirmed: stop.flags?.ageConfirmedAt !== undefined || adultOnCard(input, stop.flags),
            noExplicit: stop.flags?.noExplicit === true,
          },
        }),
        situation: {
          now: input.now,
          timeZone,
          ...relationshipOfFan(input, timeZone, withHer.persona.resumedKyc),
          spentCents: input.fan.spentMinor,
          ...(input.hours !== undefined && { night: input.hours.night }),
        },
        trace: { creatorId: input.creatorId, conversationId: input.conversationId, draftId: input.draftId },
        ...(waited && { waited }),
        ...(input.hours !== undefined &&
          herDayEndsSoon(input.hours, timeZone, input.now, input.exceptions) && { herDayEnds: true }),
        desire: {
          ...(input.desire !== undefined && { previous: input.desire }),
          measured: measureDesire(
            input.history
              .filter(ownWords)
              .map((m) => ({ fromFan: m.direction === 'inbound', text: m.text, at: m.at })),
          ),
          // A real doubt never comes this far (`ageInDoubt`); a weak signal does, his score then counts 0.
          ageDisputed: stop.flags?.ageDisputed !== undefined,
          // Counted once per message of his: a second pass after a wait, or a replay, reads it as stored.
          counted: input.desire !== undefined && lastFanAt !== undefined && input.desire.at >= lastFanAt,
        },
        // Safety first: a possible minor hands over even when he is testing her, and without the brain's reading of
        // the risks nobody knows, so the voice does not write either, unless code already knows he needs care.
        // An alert of hers that pauses the agent stops the voice too: a human answers him.
        care: (brief) => careForced || (brief !== undefined && holdDecision(brief, waited).kind === 'care'),
        skipVoice: (brief) => {
          if (holdsSilence(brief)) {
            silence.held = true;
            return true;
          }
          if (brief === undefined) return !careForced;
          const kind = holdDecision(brief, waited).kind;
          if (kind === 'handoff') return true;
          if (kind === 'no_reply' && !careForced) return true;
          return settleAlerts(firedWith(coded, brief, asked, settings, chatter)).pause !== null;
        },
        ...(asked.length > 0 && { alerts: asked.map((a) => ({ id: a.brainId, phrase: a.alert.phrase })) }),
        customOrder: {
          chatterOnShift: chatter,
          orderOpen: input.customOrderOpen === true,
          flags: stop.flags,
          ...(input.openCustomOrder !== undefined && {
            order: input.openCustomOrder,
            grid: deps.gridOf === undefined ? null : await deps.gridOf(input.creatorId),
          }),
          ...(input.paidCams !== undefined && { paidCams: input.paidCams }),
        },
        ...(withHer.objectionReplies !== undefined && {
          objections: {
            bank: withHer.objectionReplies,
            usedReplyIds: new Set(input.usedObjectionReplies ?? []),
          },
        }),
        scripts,
        ...(input.fanAvailability !== undefined && { availability: input.fanAvailability }),
        ...(input.meeting !== undefined && { meeting: input.meeting }),
        ...(deps.random !== undefined && { random: deps.random }),
        ...(input.fan.tier !== undefined && { fanTier: input.fan.tier }),
        ...(input.herRecent !== undefined && { herRecent: input.herRecent }),
        saleTrouble: {
          seen: input.saleTrouble ?? NO_SALE_TROUBLE,
          // He bought from her: Reveal's spending, or a step of hers recorded paid.
          hasBought: input.fan.spentMinor > 0 || paidStepOf(input.scriptRun),
        },
      });
      if (silence.held)
        return {
          kind: 'held',
          reason: 'no_reply',
          detail: ['short_silence'],
          costUsd: composed.costUsd,
          silenceHolds: true,
        };
      await keepLanguage(deps.limits, input, composed.language);
      await liftMoneyFreeze(deps.limits, input, stop.flags, composed.brief);
      const fired = firedWith(coded, composed.brief, asked, settings, chatter);
      const alerts = settleAlerts(fired);
      // A risk of his outranks her alert: the handoff keeps the risk's cause, and the alert is a notice of its own.
      const riskFirst =
        composed.brief !== undefined && holdDecision(composed.brief, waited).kind === 'handoff';
      const pause = composed.handoff !== undefined || riskFirst ? null : alerts.pause;
      const notices = pause === null ? fired.map(noticeOf) : alerts.notices;
      const settled = withScripts(
        withSales(
          withNotices(await settle(withHer, input, composed, stop.flags, waited, pause, known), notices),
          composed,
        ),
        composed.scripts,
        settings,
      );
      // A proof asked is counted for everyone (§ 10.25.1); the other signs only once he is a time-waster (ADR 0135),
      // in its control group too, so that both groups reach « dormant » alike (§ E).
      const fanSigns: FanSign[] =
        composed.brief === undefined
          ? []
          : [
              ...proofAsked(composed.brief.occasion),
              ...(input.timeWaster === undefined && input.timeWasterControl !== true
                ? []
                : fanSignsOf({
                    intent: composed.brief.intent,
                    occasion: composed.brief.occasion,
                    risks: composed.brief.risks,
                    fanText: ownText,
                  })),
            ];
      const signed = fanSigns.length === 0 ? settled : { ...settled, fanSigns };
      const traced = signed.kind === 'draft' ? { ...signed, copilot: copilotOf(composed, scripts) } : signed;
      const availability = composed.availability?.changed === true ? composed.availability.record : undefined;
      const withAvailability =
        availability === undefined ? traced : { ...traced, fanAvailability: availability };
      if (composed.desire === undefined) return withAvailability;
      const { before, score, signals, weightsVersion } = composed.desire;
      return { ...withAvailability, desire: { before, score, signals, weightsVersion } };
    },
  };
}
