import { z } from 'zod';

import {
  MessageAuthorSchema,
  MessageDirectionSchema,
  MessageOriginSchema,
  PlatformSchema,
  SessionStateSchema,
} from './enums';
import { PlatformAccountIdSchema } from './ids';
import { CurrencySchema } from './money';

/**
 * Data crossing the `PlatformConnector` port (docs/architecture/connectors.md). Platform identifiers are opaque
 * strings; the core never interprets them.
 */

/** A platform object as the platform names it. */
export const ExternalRefSchema = z.object({
  platform: PlatformSchema,
  id: z.string().min(1),
});
export type ExternalRef = z.infer<typeof ExternalRefSchema>;

export const ConversationSnapshotSchema = z.object({
  ref: ExternalRefSchema,
  fanRef: ExternalRefSchema,
  fanDisplayName: z.string(),
  /** `null` when the platform cannot tell without opening the conversation (`capabilities.unreadWithoutOpen`). */
  unreadCount: z.number().int().min(0).nullable(),
  lastMessageAt: z.iso.datetime().nullable(),
  lastMessagePreview: z.string().optional(),
  /**
   * When the conversation started on the platform, when it says (« fan repris », 03/12/2026): one that started before
   * Impera first read the account was followed by people first. Absent: the platform does not say.
   */
  startedAt: z.iso.datetime().optional(),
  /** The team's note about the fan (« Note client »), empty when it was emptied. Absent: this read does not say. */
  note: z.string().optional(),
  /**
   * Where the fan stands on the platform: blocked there by her side, and when he was last seen on it (`null`: it does
   * not say). Absent: this read says nothing of either.
   */
  fanPresence: z.object({ blocked: z.boolean(), lastOnlineAt: z.iso.datetime().nullable() }).optional(),
});
export type ConversationSnapshot = z.infer<typeof ConversationSnapshotSchema>;

export const ExternalMediaSchema = z.object({
  ref: ExternalRefSchema,
  /** `unknown`: the way it was read gives the media without its kind; a later read that knows it says it. */
  kind: z.enum(['image', 'video', 'audio', 'unknown']),
  /** Locked behind a price (PPV bundle) until bought. */
  isLocked: z.boolean(),
});
export type ExternalMedia = z.infer<typeof ExternalMediaSchema>;

export const ExternalMessageSchema = z.object({
  ref: ExternalRefSchema,
  conversationRef: ExternalRefSchema,
  direction: MessageDirectionSchema,
  text: z.string(),
  media: z.array(ExternalMediaSchema),
  priceMinor: z.number().int().min(0).nullable(),
  currency: CurrencySchema.nullable(),
  isPaid: z.boolean(),
  /** Name of the team member who sent an outbound message, when the platform shows it. */
  senderLabel: z.string().optional(),
  /**
   * Who wrote it, when the adapter can tell: the fan, the account's own « bot » member (`ai`), or someone else on the
   * creator's side (`human`: the creator herself or a chatter). Absent when the platform does not say.
   */
  author: MessageAuthorSchema.optional(),
  /** Written by an automation of the platform, or his answer to a story (ADR 0110); absent otherwise. */
  origin: MessageOriginSchema.optional(),
  createdAt: z.iso.datetime(),
});
export type ExternalMessage = z.infer<typeof ExternalMessageSchema>;

export const ExternalTransactionSchema = z.object({
  ref: ExternalRefSchema,
  fanRef: ExternalRefSchema,
  conversationRef: ExternalRefSchema.optional(),
  messageRef: ExternalRefSchema.optional(),
  kind: z.enum(['ppv', 'tip', 'subscription', 'other']),
  amountMinor: z.number().int(),
  currency: CurrencySchema,
  createdAt: z.iso.datetime(),
});
export type ExternalTransaction = z.infer<typeof ExternalTransactionSchema>;

/** A media the core asks the platform to send: one of the creator's already-uploaded items, maybe priced. */
export const OutboundMediaSchema = z.object({
  mediaRefs: z.array(ExternalRefSchema).min(1),
  text: z.string(),
  priceMinor: z.number().int().min(0).nullable(),
  currency: CurrencySchema.nullable(),
});
export type OutboundMedia = z.infer<typeof OutboundMediaSchema>;

export const SendResultSchema = z.object({
  messageRef: ExternalRefSchema,
  sentAt: z.iso.datetime(),
});
export type SendResult = z.infer<typeof SendResultSchema>;

/** After a send whose outcome is unknown (timeout), whether the message really reached the platform. */
export const VerifyResultSchema = z.discriminatedUnion('status', [
  z.object({ status: z.literal('sent'), messageRef: ExternalRefSchema }),
  z.object({ status: z.literal('not_found') }),
]);
export type VerifyResult = z.infer<typeof VerifyResultSchema>;

/* ---------------------------------------------------------------------------------------------------------------
 * The readings of ADR 0018: what a chatter sees beside a conversation, the platform's scripts and its vault. In the
 * glossary's words, with no platform's own field: each adapter translates in its infra.
 * ------------------------------------------------------------------------------------------------------------ */

/** A media as the platform lists it, without its file. */
const PlatformMediaSchema = ExternalMediaSchema.pick({ ref: true }).extend({
  kind: z.enum(['image', 'video', 'audio']),
});
export type PlatformMedia = z.infer<typeof PlatformMediaSchema>;

/** The fan as the platform shows him beside the conversation (`getFanProfile`). Amounts in minor units. */
export const FanProfileSchema = z.object({
  fanRef: ExternalRefSchema,
  /** When he joined the platform. */
  joinedAt: z.iso.datetime(),
  /** His first subscription to the creator, `null` when the platform does not know one. */
  subscribedAt: z.iso.datetime().nullable(),
  /** When the current subscription ends, and whether it renews by itself. */
  subscriptionEndsAt: z.iso.datetime().nullable(),
  autoRenew: z.boolean(),
  totalSpentMinor: z.number().int().min(0),
  currency: CurrencySchema,
  lastPaidAt: z.iso.datetime().nullable(),
  /** When his card was checked: the only age-related fact a platform may give; `null` when never. */
  cardVerifiedAt: z.iso.datetime().nullable(),
});
export type FanProfile = z.infer<typeof FanProfileSchema>;

/**
 * His seniority with the creator as the platform gives it (`getConversationSeniority`, « fan repris », 03/12/2026): his
 * first subscription, `null` when the platform does not know one. Read once per fan, then kept.
 */
export const ConversationSenioritySchema = z.object({ subscribedAt: z.iso.datetime().nullable() });
export type ConversationSeniority = z.infer<typeof ConversationSenioritySchema>;

/** « Note client » (`getFanNote`): read live, never stored nor logged by Impera (ADR 0018 § 1). Empty when none. */
export const FanNoteSchema = z.object({ text: z.string() });
export type FanNote = z.infer<typeof FanNoteSchema>;

/** « Notes du modèle » (`getCreatorNotes`): what the platform shows about the creator beside a conversation. */
export const CreatorNoteSchema = z.object({ text: z.string().min(1) });
export type CreatorNote = z.infer<typeof CreatorNoteSchema>;

/** What the platform sends a new subscriber by itself, as `platform_accounts.arrival_seen` keeps it. */
export const PlatformArrivalSchema = z.object({
  /** Her welcome's first message, the only one the platform gives; empty, none. */
  welcome: z.string(),
  /** `null`, the platform does not say. */
  welcomeDelaySeconds: z.number().int().positive().nullable(),
  /** The ready-made openers he may tap; none when she has them off. */
  openers: z.array(z.string()),
});

/**
 * Her public profile on the platform (`getCreatorProfile`, ADR 0154): her bio as every subscriber could read it before
 * writing to her; empty when she has none. Read only: Impera never writes it.
 */
export const CreatorProfileSchema = z.object({
  bio: z.string(),
  /** What the platform sends a new subscriber by itself; absent, not read this time. */
  arrival: PlatformArrivalSchema.optional(),
});
export type CreatorProfile = z.infer<typeof CreatorProfileSchema>;

/** One bundle the fan was offered in the conversation, bought or not. */
const PpvOfferSchema = z.object({
  ref: ExternalRefSchema,
  /** 0 for a free bundle. */
  priceMinor: z.number().int().min(0),
  isPaid: z.boolean(),
  sentAt: z.iso.datetime(),
  media: z.array(PlatformMediaSchema),
});

/** The PPV tab of a fan (`getFanPpvStats`): how many priced bundles he bought, the price range, every bundle. */
export const FanPpvStatsSchema = z.object({
  purchased: z.number().int().min(0),
  offered: z.number().int().min(0),
  highestPriceMinor: z.number().int().min(0).nullable(),
  lowestPriceMinor: z.number().int().min(0).nullable(),
  currency: CurrencySchema,
  /** When the last priced bundle was sent to him, bought or not; `null` when none was. */
  lastOfferAt: z.iso.datetime().nullable(),
  /** Newest first, priced and free. */
  bundles: z.array(PpvOfferSchema),
});
export type FanPpvStats = z.infer<typeof FanPpvStatsSchema>;

/** A script's moment (☀️ / 🌙 in the platform's naming): the selling engine's « temps présent » rule reads it. */
export const PlatformScriptMomentSchema = z.enum(['day', 'night']);
export type PlatformScriptMoment = z.infer<typeof PlatformScriptMomentSchema>;

/** One step of a platform script: its text, the media it sells, its previews and its price. */
/** A platform's reduced price on a step: either part may be missing, a discount all the same, never both. */
export const PlatformStepDiscountSchema = z
  .object({
    /** Minor units, VAT included. */
    priceMinor: z.number().int().min(0).nullable(),
    /** How long it lasts, in minutes. */
    minutes: z.number().int().min(0).nullable(),
  })
  .refine((discount) => discount.priceMinor !== null || discount.minutes !== null, {
    message: 'A discount says its price or its duration',
  });
export type PlatformStepDiscount = z.infer<typeof PlatformStepDiscountSchema>;

/**
 * What the platform counts on a step since it exists, every seller together, never by day nor by fan (ADR 0129 § 12):
 * its sends, its packs paid and what they brought. Kept one row a day, so that a period reads as a difference.
 */
/** The ceiling of a step's totals: the column's 32-bit integer, so that an aberrant value is set aside, never stored. */
export const PLATFORM_STEP_TOTAL_MAX = 2_147_483_647;
const stepTotal = z.number().int().min(0).max(PLATFORM_STEP_TOTAL_MAX);

export const PlatformStepTotalsSchema = z.object({
  sent: stepTotal,
  purchased: stepTotal,
  /** Minor units, VAT included, as the platform shows it. */
  paidMinor: stepTotal,
});
export type PlatformStepTotals = z.infer<typeof PlatformStepTotalsSchema>;

export const PlatformScriptStepSchema = z.object({
  /** The step as the platform names it: what a send of this step refers to. */
  ref: ExternalRefSchema,
  /** Its place in the script, from 0: by rank, the branches of a rank by `ref` (a send names `ref`, never this). */
  index: z.number().int().min(0),
  /**
   * The platform's own rank of the step (Reveal's `stepIndex`), kept as it is: two steps of a script with the same are
   * branches of one step (ADR 0112), never two steps one after the other. Their condition, default and order are
   * Impera's, set in the CRM: Reveal's API gives none.
   */
  platformIndex: z.number().int().min(0),
  name: z.string(),
  text: z.string(),
  media: z.array(PlatformMediaSchema),
  previewMedia: z.array(PlatformMediaSchema),
  /** Minor units, VAT included; 0 for a free step. */
  priceMinor: z.number().int().min(0),
  currency: CurrencySchema,
  /**
   * A reduced price for a time, set on the platform (Reveal's « Tarif réduit »), as it gives it; `null` when the step
   * has none. Impera never sells at it: such a step is never sent and its script never offered (recette 16/11, Charles).
   */
  discount: PlatformStepDiscountSchema.nullable(),
  /** Its totals as the platform counts them (ADR 0129 § 12); absent when the platform gives none. Never in a version. */
  totals: PlatformStepTotalsSchema.optional(),
});
export type PlatformScriptStep = z.infer<typeof PlatformScriptStepSchema>;

/** « Script natif » (`listPlatformScripts`): a selling script stored on the platform, its steps in order. */
export const PlatformScriptSchema = z.object({
  ref: ExternalRefSchema,
  name: z.string(),
  moment: PlatformScriptMomentSchema.nullable(),
  steps: z.array(PlatformScriptStepSchema).min(1),
});
export type PlatformScript = z.infer<typeof PlatformScriptSchema>;

/**
 * A step already sent to a fan, as the platform tells (`getScriptHistory`): the platform is the only source, a step
 * listed here never goes again (ADR 0018 § 5). `purchased`: the fan bought it (its price is read in the catalogue,
 * `listPlatformScripts`). `stepRef` is the platform's own id of the step, unique on the account. The platform gives no
 * time of sending: the core reads it from its own record of the send.
 */
export const SentScriptStepSchema = z.object({ stepRef: ExternalRefSchema, purchased: z.boolean() });
export type SentScriptStep = z.infer<typeof SentScriptStepSchema>;

/**
 * A media of the creator's vault on the platform (`listVaultMedia`), with its folder (ADR 0099 § 2 to 4).
 * `folderPosition`: its rank in the platform's own list of that folder (or of the vault's root), from 0, as the pages
 * came one after the other. The CRM does not keep that rank, which moves at each new upload: `media_platform_refs.
 * folder_position` keeps the rank among the media of the same folder uploaded at the same millisecond, in this list's
 * order (`vaultRefsOf`), and the order is rebuilt from the upload time, then that rank. `folder.moment`: ☀️ or 🌙 read in the folder's name, which is what decides. `description`:
 * the platform's text, a starting point never validated. `blurhash`: its blurred preview (`BlurhashSchema`). `suggestedPriceMinor`: the platform's suggested range, in the
 * platform's minor unit (euro cents on Reveal, like its other prices; to confirm at the first real read), only shown.
 */
/** Longest vault folder name kept (`media_platform_refs.folder_name`, CHECK): longer, the connector cuts it. */
export const VAULT_FOLDER_NAME_MAX = 200;
/** Longest platform text on a vault media kept (`media_platform_refs.platform_description`, CHECK): longer, cut. */
export const VAULT_DESCRIPTION_MAX = 2_000;
/**
 * A blurhash (base 83, at most 9 × 9 components: 4 + 2 × 81 characters), the platform's own blurred preview of a media:
 * a few colours computed from the image, never the image nor a link to it (ADR 0030 § 4). The screen draws it as the
 * media's blurred tile (`media_platform_refs.preview_blurhash`, CHECK).
 */
export const VAULT_BLURHASH_MAX = 166;
export const BlurhashSchema = z
  .string()
  .min(6)
  .max(VAULT_BLURHASH_MAX)
  .regex(/^[0-9A-Za-z#$%*+,\-.:;=?@[\]^_{|}~]+$/);

export const VaultMediaSchema = z.object({
  ref: ExternalRefSchema,
  kind: PlatformMediaSchema.shape.kind,
  folder: z
    .object({
      ref: ExternalRefSchema,
      name: z.string().max(VAULT_FOLDER_NAME_MAX),
      moment: PlatformScriptMomentSchema.nullable(),
    })
    .nullable(),
  folderPosition: z.number().int().min(0),
  durationSeconds: z.number().min(0).nullable(),
  createdAt: z.iso.datetime(),
  description: z.string().max(VAULT_DESCRIPTION_MAX).nullable(),
  suggestedPriceMinor: z.object({ min: z.number().int().min(0), max: z.number().int().min(0) }).nullable(),
  /** The platform's blurred preview; `null` when it gives none or one that does not read as a blurhash. */
  blurhash: BlurhashSchema.nullable(),
  /** The platform says it was sent for free (in a message or a Mass DM): offered, never sold again (ADR 0145 § 2). */
  sentForFree: z.boolean(),
});
export type VaultMedia = z.infer<typeof VaultMediaSchema>;

/**
 * A vault file read by `fetchMedia` (ADR 0113): written to a temporary file the caller removes, never kept.
 * `contentType` is what the platform said, `null` when it said nothing; the caller reads the true type from the bytes.
 */
export const FetchedMediaSchema = z.object({
  bytes: z.number().int().min(0),
  contentType: z.string().nullable(),
});
export type FetchedMedia = z.infer<typeof FetchedMediaSchema>;

/**
 * What a connector can do; the core adapts to it, never the other way round. A reading of ADR 0018 is called only
 * when its flag is true, never because the method exists.
 */
export const ConnectorCapabilitiesSchema = z.object({
  unreadWithoutOpen: z.boolean(),
  sendMedia: z.boolean(),
  transactions: z.boolean(),
  markRead: z.boolean(),
  typing: z.boolean(),
  realtime: z.boolean(),
  /** `getFanProfile`. */
  fanProfile: z.boolean(),
  /** `getFanNote`. */
  fanNoteRead: z.boolean(),
  /** `setFanNote`: a platform may let the note be read without letting it be written (ADR 0018 § 1). */
  fanNoteWrite: z.boolean(),
  /** `getCreatorNotes`. */
  creatorNotes: z.boolean(),
  /** `getFanPpvStats`. */
  ppvStats: z.boolean(),
  /** `listPlatformScripts` and `sendScriptStep`. */
  scripts: z.boolean(),
  /** `getScriptHistory`. */
  scriptHistory: z.boolean(),
  /** `listVaultMedia`. */
  vault: z.boolean(),
  /** `fetchMedia`: a vault file read to a temporary file, never kept (ADR 0113). */
  mediaDownload: z.boolean(),
  /** `readVaultPreview`: a vault media's small picture read on demand, never kept (ADR 0138). */
  vaultPreview: z.boolean(),
  /** `getCreatorProfile`: her public profile as every subscriber reads it, read only (ADR 0154). */
  creatorProfile: z.boolean(),
  /** `listFanLists`: the lists she sorts her fans in, with who is in each, read only (ADR 0209). */
  fanLists: z.boolean(),
});
export type ConnectorCapabilities = z.infer<typeof ConnectorCapabilitiesSchema>;

export const ConnectorErrorCodeSchema = z.enum([
  'session_expired',
  'rate_limited',
  'not_found',
  'transient',
  'fatal',
]);
export type ConnectorErrorCode = z.infer<typeof ConnectorErrorCodeSchema>;

/** Pushed by a connector that subscribes to a realtime channel. */
export const ConnectorEventSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('message'), message: ExternalMessageSchema }),
  z.object({ type: z.literal('transaction'), transaction: ExternalTransactionSchema }),
  z.object({ type: z.literal('session'), state: SessionStateSchema }),
]);
export type ConnectorEvent = z.infer<typeof ConnectorEventSchema>;

export type Unsubscribe = () => Promise<void>;

/**
 * `platform_accounts.connector_config` (connectors.md § Règles de bonne conduite): the polling rhythm and the
 * circuit breaker. Every field has a default, so `{}` is a valid configuration.
 */
export const ConnectorConfigSchema = z.object({
  /** Seconds between two polls of the account. */
  pollIntervalSeconds: z.number().int().min(15).max(3_600).default(60),
  /** Random extra wait added to each poll, so the rhythm is never regular. */
  jitterSeconds: z.number().int().min(0).max(300).default(20),
  /** Consecutive failed polls before the breaker opens. */
  breakerThreshold: z.number().int().min(1).max(50).default(5),
  /** How long an open breaker keeps the account quiet. */
  breakerPauseMinutes: z.number().int().min(1).max(240).default(10),
  /**
   * Write guard: whether Impera may send anything through this account. Off by default, so a newly registered
   * account is only read; turned on by hand once the account is the one meant to answer (the test fan account first).
   */
  writes: z.boolean().default(false),
});
export type ConnectorConfig = z.infer<typeof ConnectorConfigSchema>;

/**
 * `POST /v1/connector/sessions`: the extension's « Sync » button sends the platform session it read, with the owner's
 * extension link (ADR 0066 § 7). The session is opaque to the core (each adapter reads its own shape), stored
 * encrypted, never logged and never sent back.
 */
export const ConnectorSessionBodySchema = z.object({
  platformAccountId: PlatformAccountIdSchema,
  session: z.string().min(1).max(65_536),
  /**
   * The owner's gesture (ADR 0147): `click` on « Synchroniser », or `open`, the extension syncing alone when the popup
   * opens. `open` only adds refusals: an account with no session yet, or none whose member is pinned.
   */
  trigger: z.enum(['click', 'open']).optional(),
});
export type ConnectorSessionBody = z.infer<typeof ConnectorSessionBodySchema>;

/**
 * What the « Sync » stored: its state and the token's own expiry. Reveal's token lives 24 h from the login to Reveal,
 * never from the « Sync » (reveal-connector-spec.md § 2): `reconnectFirst` says it has under 20 h left, so the owner
 * logs out of Reveal and in again, then syncs once more. Never a value of the session.
 */
export const ConnectorSessionStoredSchema = z.object({
  sessionState: z.enum(['valid', 'warning']),
  expiresAt: z.iso.datetime().nullable(),
  reconnectFirst: z.boolean(),
  /**
   * The session in place was kept (ADR 0147 § 7): it still holds and expires later than the one sent. The answer then
   * speaks of the session kept.
   */
  kept: z.boolean(),
});
export type ConnectorSessionStored = z.infer<typeof ConnectorSessionStoredSchema>;

/**
 * `GET /v1/connector/accounts?platform=`: the accounts the extension may sync, for the owner's link only (ADR 0066 § 7).
 * Never the session itself, only its state and when it last changed.
 */
export const ConnectorAccountChoiceSchema = z.object({
  id: PlatformAccountIdSchema,
  platform: PlatformSchema,
  handle: z.string(),
  creatorName: z.string(),
  sessionState: SessionStateSchema,
  sessionUpdatedAt: z.iso.datetime().nullable(),
  /**
   * The platform's id of the model the stored session speaks for; for an account never synced (`none`), the model the
   * sales register already links to it, so that its first « Sync » takes that model; else `null` (ADR 0147 § 4): the
   * extension sends a session to the one account whose model the tab names. The owner's link only, never logged.
   */
  modelId: z.string().nullable().optional(),
});
export type ConnectorAccountChoice = z.infer<typeof ConnectorAccountChoiceSchema>;

export const ConnectorAccountsQuerySchema = z.object({ platform: PlatformSchema });

export const ConnectorAccountsSchema = z.object({ accounts: z.array(ConnectorAccountChoiceSchema) });
export type ConnectorAccounts = z.infer<typeof ConnectorAccountsSchema>;

/** The « Sync » refusals the extension tells apart (`/v1/connector/sessions`). */
export const CONNECTOR_LINK_FORBIDDEN = 'connector_link_forbidden';
export const CONNECTOR_SESSION_UNPROCESSABLE = 'connector_session_unprocessable';
export const CONNECTOR_SESSION_CONFLICT = 'connector_session_conflict';
/** The session of another team member than the « bot » member the account was first synced with (P2-02). */
export const CONNECTOR_SESSION_MEMBER_CONFLICT = 'connector_session_member_conflict';
/** A sync « à l'ouverture » on an account never synced by hand, or whose member is not pinned (ADR 0147 § 1, § 4). */
export const CONNECTOR_SESSION_AUTO_UNPROCESSABLE = 'connector_session_auto_unprocessable';

/**
 * One AI account's platform session as the owner's « À faire » reads it (audit métier, robustesse, 06/12): whose
 * account, its state, the token's own expiry, and whether it dies before the next day's reminder would find it fresh
 * (`endsSoon`, the « Sync »'s own notion of a fresh login). An account never synced is left out. Never the session.
 */
export const AiSessionSchema = z.strictObject({
  platformAccountId: PlatformAccountIdSchema,
  platform: PlatformSchema,
  creatorName: z.string(),
  state: z.enum(['valid', 'warning', 'expired']),
  expiresAt: z.iso.datetime().nullable(),
  endsSoon: z.boolean(),
});
export type AiSession = z.infer<typeof AiSessionSchema>;

/** `GET /v1/settings/ai-sessions` (owner): every AI account holding a session. */
export const AiSessionListSchema = z.strictObject({ sessions: z.array(AiSessionSchema) });
export type AiSessionList = z.infer<typeof AiSessionListSchema>;
