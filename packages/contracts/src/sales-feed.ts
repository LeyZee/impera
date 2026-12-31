import { z } from 'zod';

import { PlatformSchema } from './enums';
import { refusalBodySchema } from './errors';
import { CreatorIdSchema, FanIdSchema, PlatformAccountIdSchema, TeamMemberIdSchema } from './ids';
import { CurrencySchema } from './money';
import { pastedSecret } from './pasted-secret';

/**
 * The sales feed (ADR 0050 § 2): a platform's own register of sales and refunds, read by a stored cursor without any
 * captured session, through the port `PlatformSalesFeed` of the connectors module. Nothing here has a platform's shape:
 * each adapter maps its answers onto these types, and a value it does not know becomes `other`, kept and signalled.
 */

/** What a feed can do; an adapter declares its own, and a key may open only some of them (Reveal: Statistiques, Ventes). */
export const SalesFeedCapabilitySchema = z.enum(['sales', 'stats', 'team', 'webhooks']);
export type SalesFeedCapability = z.infer<typeof SalesFeedCapabilitySchema>;

/** One line of the register: a sale, or the refund of one (a chargeback included). Unique on sale and event. */
export const SaleEventSchema = z.enum(['sale', 'refund']);
export type SaleEvent = z.infer<typeof SaleEventSchema>;

/** What was sold (ADR 0050 § 6). A value the platform adds later reads as `other`, its raw value kept beside it. */
export const SaleTypeSchema = z.enum([
  'subscription',
  'renewal',
  'ppv',
  'mass_dm',
  'tip',
  'payment_link',
  'boudoir',
  'paid_message',
  'other',
]);
export type SaleType = z.infer<typeof SaleTypeSchema>;

/** The sale's status when it was read: a sale whose refund was asked still counts (ADR 0050 § 7). */
export const SaleStatusSchema = z.enum(['paid', 'refund_asked', 'refunded', 'other']);
export type SaleStatus = z.infer<typeof SaleStatusSchema>;

const cents = z.number().int();

/**
 * The amounts of a sale in integer cents of `currency`, as the platform computed them. `net` is what the agency and the
 * creator share (`agency` + `creator`, checked by the adapter): the base of a Reveal account in source « détectée »
 * (ADR 0050 § 8). A refund carries the amounts of its sale, to take off.
 */
export const SaleAmountsSchema = z
  .object({
    grossInclVat: cents.min(0),
    grossExclVat: cents.min(0),
    net: cents.min(0),
    agency: cents.min(0),
    creator: cents.min(0),
  })
  .refine((amounts) => amounts.net === amounts.agency + amounts.creator, {
    message: 'netAmount ≠ agency + model',
  })
  // What the platform keeps comes out of the price before VAT, which VAT only adds to: a field swapped on the platform's
  // side stops the reading instead of reaching pay.
  .refine((amounts) => amounts.net <= amounts.grossExclVat && amounts.grossExclVat <= amounts.grossInclVat, {
    message: 'net ≤ amountHt ≤ amountTtc broken',
  });
export type SaleAmounts = z.infer<typeof SaleAmountsSchema>;

/**
 * One line of a platform's register. Identifiers stay the platform's opaque strings; the fan is his id only, never his
 * pseudo (fan data stays out of the logs, ADR 0050 § 4), and `null` for a purchase without an account.
 */
export const PlatformSaleSchema = z.object({
  /** Where the line sits in the register: what the stored cursor moves to. */
  position: z.string().min(1),
  platformSaleId: z.string().min(1),
  event: SaleEventSchema,
  type: SaleTypeSchema,
  /** The platform's value when `type` is `other`, so that it can be signalled and mapped later. */
  rawType: z.string().min(1).nullable(),
  status: SaleStatusSchema,
  rawStatus: z.string().min(1).nullable(),
  /** The sale's date, or the refund's for a refund: what a line is dated on. */
  occurredAt: z.iso.datetime(),
  platformModelId: z.string().min(1),
  /** The platform's author of the sale (ADR 0050 § 5), `null` for a sale of nobody. */
  platformChatterId: z.string().min(1).nullable(),
  platformFanId: z.string().min(1).nullable(),
  currency: CurrencySchema,
  amounts: SaleAmountsSchema,
});
export type PlatformSale = z.infer<typeof PlatformSaleSchema>;

/** A page of the register after a position, in the register's order (not the sales' dates). */
export const PlatformSalesPageSchema = z.object({
  sales: z.array(PlatformSaleSchema),
  /** The position to read after next time; the one given when the page is empty. */
  endPosition: z.string().min(1).nullable(),
  hasMore: z.boolean(),
});
export type PlatformSalesPage = z.infer<typeof PlatformSalesPageSchema>;

/**
 * Where a model stands with the platform (ADR 0069 § 2): only a `validated` and active one is ticked in advance for
 * import. A value the adapter does not know is `other`, shown and never ticked.
 */
export const PLATFORM_MODEL_STATUSES = [
  'validated',
  'pending',
  'onboarding_changes_requested',
  'refused',
  'banned',
  'other',
] as const;
export const PlatformModelStatusSchema = z.enum(PLATFORM_MODEL_STATUSES);
export type PlatformModelStatus = z.infer<typeof PlatformModelStatusSchema>;

/** A creator account as the platform lists it, for the owner's mapping. */
export const PlatformModelSchema = z.object({
  platformModelId: z.string().min(1),
  handle: z.string().min(1),
  displayName: z.string(),
  isActive: z.boolean(),
  status: PlatformModelStatusSchema,
  /** Her public photo on the platform, `https` only, `null` when none; copied into our storage at import (a2). */
  avatarUrl: z.url({ protocol: /^https$/ }).nullable(),
});
export type PlatformModel = z.infer<typeof PlatformModelSchema>;

/** A member of the platform's team, for the owner's mapping to a team member (ADR 0050 § 5). */
export const PlatformChatterSchema = z.object({
  platformChatterId: z.string().min(1),
  firstName: z.string(),
  lastName: z.string(),
  /** The login e-mail of an agency member, `null` for a provider's team (ADR 0076): matched, never stored. */
  email: z.string().max(320).nullable(),
  /** The platform's role, as it says it; it never grants a right in Impera (ADR 0076 § 3). */
  role: z.string().max(64),
  isBot: z.boolean(),
  isExternal: z.boolean(),
  removedAt: z.iso.datetime().nullable(),
  platformModelIds: z.array(z.string().min(1)),
});
export type PlatformChatter = z.infer<typeof PlatformChatterSchema>;

const count = z.number().int().min(0);

/**
 * A creator account's day at the platform (its own time zone and its own definitions), in integer cents. Counters the
 * platform computes later read `null` until then.
 */
export const PlatformDailyStatSchema = z.object({
  date: z.iso.date(),
  platformModelId: z.string().min(1),
  newSubscribers: count,
  /** Ends of subscription not renewed, on the day they end (ADR 0081); `null` when the platform did not give it. */
  unsubscribes: count.nullable(),
  activeSubscribers: count,
  /** `null` when the platform did not give it. */
  renewals: count.nullable(),
  revenueInclVat: count,
  revenueExclVat: count,
  agency: count,
  creator: count,
  ppvPurchased: count,
  ppvSent: count.nullable(),
  messagesSent: count.nullable(),
  messagesReceived: count.nullable(),
});
export type PlatformDailyStat = z.infer<typeof PlatformDailyStatSchema>;

/** A platform team member's day on one creator account; `platformChatterId` `null` gathers the sales of nobody. */
export const PlatformChatterDailyStatSchema = z.object({
  date: z.iso.date(),
  platformChatterId: z.string().min(1).nullable(),
  platformModelId: z.string().min(1),
  salesCount: count,
  revenueInclVat: count,
  agency: count,
  creator: count,
  ppvPurchased: count,
  ppvSent: count.nullable(),
  messagesSent: count.nullable(),
});
export type PlatformChatterDailyStat = z.infer<typeof PlatformChatterDailyStatSchema>;

/**
 * What one member of the platform's team did over a whole period (ADR 0092, avenant du 24/12/2026), each fan counted
 * once: no amount, no fan. A count the platform did not finish is `null`, never 0.
 */
const PlatformChatterPeriodCountsSchema = z.object({
  platformChatterId: z.string().min(1),
  fansContacted: count.nullable(),
  fansBuyers: count.nullable(),
  ppvSent: count.nullable(),
  ppvPurchased: count.nullable(),
  messagesSent: count.nullable(),
  scriptMessagesSent: count.nullable(),
});

/** The same period, every creator together (with the reply time) then creator by creator (without it). */
export const PlatformChatterPeriodSchema = z.object({
  chatters: z.array(
    PlatformChatterPeriodCountsSchema.extend({
      /** Seconds before the first reply, the median; `null` when none was measured. */
      replySeconds: count.nullable(),
      /** The share of replies within the platform's own five minutes, in percent. */
      repliesUnder5MinPct: z.number().int().min(0).max(100).nullable(),
      repliesMeasured: count.nullable(),
    }),
  ),
  byModel: z.array(PlatformChatterPeriodCountsSchema.extend({ platformModelId: z.string().min(1) })),
});
export type PlatformChatterPeriod = z.infer<typeof PlatformChatterPeriodSchema>;

/**
 * A tracking link of a creator account as the platform lists it (ADR 0177 § 6): its name, when it was made, and its
 * totals since then. The paid subscribers are only in the total: never spread over days. Amounts in minor units.
 */
export const PlatformTrackingLinkSchema = z.object({
  platformLinkId: z.string().min(1),
  platformModelId: z.string().min(1),
  name: z.string(),
  /** Its public address; `null` when not given. */
  url: z.url().nullable(),
  createdAt: z.iso.datetime(),
  clicks: count,
  newSubscribers: count,
  paidSubscribers: count,
  revenueInclVat: count,
  /** Without VAT nor the platform's commission: the agency's share plus the creator's; `null` when not given. */
  revenueNet: count.nullable(),
});
export type PlatformTrackingLink = z.infer<typeof PlatformTrackingLinkSchema>;

/** One day of a tracking link (ADR 0177 § 6); a day without activity is not given. */
export const PlatformTrackingLinkDaySchema = z.object({
  date: z.iso.date(),
  platformLinkId: z.string().min(1),
  platformModelId: z.string().min(1),
  clicks: count,
  newSubscribers: count,
  revenueInclVat: count,
  /** As the link's own `revenueNet`. */
  revenueNet: count.nullable(),
});
export type PlatformTrackingLinkDay = z.infer<typeof PlatformTrackingLinkDaySchema>;

/** Where a tracking link is placed, chosen by the owner (ADR 0177 § 6); a closed list, `null` until chosen. */
export const TrackingLinkPlacementSchema = z.enum([
  'instagram',
  'tiktok',
  'x',
  'telegram',
  'reddit',
  'other',
]);
export type TrackingLinkPlacement = z.infer<typeof TrackingLinkPlacementSchema>;

/** What an agency key may do on the platform, in our words; one the adapter does not know reads `unknown`. */
export const PlatformKeyRightSchema = z.enum([
  'stats',
  'sales',
  'conversations',
  'vault',
  'vault_add',
  'scripts',
  'scripts_create',
  'promo_codes',
  'webhooks',
  'send_messages',
  'publish',
  'mass_dm',
  'welcome',
  'unknown',
]);
export type PlatformKeyRight = z.infer<typeof PlatformKeyRightSchema>;

/**
 * What the key may do, as the platform last said it (ADR 0213 § 23): what Impera needs of it, and the linked models it
 * does not hold. `null` in the overview when the platform could not say: Impera asks again within the hour.
 */
export const SalesFeedKeyRightsSchema = z.object({
  readAt: z.iso.datetime(),
  needed: z.array(z.object({ right: PlatformKeyRightSchema, open: z.boolean() })),
  missingModels: z.array(z.object({ displayName: z.string().min(1), handle: z.string().min(1) })),
});
export type SalesFeedKeyRights = z.infer<typeof SalesFeedKeyRightsSchema>;

/**
 * Why nothing leaves with the sending key though it is kept: it cannot write to fans, it may do more than write to
 * them, the reading key may write to them too, or one of the two could not be read again.
 */
export const SendingKeyBlockSchema = z.enum(['cannot_send', 'too_wide', 'reading_key_sends', 'unread']);
export type SendingKeyBlock = z.infer<typeof SendingKeyBlockSchema>;

/** The second key, the only one that writes to fans (ADR 0213 § 8). Never the key, even masked. */
export const SendingKeyViewSchema = z.discriminatedUnion('state', [
  z.object({ state: z.literal('none') }),
  z.object({ state: z.literal('ready') }),
  z.object({ state: z.literal('blocked'), why: SendingKeyBlockSchema }),
]);
export type SendingKeyView = z.infer<typeof SendingKeyViewSchema>;

/** Why the feed stopped or a key was refused; each kind has one French sentence (connectors, `sales-feed-messages.ts`). */
export const SalesFeedErrorKindSchema = z.enum([
  'malformed',
  'unauthorized',
  'missing_access',
  'rate_limited',
  'unreachable',
  'unexpected_answer',
]);
export type SalesFeedErrorKind = z.infer<typeof SalesFeedErrorKindSchema>;

export const SalesFeedStateSchema = z.enum(['not_connected', 'connected', 'needs_reconnect']);
export type SalesFeedState = z.infer<typeof SalesFeedStateSchema>;

/** A platform's model with the creator account it counts for, `null` while the owner has not linked it. */
export const SalesFeedModelLinkSchema = z.object({
  platformModelId: z.string().min(1),
  handle: z.string().min(1),
  displayName: z.string(),
  platformAccountId: z.uuid().nullable(),
  /**
   * Who posed the link, null when there is none: `auto` when the handle matched one account at connection, a link
   * that decides whose sales these are and that the owner checks; `member` when the owner chose it.
   */
  linkedBy: z
    .discriminatedUnion('kind', [
      z.object({ kind: z.literal('auto') }),
      z.object({ kind: z.literal('member'), userId: z.string().min(1) }),
    ])
    .nullable(),
  /**
   * Sales of this model waiting in quarantine, counted nowhere until it is linked (ADR 0050 § 3); linking the model
   * moves every one of them into the register, in the same transaction.
   */
  quarantined: z.number().int().min(0),
});
export type SalesFeedModelLink = z.infer<typeof SalesFeedModelLinkSchema>;

/** The Réglages line of a platform's feed. Never the key, even masked (ADR 0050 § 4). */
export const SalesFeedStatusSchema = z.object({
  platform: PlatformSchema,
  state: SalesFeedStateSchema,
  capabilities: z.array(SalesFeedCapabilitySchema),
  verifiedAt: z.iso.datetime().nullable(),
  /** The last read of the register that went through. */
  lastReadAt: z.iso.datetime().nullable(),
  lastErrorKind: SalesFeedErrorKindSchema.nullable(),
  message: z.string().min(1),
  /** Lines waiting for a model the owner has not linked yet. */
  quarantined: z.number().int().min(0),
  /**
   * The oldest line of the register, linked or waiting for its model: where the reading reaches back to, `null` before
   * the first one. A reliability check holds only on days from it on (`register_starts_after`): Paie says from when
   * one is possible (`reliabilityCheckFrom`, audit of 06/12, point 9).
   */
  firstLineAt: z.iso.datetime().nullable().default(null),
  /**
   * The platform's webhook for Impera, `null` when none is registered: a sale then shows within a minute (the
   * cursor), within seconds with it. `lastDeliveryAt` is the last delivery that passed its signature check;
   * `lastRejectedAt` the last one refused since the webhook was registered (an old secret, a forged one): the one case
   * where the owner has something to do, register it again. No delivery for hours only means no sale.
   */
  webhook: z
    .object({
      createdAt: z.iso.datetime(),
      lastDeliveryAt: z.iso.datetime().nullable(),
      lastRejectedAt: z.iso.datetime().nullable(),
    })
    .nullable(),
});
export type SalesFeedStatus = z.infer<typeof SalesFeedStatusSchema>;

const payoutTotal = z.object({ count: z.number().int().min(0), amountMinor: cents.min(0) });

/**
 * The agency's next transfer from a platform, estimated by its public rule on the sales Impera read (ADR 0204): the
 * agency's part alone, before VAT, in euro cents. The key gives no transfer, so this is never a statement. `payout` is
 * `null` when there is nothing to estimate from: no key ever connected, no reading yet, or a platform whose rule is
 * not known.
 */
export const NextPayoutSchema = z.object({
  payout: z
    .object({
      /** The day the transfer leaves on. */
      on: z.iso.date(),
      /** The last transfer that left before it, by the same estimate; `null` when the register does not tell. */
      previousOn: z.iso.date().nullable(),
      minimumMinor: cents.min(0),
      holdDays: z.number().int().min(0),
      /** What is due; below zero when the refunds of paid sales take more than the new sales bring. */
      amountMinor: cents,
      /** Under the platform's minimum: nothing leaves on `on`, the amount waits for `following`. */
      deferred: z.boolean(),
      /** The VAT the platform adds, estimated (ADR 0106 § 6), never part of `amountMinor`. */
      vatMinor: cents.min(0),
      /** The sales validated for it, refunded ones included: the lines below take those off. */
      sales: payoutTotal.extend({ from: z.iso.date().nullable(), to: z.iso.date().nullable() }),
      /** The last day of sale it pays, and whether that day is over. */
      salesUntil: z.iso.date(),
      complete: z.boolean(),
      refundedBefore: payoutTotal,
      /** Held while the platform decides; `null` when it could not be read now. */
      refundAsked: payoutTotal.nullable(),
      /** Sales already paid, refunded since; `saleDay` when there is one and its day is known. */
      refundedAfter: payoutTotal.extend({ saleDay: z.iso.date().nullable() }),
      following: z.object({ on: z.iso.date(), from: z.iso.date(), amountMinor: cents.min(0) }),
    })
    .nullable(),
  /** Whether the sales behind it are up to date: `refused`, the key is to connect again; `late`, no answer for a day. */
  reading: z.enum(['current', 'late', 'refused']),
  lastReadAt: z.iso.datetime().nullable(),
});
export type NextPayout = z.infer<typeof NextPayoutSchema>;

export const SaveSalesFeedKeyBodySchema = z.object({ key: pastedSecret(512) });
export type SaveSalesFeedKeyBody = z.infer<typeof SaveSalesFeedKeyBodySchema>;

export const SalesFeedRefusalSchema = z.object({
  kind: SalesFeedErrorKindSchema,
  message: z.string().min(1),
});
export type SalesFeedRefusal = z.infer<typeof SalesFeedRefusalSchema>;

/** The platform refused the key or the webhook (422), in the common body (MOT-13). */
export const SALES_FEED_PLATFORM_UNPROCESSABLE = 'sales_feed_platform_unprocessable';
/** The platform refused or failed the reliability check (502). */
export const SALES_FEED_PLATFORM_BAD_GATEWAY = 'sales_feed_platform_bad_gateway';
export const SalesFeedRefusalBodySchema = refusalBodySchema(SalesFeedErrorKindSchema);

/** Why a sending key was not kept: the platform's answer, or a key that is not a sending key (ADR 0213 § 8). */
export const SendingKeyRefusalKindSchema = z.enum([
  ...SalesFeedErrorKindSchema.options,
  'cannot_send',
  'too_wide',
  'same_key',
]);
export type SendingKeyRefusalKind = z.infer<typeof SendingKeyRefusalKindSchema>;
export const SendingKeyRefusalBodySchema = refusalBodySchema(SendingKeyRefusalKindSchema);

export const LinkSalesFeedModelBodySchema = z.object({ platformAccountId: z.uuid().nullable() });
export type LinkSalesFeedModelBody = z.infer<typeof LinkSalesFeedModelBodySchema>;

/**
 * The owner's mapping of a platform's team member (ADR 0050 § 5): a team member, the agent (the platform's bot), or
 * nobody yet. Read by pay later (CRM-03); a sale is never attributed here.
 */
export const LinkSalesFeedChatterBodySchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('member'), memberId: z.uuid() }),
  z.object({ kind: z.literal('agent') }),
  z.object({ kind: z.literal('none') }),
]);
export type LinkSalesFeedChatterBody = z.infer<typeof LinkSalesFeedChatterBodySchema>;

/** What a feed signals to the owner, with no fan data: the register is read for the agency, not one creator. */
export const SalesFeedSignalSchema = z.discriminatedUnion('kind', [
  /** A 401 or 403: reading stopped, the key must be connected again (ADR 0050 § 3). */
  z.object({ kind: z.literal('needs_reconnect'), errorKind: SalesFeedErrorKindSchema }),
  /** A value the adapter does not know: a type or status read as `other`, an event skipped (the cursor moves on). */
  z.object({
    kind: z.literal('unknown_value'),
    field: z.enum(['event', 'type', 'status']),
    value: z.string().min(1).max(100),
  }),
  /** A line for a model no creator account is linked to, kept aside and counted nowhere. */
  z.object({ kind: z.literal('model_unlinked'), platformModelId: z.string().min(1).max(200) }),
  /** A line read again with other amounts or another author than the one recorded: the first one stays. */
  z.object({
    kind: z.literal('line_changed'),
    platformSaleId: z.string().min(1).max(200),
    event: SaleEventSchema,
  }),
  /** An answer whose shape Impera does not read: the cursor did not move. */
  z.object({ kind: z.literal('unexpected_answer') }),
  /**
   * A linked model no longer in the platform's list (ADR 0069 § 5, CRM-07 a2): nothing is deleted, her card stays.
   * Once until she is listed again.
   */
  z.object({ kind: z.literal('model_gone'), platformModelId: z.string().min(1).max(200) }),
  /** A linked model the platform now lists as `banned` (ADR 0069 § 5): nothing is deleted. Once until she is not. */
  z.object({ kind: z.literal('model_banned'), platformModelId: z.string().min(1).max(200) }),
]);
export type SalesFeedSignal = z.infer<typeof SalesFeedSignalSchema>;

/** A platform's team member with the owner's link, for the mapping list. */
export const SalesFeedChatterLinkSchema = PlatformChatterSchema.extend({
  link: z
    .discriminatedUnion('kind', [
      z.object({ kind: z.literal('member'), memberId: z.uuid() }),
      z.object({ kind: z.literal('agent') }),
    ])
    .nullable(),
});
export type SalesFeedChatterLink = z.infer<typeof SalesFeedChatterLinkSchema>;

/**
 * The Réglages page of a platform's feed: its line, its models and its team as the platform lists them now, with the
 * owner's links. `listError` says why the live lists are missing (no key, a refusal, an outage); the links stay.
 */
/**
 * An account of the platform in Impera that a model can be linked to: exactly the ones `PUT …/models/:id` accepts.
 * `linkedTo` is the model already linked to it, which refuses another (`sales_feed_model_conflict`).
 */
export const SalesFeedAccountChoiceSchema = z.object({
  platformAccountId: z.uuid(),
  handle: z.string().min(1),
  creatorDisplayName: z.string(),
  linkedTo: z.string().min(1).nullable(),
});
export type SalesFeedAccountChoice = z.infer<typeof SalesFeedAccountChoiceSchema>;

/**
 * What the import proposes for a model without a link (ADR 0069 § 1): link it to an existing creator, when one of her
 * accounts has its handle or her name matches (`creatorNameKey`), or create her. Only a proposal: the owner changes it.
 */
export const SalesFeedImportProposalSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('link'),
    creatorId: CreatorIdSchema,
    creatorDisplayName: z.string(),
    /** Why: one of her accounts has the model's handle, or her name matches. */
    match: z.enum(['handle', 'name']),
  }),
  z.object({ kind: z.literal('create') }),
]);
export type SalesFeedImportProposal = z.infer<typeof SalesFeedImportProposalSchema>;

/** A live model without a link and not dismissed: one line of « N créatrices trouvées sur Reveal ». */
export const SalesFeedImportCandidateSchema = z.object({
  model: PlatformModelSchema,
  proposal: SalesFeedImportProposalSchema,
  /** Ticked in advance: `validated` and active only (ADR 0069 § 2). */
  preselected: z.boolean(),
});
export type SalesFeedImportCandidate = z.infer<typeof SalesFeedImportCandidateSchema>;

/** A live model the owner dismissed from the import: it does not come back, and can be taken back. */
export const SalesFeedDismissedModelSchema = z.object({
  model: PlatformModelSchema,
  dismissedAt: z.iso.datetime(),
});
export type SalesFeedDismissedModel = z.infer<typeof SalesFeedDismissedModelSchema>;

export const SalesFeedOverviewSchema = z.object({
  status: SalesFeedStatusSchema,
  models: z.array(SalesFeedModelLinkSchema),
  accounts: z.array(SalesFeedAccountChoiceSchema),
  chatters: z.array(SalesFeedChatterLinkSchema),
  listError: SalesFeedErrorKindSchema.nullable(),
  /** Models of the live list to import, empty when the list could not be read (`listError`). */
  candidates: z.array(SalesFeedImportCandidateSchema).default([]),
  dismissed: z.array(SalesFeedDismissedModelSchema).default([]),
  keyRights: SalesFeedKeyRightsSchema.nullable().default(null),
  /** `null` while sending with the key is off on this server: the line is not shown. */
  sendingKey: SendingKeyViewSchema.nullable().default(null),
});
export type SalesFeedOverview = z.infer<typeof SalesFeedOverviewSchema>;

/** The most lines one import takes; a larger agency imports in several clicks. */
export const SALES_FEED_IMPORT_MAX_LINES = 100;

/** What the owner chose for one model: create her, or link it to an existing creator. */
export const SalesFeedImportActionSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('create') }),
  z.object({ kind: z.literal('link'), creatorId: CreatorIdSchema }),
]);
export type SalesFeedImportAction = z.infer<typeof SalesFeedImportActionSchema>;

/**
 * « Importer la sélection ». Only identifiers and choices: the model's handle, name and status are read again from the
 * platform at import, never taken from the client.
 */
export const ImportSalesFeedModelsBodySchema = z.object({
  lines: z
    .array(z.object({ platformModelId: z.string().min(1).max(200), action: SalesFeedImportActionSchema }))
    .min(1)
    .max(SALES_FEED_IMPORT_MAX_LINES)
    .refine((lines) => new Set(lines.map((line) => line.platformModelId)).size === lines.length, {
      message: 'Un modèle ne figure qu’une fois.',
    }),
});
export type ImportSalesFeedModelsBody = z.infer<typeof ImportSalesFeedModelsBodySchema>;

/**
 * Why one line was refused, the others going on (ADR 0069 § 3): `not_listed`, the platform no longer lists the model;
 * `name_taken`, another creator already has that name; `name_invalid`, neither the display name nor the handle is a
 * name (no letter); `handle_taken`, an account of another creator has that handle;
 * `creator_not_found`, the creator to link to does not exist; `link_conflict`, the account is already linked to another
 * model of the platform.
 */
export const SalesFeedImportRefusalSchema = z.enum([
  'not_listed',
  'name_taken',
  'name_invalid',
  'handle_taken',
  'creator_not_found',
  'link_conflict',
]);
export type SalesFeedImportRefusal = z.infer<typeof SalesFeedImportRefusalSchema>;

/** One line's outcome. `already_linked`: a replay, or a link posed meanwhile; nothing was written. */
export const SalesFeedImportLineResultSchema = z.discriminatedUnion('outcome', [
  z.object({
    platformModelId: z.string().min(1),
    outcome: z.enum(['created', 'linked', 'already_linked']),
    /** The creator the model counts for now: created, chosen, or the one it was already linked to. */
    creatorId: CreatorIdSchema,
  }),
  z.object({
    platformModelId: z.string().min(1),
    outcome: z.literal('refused'),
    reason: SalesFeedImportRefusalSchema,
  }),
]);
export type SalesFeedImportLineResult = z.infer<typeof SalesFeedImportLineResultSchema>;

export const SalesFeedImportResultSchema = z.object({
  lines: z.array(SalesFeedImportLineResultSchema),
  overview: SalesFeedOverviewSchema,
});
export type SalesFeedImportResult = z.infer<typeof SalesFeedImportResultSchema>;

/** Réglages › Connexions: one line per platform that has a sales feed. */
export const SalesFeedListSchema = z.object({ feeds: z.array(SalesFeedStatusSchema) });
export type SalesFeedList = z.infer<typeof SalesFeedListSchema>;

/** Reveal's statistics stop at 31 days a call: a check covers a fortnight, a month at most. */
export const SALES_FEED_CHECK_MAX_DAYS = 31;

/**
 * `POST /v1/settings/sales-feeds/:platform/check` (CRM-02, ADR 0050 § 8): the days to compare, in the platform's own
 * day, and the dashboard's export as the owner downloaded it (CSV text), or `null` to compare the register with the
 * statistics only. The export is read for this answer and kept nowhere; the report is kept (`SalesFeedLastCheck`).
 */
export const SalesFeedCheckBodySchema = z
  .object({
    from: z.iso.date(),
    to: z.iso.date(),
    export: z.string().max(2_000_000).nullable(),
  })
  .refine((body) => body.from <= body.to, { message: 'from after to', path: ['to'] })
  .refine((body) => (Date.parse(body.to) - Date.parse(body.from)) / 86_400_000 < SALES_FEED_CHECK_MAX_DAYS, {
    message: `${String(SALES_FEED_CHECK_MAX_DAYS)} days at most`,
    path: ['to'],
  });
export type SalesFeedCheckBody = z.infer<typeof SalesFeedCheckBodySchema>;

const signedCents = z.number().int();

/**
 * Amounts of one source, in integer cents of the platform's currency. A figure the source does not give (a column the
 * export lacks) is `null` and is not compared; the register and the statistics give all four.
 */
export const SalesFeedCheckTotalsSchema = z.object({
  grossInclVat: signedCents.nullable(),
  agency: signedCents.nullable(),
  creator: signedCents.nullable(),
  net: signedCents.nullable(),
});
export type SalesFeedCheckTotals = z.infer<typeof SalesFeedCheckTotalsSchema>;

/**
 * `match`: the statistics, and the export when one was given, say the register's figures and nothing was left
 * uncompared (ADR 0050 § 8: the export is optional); `incomplete`: what was compared matches, but the statistics, a model
 * of the export or days before the register were not; `mismatch`: a net differs.
 */
export const SalesFeedCheckVerdictSchema = z.enum(['match', 'mismatch', 'incomplete']);
export type SalesFeedCheckVerdict = z.infer<typeof SalesFeedCheckVerdictSchema>;

/**
 * One model's day, as the register (`netAmount` and its parts, a refund taken from its sale's day as the platform
 * does), the statistics and the export say it. `differs` names the sources that do not say the register's figures.
 */
export const SalesFeedCheckDaySchema = z.object({
  date: z.iso.date(),
  platformModelId: z.string().min(1),
  handle: z.string().nullable(),
  /** Linked to a creator account; the lines of an unlinked model wait in quarantine and are counted here too. */
  linked: z.boolean(),
  register: SalesFeedCheckTotalsSchema,
  stats: SalesFeedCheckTotalsSchema.nullable(),
  export: SalesFeedCheckTotalsSchema.nullable(),
  differs: z.array(z.enum(['stats', 'export'])),
});
export type SalesFeedCheckDay = z.infer<typeof SalesFeedCheckDaySchema>;

/**
 * A platform team member over the days checked (all models): what the register and the per-member statistics give,
 * with the owner's link. `differs` compares the net only: the count is shown, as Reveal does not say whether its
 * `salesCount` takes a refund off. `platformChatterId` `null` gathers the sales of nobody. `isBot` is the platform's flag:
 * the agent's sales must come under the bot's own id (ADR 0050 § 5).
 */
export const SalesFeedCheckChatterSchema = z.object({
  platformChatterId: z.string().min(1).nullable(),
  isBot: z.boolean().nullable(),
  link: z.enum(['member', 'agent']).nullable(),
  register: z.object({ net: signedCents, sales: z.number().int() }),
  stats: z.object({ net: signedCents, sales: z.number().int() }).nullable(),
  differs: z.boolean(),
});
export type SalesFeedCheckChatter = z.infer<typeof SalesFeedCheckChatterSchema>;

/** What the owner should know beside the figures; never a fan's data. */
export const SalesFeedCheckNoteSchema = z.discriminatedUnion('kind', [
  /**
   * Refunds in the days whose sale is not among the lines read: a sale before the days checked, or older than the
   * register. The statistics took them off that sale's day, outside the days compared.
   */
  z.object({ kind: z.literal('refund_without_sale'), count: z.number().int().min(1) }),
  /**
   * A bot of the platform not linked to the agent: its sales would count for nobody, or for a member. `linkedTo` says
   * which (Charles, 04/12/2026, recette L08-M03): a bot linked to a member holds the switch, since its sales would pay
   * him a commission; one linked to nobody is a notice only. Absent on reports kept before: read as a member's.
   */
  z.object({
    kind: z.literal('bot_not_linked_to_agent'),
    platformChatterId: z.string().min(1),
    linkedTo: z.enum(['member', 'none']).optional(),
  }),
  /** A model of the export that is neither a model id nor a handle of the platform's: its rows are left out. */
  z.object({ kind: z.literal('export_unknown_model'), model: z.string().min(1).max(100) }),
  /** Rows of the export outside the days checked, left out. */
  z.object({ kind: z.literal('export_rows_outside'), count: z.number().int().min(1) }),
  /** The statistics could not be read: the register is compared with the export only. */
  z.object({ kind: z.literal('stats_unavailable'), errorKind: SalesFeedErrorKindSchema }),
  /**
   * The register's oldest line is after the first day checked: the reading has not reached back that far (a key just
   * connected), or nothing was sold before. The days before `firstLineAt` cannot agree; they are not a divergence.
   */
  z.object({ kind: z.literal('register_starts_after'), firstLineAt: z.iso.datetime().nullable() }),
]);
export type SalesFeedCheckNote = z.infer<typeof SalesFeedCheckNoteSchema>;

/**
 * The reliability check of ADR 0050 § 8 (CRM-02): the register's `netAmount` against the statistics and, when given, the
 * dashboard's export, to the cent, per model and day, then per team member. It changes no amount and switches no
 * account; its report is kept, and the switch of an account (CRM-03) reads the latest one.
 */
export const SalesFeedCheckReportSchema = z.object({
  platform: PlatformSchema,
  from: z.iso.date(),
  to: z.iso.date(),
  timeZone: z.string().min(1),
  generatedAt: z.iso.datetime(),
  /**
   * When the register was last read from the platform. The export, downloaded by hand, should be taken just before
   * the check: a sale or a refund after it is in the register and the statistics, not in the file.
   */
  registerReadAt: z.iso.datetime().nullable(),
  verdict: SalesFeedCheckVerdictSchema,
  total: z.object({
    register: SalesFeedCheckTotalsSchema,
    stats: SalesFeedCheckTotalsSchema.nullable(),
    export: SalesFeedCheckTotalsSchema.nullable(),
  }),
  days: z.array(SalesFeedCheckDaySchema),
  chatters: z.array(SalesFeedCheckChatterSchema),
  notes: z.array(SalesFeedCheckNoteSchema),
});
export type SalesFeedCheckReport = z.infer<typeof SalesFeedCheckReportSchema>;
// Reports are kept (`sales_feed_checks`) and read back with this schema: add fields, optional, never remove one.

/**
 * `GET /v1/settings/sales-feeds/:platform/check`: the latest report kept, `null` before any check. `clean` is a match
 * over one whole fortnight, made once it was over, with no bot outside the agent nor model of the export unknown, the one a switch to the platform's net can rest on
 * (CRM-03); `checkedBy` the user who ran it.
 */
export const SalesFeedLastCheckSchema = z.object({
  last: z
    .object({
      report: SalesFeedCheckReportSchema,
      clean: z.boolean(),
      checkedBy: z.string().nullable(),
    })
    .nullable(),
});
export type SalesFeedLastCheck = z.infer<typeof SalesFeedLastCheckSchema>;

/**
 * Who sold a line of the register, by the owner's link of its platform chatter (ADR 0050 § 5, CRM-04): a member, the
 * agent (the platform's bot, no commission), a chatter nobody linked yet, or no chatter at all. A refund is its sale's
 * seller's. Never the fan. The creator never sees it (ADR 0053): her screens read their own view, which has no seller.
 */
export const SaleSellerSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('member'), memberId: TeamMemberIdSchema }),
  z.object({ kind: z.literal('agent') }),
  z.object({ kind: z.literal('unlinked') }),
  z.object({ kind: z.literal('none') }),
]);
export type SaleSeller = z.infer<typeof SaleSellerSchema>;

/**
 * One row of the sales totals (CRM-04): an account's sales of one kind, by one seller, on one day, in one currency. The
 * day is the sale's in the platform's zone, and a refund is taken off its sale's day, as the platform's daily
 * statistics do (the rule of CRM-02). Sums only: no VAT nor commission is computed again (ADR 0050 § 8), and each
 * currency stays apart. The amounts are integer cents, a refund taken off, so they can be negative.
 */
export const SalesTotalsRowSchema = z.object({
  day: z.iso.date(),
  platform: PlatformSchema,
  platformAccountId: PlatformAccountIdSchema,
  currency: CurrencySchema,
  saleType: SaleTypeSchema,
  seller: SaleSellerSchema,
  sales: z.number().int().min(0),
  refunds: z.number().int().min(0),
  /** The « Chiffre d'affaires »: the price the fans paid, VAT included, refunds taken off (Reveal's `revenueTtc`). */
  grossInclVatMinor: signedCents,
  grossExclVatMinor: signedCents,
  /** What the agency and the creator share (`netAmount`). */
  netMinor: signedCents,
  agencyMinor: signedCents,
  /** The creator's part (`modelRevenue`, ADR 0050 § 8). */
  creatorMinor: signedCents,
});
export type SalesTotalsRow = z.infer<typeof SalesTotalsRowSchema>;

/**
 * A creator's sales totals from `from` to `to`, both days included. A refund of those days whose sale is older than the
 * register is counted in no row: `refundsWithoutSale` says how many, as CRM-02's note does.
 */
export const SalesTotalsSchema = z.object({
  from: z.iso.date(),
  to: z.iso.date(),
  rows: z.array(SalesTotalsRowSchema),
  refundsWithoutSale: z.number().int().min(0),
});
export type SalesTotals = z.infer<typeof SalesTotalsSchema>;

/**
 * Where a refund's sale is, read on the platform's day (CRM-04): of the refund's own day (already taken off that day's
 * totals, so a digest adding the day's totals and its refunds counts it once), of an earlier day, or not in the
 * register (older than it, or not read yet).
 */
export const RefundedSaleSchema = z.enum(['same_day', 'earlier_day', 'not_in_register']);
export type RefundedSale = z.infer<typeof RefundedSaleSchema>;

/**
 * A day's refunds by their own day (CRM-04, the evening digest), whatever the day of their sale: the totals take a
 * refund off its sale's day, so a refund of an older sale is in no day's totals of today. One row per account,
 * currency, kind of sale, seller (the sale's, as in the totals) and where the sale is. The amounts are what was refunded, in integer
 * cents of `currency`, never negative. Never the fan.
 */
export const SalesRefundsRowSchema = z.object({
  platform: PlatformSchema,
  platformAccountId: PlatformAccountIdSchema,
  currency: CurrencySchema,
  saleType: SaleTypeSchema,
  seller: SaleSellerSchema,
  sale: RefundedSaleSchema,
  refunds: z.number().int().min(1),
  grossInclVatMinor: cents.min(0),
  grossExclVatMinor: cents.min(0),
  netMinor: cents.min(0),
  agencyMinor: cents.min(0),
  creatorMinor: cents.min(0),
});
export type SalesRefundsRow = z.infer<typeof SalesRefundsRowSchema>;

/** A creator's refunds of `day`, each on its own day in its platform's zone. */
export const SalesRefundsSchema = z.object({ day: z.iso.date(), rows: z.array(SalesRefundsRowSchema) });
export type SalesRefunds = z.infer<typeof SalesRefundsSchema>;

/**
 * How far the register of a platform where one of her accounts is linked has been read (ADR 0054: a day not read is
 * never a day without a sale). `readAt`: the last read that went through, `null` before any; `pausedUntil`: a 429
 * holds the reading until then. Nothing secret, no state of the key.
 */
export const SalesFeedReadingSchema = z.object({
  platform: PlatformSchema,
  readAt: z.iso.datetime().nullable(),
  pausedUntil: z.iso.datetime().nullable(),
});
export type SalesFeedReading = z.infer<typeof SalesFeedReadingSchema>;

/** The refusals of `/v1/settings/sales-feeds`, each with its French sentence in `message`. */
export const SALES_FEED_ERROR_CODES = [
  'sales_feed_not_found',
  'sales_feed_vault_unavailable',
  'sales_feed_account_unprocessable',
  'sales_feed_model_conflict',
  'sales_feed_member_unprocessable',
  'sales_feed_not_connected_conflict',
  'sales_feed_webhook_url_unprocessable',
  'sales_feed_delivery_unauthenticated',
  'sales_feed_webhook_not_found',
  'sales_feed_export_unprocessable',
  'sales_feed_check_days_unprocessable',
  'sales_feed_list_unavailable',
  /** The team imported from the platform (ADR 0076) is the owner's and an active manager's. */
  'sales_feed_team_forbidden',
  /** A linked account is not set aside: its link is changed instead (ADR 0076 § 1). */
  'sales_feed_chatter_linked_conflict',
  /** An invitation from the review names an account the platform no longer lists (ADR 0076 § 3). */
  'sales_feed_chatter_unprocessable',
  /** A provider's account is linked, never invited (ADR 0076 § 2). */
  'sales_feed_external_invite_forbidden',
] as const;
export const SalesFeedErrorCodeSchema = z.enum(SALES_FEED_ERROR_CODES);
export type SalesFeedErrorCode = z.infer<typeof SalesFeedErrorCodeSchema>;

/**
 * A creator's own sales as her account reads them (CRM-04 lot d, ADR 0042 § 2, ADR 0054), from the view
 * `creator_sales`: the same rule as `SalesTotals` (a sale on its day in the platform's zone, a refund taken off its
 * sale's day, no VAT nor commission computed again, each currency apart), without the seller. Strict: a field of who
 * sold (member, agent, unlinked chatter) or of the platform's fan fails the contract.
 */
export const CreatorSalesRowSchema = z.strictObject({
  day: z.iso.date(),
  platform: PlatformSchema,
  platformAccountId: PlatformAccountIdSchema,
  currency: CurrencySchema,
  saleType: SaleTypeSchema,
  sales: z.number().int().min(0),
  refunds: z.number().int().min(0),
  grossInclVatMinor: signedCents,
  grossExclVatMinor: signedCents,
  netMinor: signedCents,
  agencyMinor: signedCents,
  /** Her part (`modelRevenue`, ADR 0050 § 8, ADR 0054). */
  creatorMinor: signedCents,
});
export type CreatorSalesRow = z.infer<typeof CreatorSalesRowSchema>;

/**
 * One line of her register in the range, a sale or a refund, on its sale's day: its own amounts as recorded (never
 * signed: `event` says a refund), and the fan's id in Impera only when his card is hers, else `null`. Never the
 * seller, never the platform's fan id.
 */
export const CreatorSaleLineSchema = z.strictObject({
  platform: PlatformSchema,
  platformAccountId: PlatformAccountIdSchema,
  event: SaleEventSchema,
  saleType: SaleTypeSchema,
  occurredAt: z.iso.datetime(),
  saleDay: z.iso.date(),
  currency: CurrencySchema,
  grossInclVatMinor: cents.min(0),
  grossExclVatMinor: cents.min(0),
  netMinor: cents.min(0),
  agencyMinor: cents.min(0),
  creatorMinor: cents.min(0),
  fanId: FanIdSchema.nullable(),
});
export type CreatorSaleLine = z.infer<typeof CreatorSaleLineSchema>;

/** Her sales from `from` to `to`, both days included; a refund whose sale is older than the register is only counted. */
export const CreatorSalesSchema = z.strictObject({
  from: z.iso.date(),
  to: z.iso.date(),
  rows: z.array(CreatorSalesRowSchema),
  lines: z.array(CreatorSaleLineSchema),
  refundsWithoutSale: z.number().int().min(0),
});
export type CreatorSales = z.infer<typeof CreatorSalesSchema>;

/** The periods of her Ventes (CR-04): a day, a fortnight (1–15, 16–end, as the pay's) and a month. */
export const EARNINGS_PERIODS = ['day', 'fortnight', 'month'] as const;
export const EarningsPeriodSchema = z.enum(EARNINGS_PERIODS);
export type EarningsPeriod = z.infer<typeof EarningsPeriodSchema>;

/**
 * `GET /v1/creator-space/earnings?period=&day=` (creator only, CR-04): the period that holds `day` (today by default,
 * in the platform's zone, never ahead). A day further back than `EARNINGS_MAX_DAYS_BACK` is refused.
 */
export const CreatorEarningsQuerySchema = z.strictObject({
  period: EarningsPeriodSchema.default('day'),
  day: z.iso.date().optional(),
});
export type CreatorEarningsQuery = z.infer<typeof CreatorEarningsQuerySchema>;

/** How far back her Ventes go, in days: the register's own reach, a year and a little. */
export const EARNINGS_MAX_DAYS_BACK = 400;

/** The lines of a period sent at most, the newest first; the totals always count them all. */
export const EARNINGS_MAX_LINES = 300;

/**
 * A share in basis points (10 000 = 100 %), computed by the server on sums (ADR 0157 § 6): `null` when the base is
 * zero or less, never a value guessed.
 */
const BasisPointsSchema = z.number().int().nullable();

/**
 * The whole path of her sales over a period, per currency (ADR 0157 § 1), each amount as Reveal records it, refunds
 * taken off their sale's day: what her fans paid VAT included, without VAT, the net after Reveal, the agency's part and
 * hers (`modelRevenue`, ADR 0054). Her part over the net and over what her fans paid are observed shares, never the
 * agreed percentage. Never who sold, nor anything of the team.
 */
export const CreatorEarningsTotalSchema = z.strictObject({
  currency: CurrencySchema,
  sales: z.number().int().min(0),
  refunds: z.number().int().min(0),
  grossInclVatMinor: z.number().int(),
  grossExclVatMinor: z.number().int(),
  netMinor: z.number().int(),
  agencyMinor: z.number().int(),
  creatorMinor: z.number().int(),
  /** Her part over the net. */
  shareOfNetBp: BasisPointsSchema,
  /** The agency's part over the net. */
  agencyShareOfNetBp: BasisPointsSchema,
  /** Her part over what her fans paid, VAT included. */
  shareOfPaidBp: BasisPointsSchema,
});
export type CreatorEarningsTotal = z.infer<typeof CreatorEarningsTotalSchema>;

/**
 * One sale or refund of the period: when, what, its own path (never signed: `event` says a refund), her part over its
 * net, the day of the sale a refund belongs to, and the fan's name when his card is hers. Reveal splits a sale by the
 * model's split, not by who sold: its share names no seller (ADR 0157 § 6).
 */
export const CreatorEarningsLineSchema = z.strictObject({
  occurredAt: z.iso.datetime(),
  saleDay: z.iso.date(),
  event: SaleEventSchema,
  saleType: SaleTypeSchema,
  currency: CurrencySchema,
  grossInclVatMinor: z.number().int().min(0),
  grossExclVatMinor: z.number().int().min(0),
  netMinor: z.number().int().min(0),
  agencyMinor: z.number().int().min(0),
  creatorMinor: z.number().int().min(0),
  shareOfNetBp: BasisPointsSchema,
  fanName: z.string().min(1).nullable(),
});
export type CreatorEarningsLine = z.infer<typeof CreatorEarningsLineSchema>;

/** What a day of the period left her in one currency, refunds taken off their sale's day; a day without a sale is absent. */
export const CreatorEarningsDaySchema = z.strictObject({
  day: z.iso.date(),
  currency: CurrencySchema,
  creatorMinor: z.number().int(),
});
export type CreatorEarningsDay = z.infer<typeof CreatorEarningsDaySchema>;

/**
 * Her Ventes over one period (CR-04): `from` and `to` both included, `estimated` while the period is not over (a
 * sale may still come, a refund still be taken), `latest` when it is the current one. Strict: no seller, no source
 * (agent or human), no shift, no member can pass (ADR 0157 § 5).
 */
export const CreatorEarningsSchema = z.strictObject({
  period: EarningsPeriodSchema,
  from: z.iso.date(),
  to: z.iso.date(),
  estimated: z.boolean(),
  latest: z.boolean(),
  /** The day of her register's oldest line, null without one: a period begun before it was read only in part (ADR 0146 § 4). */
  since: z.iso.date().nullable(),
  totals: z.array(CreatorEarningsTotalSchema),
  /** Her part day by day, all of it: `lines` stops at `EARNINGS_MAX_LINES`, a curve must not. */
  days: z.array(CreatorEarningsDaySchema),
  lines: z.array(CreatorEarningsLineSchema),
  linesOmitted: z.number().int().min(0),
  refundsWithoutSale: z.number().int().min(0),
});
export type CreatorEarnings = z.infer<typeof CreatorEarningsSchema>;

/**
 * `GET /v1/settings/sales-feeds/new-models` (owner, ADR 0069 § 5, CRM-07 a2): how many models the platforms listed
 * last that have no link and were not set aside, read in the base without calling the platform, for the badge
 * « N nouvelles créatrices sur Reveal ». By platform, those with none left out.
 */
export const SalesFeedNewModelsSchema = z.strictObject({
  total: z.number().int().min(0),
  byPlatform: z.array(z.strictObject({ platform: PlatformSchema, count: z.number().int().min(1) })),
});
export type SalesFeedNewModels = z.infer<typeof SalesFeedNewModelsSchema>;
