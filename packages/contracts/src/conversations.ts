import { z } from 'zod';

import { ExternalMediaSchema } from './connector';
import { DesireBandSchema, DesireScoreSchema, DesireSignalSchema, DESIRE_SIGNALS_MAX } from './desire';
import {
  ConversationModeSchema,
  ConversationStateSchema,
  DraftStatusSchema,
  MessageAuthorSchema,
  MessageDirectionSchema,
  PlatformSchema,
} from './enums';
import { EventBodySchema } from './events';
import { GuardCodeSchema } from './guards';
import { ConversationIdSchema, DraftIdSchema, FanIdSchema, MessageIdSchema } from './ids';
import { CurrencySchema } from './money';
import { FanStandingSchema } from './to-talk';

/** DTOs of `/v1/conversations` (api.md): what the dashboard's inbox reads. Dates are ISO strings. */

/** Cursor pages (api.md § Pagination): `limit` 1 to 200, 50 by default; the cursor is opaque. */
export const PageQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(200).default(50),
  cursor: z.string().min(1).optional(),
});
export type PageQuery = z.infer<typeof PageQuerySchema>;

export function pageOf<T extends z.ZodType>(
  item: T,
): z.ZodObject<{ items: z.ZodArray<T>; nextCursor: z.ZodNullable<z.ZodString> }> {
  return z.object({ items: z.array(item), nextCursor: z.string().nullable() });
}

/**
 * His desire score as the tracking screens show it (P3-12): already cooled to the time of the answer (`desireNow`) and
 * its band taken from that cooled score, so the screen computes nothing. `null` while no `desire_scored` exists yet.
 */
export const ConversationDesireSchema = z.object({ score: DesireScoreSchema, band: DesireBandSchema });
export type ConversationDesire = z.infer<typeof ConversationDesireSchema>;

/**
 * `GET /v1/conversations/stop`: whether the emergency stop holds every message of this creator (global, or hers), so
 * that Suivi says it before a decision rather than after (recette CHAT-07). A stop on one conversation is not here.
 */
export const SendingStopSchema = z.object({
  stopped: z.boolean(),
  /**
   * The platforms where one of her accounts' sessions expired (recette REV-05): nothing is read there and nothing
   * leaves until it is captured again from the extension. Empty from a server that does not say it yet.
   */
  expiredSessions: z.array(PlatformSchema).default([]),
});
export type SendingStop = z.infer<typeof SendingStopSchema>;

/** Where a fan's age stands, as his conversation's line and the reader's badge say it (ADR 0178, Design 04/12). */
export const AGE_STATES = ['doubt', 'disputed', 'reported'] as const;
export const AgeStateSchema = z.enum(AGE_STATES);
export type AgeState = z.infer<typeof AgeStateSchema>;

/** Who holds a conversation, said to the person reading it: him, or another person (EQ-13). */
export const ConversationHolderSchema = z.enum(['you', 'other']);
export type ConversationHolder = z.infer<typeof ConversationHolderSchema>;

/** The longest preview of a message in the list: a line, never the message read outside its conversation. */
export const LAST_MESSAGE_MAX = 120;

/**
 * The latest message of a conversation, as a line of the list shows it under his name (écran Messages, 24/12): who
 * wrote it, its first words, and the kind of its first media for a message without text.
 */
export const LastMessageSchema = z.object({
  from: z.enum(['fan', 'us']),
  /** Cut by characters: an emoji counts for one there and two here. */
  text: z.string().max(LAST_MESSAGE_MAX * 2),
  media: ExternalMediaSchema.shape.kind.nullable(),
});
export type LastMessage = z.infer<typeof LastMessageSchema>;

export const ConversationSummarySchema = z.object({
  id: ConversationIdSchema,
  fanId: FanIdSchema,
  fanDisplayName: z.string(),
  state: ConversationStateSchema,
  mode: ConversationModeSchema,
  lastInboundAt: z.iso.datetime().nullable(),
  lastOutboundAt: z.iso.datetime().nullable(),
  unreadCount: z.number().int().min(0),
  updatedAt: z.iso.datetime(),
  desire: ConversationDesireSchema.nullable(),
  /**
   * Who holds it, for the person reading (ADR 0025, EQ-13): `you`, routed to him or his takeover not ended, so a human
   * hand is his (« Tu as la main ») and he gives it back; `other`, another person the same way, whose hand a chatter
   * only reads; `null`, nobody: the agent, or a handoff waiting for whoever is on shift.
   */
  heldBy: ConversationHolderSchema.nullable(),
  /**
   * The care mode open on him since then (ADR 0088): the agent answers him with care, every answer validated by a
   * human, nothing sold; `null`, none is open. Never read by a creator (ADR 0063): the inbox is the agency's.
   */
  careSince: z.iso.datetime().nullable(),
  /**
   * His age is in doubt or he was blocked as a minor (ADR 0178): nobody writes to him, so his line never says « Tu as
   * la main » (Design, recette 04/12). False from an older server.
   */
  ageMuted: z.boolean().default(false),
  /**
   * Where his age stands, for the words of his line and of the reader's badge (Design, recette 04/12): `doubt` (a doubt,
   * or his limits unreadable), `disputed` (a strong suspicion, or « Bloquer et signaler » decided), `reported` (blocked
   * and reported); `null` when his age stops nobody. Null from an older server.
   */
  ageState: AgeStateSchema.nullable().default(null),
  /**
   * What he spent with her, his tier and his last purchase, for whoever answers him, a chatter included (Charles,
   * 24/12): the inbox is the agency's, a creator never reads it. In a chatter's list, his tier alone (`spentMinor` and
   * `lastPurchaseAt` null): the amounts are in the conversation he opens. Null from an older server.
   */
  standing: FanStandingSchema.extend({ spentMinor: FanStandingSchema.shape.spentMinor.nullable() })
    .nullable()
    .default(null),
  /**
   * The latest message either way; `null` before any, and while his age is in doubt (nothing of his is repeated outside
   * his conversation). Null from an older server.
   */
  lastMessage: LastMessageSchema.nullable().default(null),
  /**
   * He only touched a ready-made phrase and nobody wrote to him since, an automatic message set aside: he waits for a
   * person. False from an older server.
   */
  touched: z.boolean().default(false),
  /**
   * Her side blocked him on the platform: nothing written reaches him, so his line waits for nobody. False for a
   * creator, who never reads it, and from an older server.
   */
  blocked: z.boolean().default(false),
  /**
   * In `error`, and nobody can tell whether the message left (« Peut-être parti »): someone looks on the platform before
   * anything is sent again. False from an older server.
   */
  isSendUnsure: z.boolean().default(false),
});
export type ConversationSummary = z.infer<typeof ConversationSummarySchema>;

/**
 * The step of her script that leaves with a draft once approved (ADR 0098 § 5), as the platform names it: what the
 * person approving reads before « Valider » (recette REV-03). Names are `null` when the script is no longer in the
 * catalogue read from the platform; `priceMinor` 0 is an offered step.
 */
export const DraftScriptStepViewSchema = z.object({
  scriptName: z.string().nullable(),
  /** Its place in the script, from 0. */
  stepIndex: z.number().int().nonnegative(),
  stepName: z.string().nullable(),
  priceMinor: z.number().int().nonnegative(),
  currency: CurrencySchema,
  /** It sends a media of her vault. */
  hasMedia: z.boolean(),
});
export type DraftScriptStepView = z.infer<typeof DraftScriptStepViewSchema>;

export const DraftViewSchema = z.object({
  id: DraftIdSchema,
  status: DraftStatusSchema,
  bubbles: z.array(z.string()),
  finalBubbles: z.array(z.string()).nullable(),
  createdAt: z.iso.datetime(),
  /**
   * A first answer the agent wrote was set aside by a blocking guard and written again (IA-08): the guards it broke,
   * said discreetly under the draft (« 1 réponse écartée : un aveu d’IA »). Empty when the first answer went through.
   */
  retried: z.array(GuardCodeSchema).default([]),
  /**
   * The step of her script that leaves with it, after the bubbles; `null` when none does. Always said by the API;
   * optional so that a view written before it still reads.
   */
  scriptStep: DraftScriptStepViewSchema.nullable().exactOptional(),
});
export type DraftView = z.infer<typeof DraftViewSchema>;

export const ConversationDetailSchema = ConversationSummarySchema.extend({
  /** Whole: opening him is written down (ADR 0025). */
  standing: FanStandingSchema.nullable().default(null),
  /** Drafts still waiting for a decision or being sent, oldest first. */
  openDrafts: z.array(DraftViewSchema),
  /**
   * The latest draft whose send failed for good, while nothing left after it (in `error`, or since the fan wrote
   * again, recette CHAT-12), so that a person reads what did not leave and sends it in Reveal. `null` otherwise.
   */
  failedDraft: DraftViewSchema.nullable(),
  /** When that send failed, and whether nobody can tell if it left. Null with no `failedDraft`, or from an older server. */
  failedSend: z.object({ at: z.iso.datetime(), isUnsure: z.boolean() }).nullable().default(null),
  /**
   * Whether her messages can be taken back from the platform now: the sending key writes for this account (ADR 0213
   * § 25). False from an older server.
   */
  canWithdraw: z.boolean().default(false),
  /**
   * Whether Impera may send through her account (its write guard, `ConnectorConfig.writes`): off, « Valider » would
   * only fail, so Suivi offers to copy the draft for Reveal instead (recette 04/12, L03-23). True from an older server.
   */
  sendable: z.boolean().default(true),
  /** When he was last seen on the platform, as last read there; `null` when never read, or from an older server. */
  lastOnlineAt: z.iso.datetime().nullable().default(null),
});
export type ConversationDetail = z.infer<typeof ConversationDetailSchema>;

/**
 * `POST /v1/conversations/:id/drafts/:draftId/placed?creatorId=`: the draft copied from Suivi into Reveal by the person
 * reading, the gesture the copilot panel calls `placed` (ADR 0086 § 4): it stays pending, what leaves decides it.
 */
export const PlaceDraftBodySchema = z.strictObject({ edited: z.boolean() });
export type PlaceDraftBody = z.infer<typeof PlaceDraftBodySchema>;

/**
 * One media of a message, as Suivi shows it (SUIVI-26): its kind and lock as the platform listed it, and what it shows
 * (`MediaDescription.factualDescription`) once the `media` module described and kept it, `null` before. No thumbnail:
 * Impera keeps no picture of a message's media.
 */
export const MessageMediaViewSchema = ExternalMediaSchema.pick({ kind: true, isLocked: true }).extend({
  description: z.string().min(1).nullable(),
});
export type MessageMediaView = z.infer<typeof MessageMediaViewSchema>;

/**
 * A message of hers taken back from the platform: `asked` while nobody knows whether it is gone, `withdrawn` once it is.
 * Its words stay readable here.
 */
export const MessageWithdrawalSchema = z.object({
  state: z.enum(['asked', 'withdrawn']),
  at: z.iso.datetime(),
  /** Whoever took it back; `isYou` to the person who reads. */
  by: z.object({ name: z.string(), isYou: z.boolean() }),
});
export type MessageWithdrawal = z.infer<typeof MessageWithdrawalSchema>;

export const MessageViewSchema = z.object({
  id: MessageIdSchema,
  direction: MessageDirectionSchema,
  author: MessageAuthorSchema,
  text: z.string(),
  /** Its media, in the platform's order; none for a text. */
  media: z.array(MessageMediaViewSchema),
  priceMinor: z.number().int().min(0).nullable(),
  currency: CurrencySchema.nullable(),
  isPaid: z.boolean(),
  draftId: DraftIdSchema.nullable(),
  platformCreatedAt: z.iso.datetime(),
  /** A ready-made phrase he touched, not words of his own (ADR 0110). False from an older server. */
  touched: z.boolean().default(false),
  /** Null when nobody took it back, or from an older server. */
  withdrawal: MessageWithdrawalSchema.nullable().default(null),
});
export type MessageView = z.infer<typeof MessageViewSchema>;

/**
 * `GET /v1/conversations/:id/messages/around?at=`: the messages around the one that raised a doubt on his age (ADR
 * 0178 § 2), newest first, for the owner and the managers of her.
 */
export const MessagesAroundQuerySchema = z.object({ at: z.iso.datetime() });
export const MessagesAroundSchema = z.object({ items: z.array(MessageViewSchema) });
export type MessagesAround = z.infer<typeof MessagesAroundSchema>;

export const ConversationEventViewSchema = z.intersection(
  z.object({ seq: z.number().int().min(1), actor: z.string(), createdAt: z.iso.datetime() }),
  EventBodySchema,
);
export type ConversationEventView = z.infer<typeof ConversationEventViewSchema>;

/** At most this many points in the reader's desire curve: the most recent ones. */
export const DESIRE_POINTS_MAX = 200;

/**
 * One point of the reader's desire curve: one `desire_scored` event. `before` is the stored score cooled to this
 * message (`null` on the first point); the cooling between two messages reads as the gap between a point's `score` and
 * the next one's `before`.
 */
export const DesirePointSchema = z.object({
  at: z.iso.datetime(),
  before: DesireScoreSchema.nullable(),
  score: DesireScoreSchema,
  signals: z.array(DesireSignalSchema).max(DESIRE_SIGNALS_MAX),
});
export type DesirePoint = z.infer<typeof DesirePointSchema>;

/** `GET /conversations/:id/desire`: the points, oldest first. */
export const DesireCurveSchema = z.object({ points: z.array(DesirePointSchema).max(DESIRE_POINTS_MAX) });
export type DesireCurve = z.infer<typeof DesireCurveSchema>;

/** Bodies of the dashboard's commands. */
export const ApproveDraftBodySchema = z.object({
  /** Present when the operator edited the bubbles before approving. */
  bubbles: z.array(z.string().trim().min(1).max(2_000)).min(1).max(10).optional(),
});
export const RejectDraftBodySchema = z.object({ reason: z.string().trim().min(1).max(500).optional() });
/** `POST …/drafts/:draftId/settle`: what the person saw on the platform of a send nobody could tell about. */
export const SettleSendBodySchema = z.strictObject({ left: z.boolean() });
/**
 * `POST …/messages/:messageId/withdraw`: gone, refused by the platform (it is still there), or nobody knows (no answer,
 * the message stays `asked`).
 */
export const WithdrawResultSchema = z.object({ outcome: z.enum(['withdrawn', 'refused', 'unknown']) });
export type WithdrawResult = z.infer<typeof WithdrawResultSchema>;
/** `POST …/messages/:messageId/withdrawal`: what the person saw on the platform of a message `asked`. */
export const SettleWithdrawalBodySchema = z.strictObject({ gone: z.boolean() });
export const TakeoverBodySchema = z.object({ reason: z.string().trim().min(1).max(500).optional() });
/**
 * How long « Annuler » stays after a cut, in seconds (maquette du 27/11): long enough to see the mistake, short enough
 * to forget.
 */
export const TAKEOVER_UNDO_SECONDS = 8;

/** `note`: what the chatter wants her to remember about the fan, kept as an `operator_note` fact (P3-02), one line. */
export const ReleaseBodySchema = z.object({ note: z.string().trim().min(1).max(300).optional() });
export const SetModeBodySchema = z.object({ mode: ConversationModeSchema });
/** `POST /v1/conversations/:id/care/close`: « Il va mieux », a manager or the owner closes the care mode (ADR 0088 § 7). */
export const CloseCareBodySchema = z.object({ reason: z.string().trim().min(1).max(500).optional() });
