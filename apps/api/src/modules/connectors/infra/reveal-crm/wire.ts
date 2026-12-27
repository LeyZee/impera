import { z } from 'zod';

/**
 * Reveal's CRM API as its documentation describes it (`dashboard.reveal.me/settings/crm-api`, read on 2026-11-02,
 * `/mnt/project-files/crm-api-reference.md` outside the repository). No real answer has been seen yet: these schemas
 * follow the documentation and are to be confirmed at the first real call, by Charles's request only (ADR 0050 § 9).
 *
 * Objects are not `.strict()`: a field Reveal adds is ignored, while a field Impera reads that is missing or of
 * another type fails the parse, and the reading stops without moving the cursor. Values Reveal says may grow (`event`,
 * `sale.type`, `sale.status`, `models[].status`) are read as strings and mapped by the adapter, never refused here.
 */

const cents = z.number().int().min(0);
const text = z.string().min(1);

const RevealSaleSchema = z.object({
  id: text,
  createdAt: z.iso.datetime({ offset: true }),
  modelId: text,
  type: text,
  status: text,
  refundedAt: z.iso.datetime({ offset: true }).nullable(),
  amountTtc: cents,
  amountHt: cents,
  agencyRevenue: cents,
  modelRevenue: cents,
  netAmount: cents,
  /** `null` for a purchase without an account (a payment link). The pseudo is never read past this schema. */
  fan: z.object({ memberId: text }).nullable(),
  chatterId: text.nullable(),
});

const RevealSalesLineSchema = z.object({
  cursor: text,
  event: text,
  occurredAt: z.iso.datetime({ offset: true }),
  sale: RevealSaleSchema,
});

export const RevealSalesPageSchema = z.object({
  currency: text,
  data: z.array(RevealSalesLineSchema),
  pageInfo: z.object({ hasNextPage: z.boolean(), endCursor: text.nullable() }),
});

export const RevealModelsSchema = z.object({
  data: z.array(
    z.object({
      modelId: text,
      userName: text,
      displayName: z.string(),
      isActive: z.boolean(),
      status: text,
      /** A public address without expiry, or `null`; absent reads as `null`, the photo being only a convenience. */
      avatarUrl: z.string().nullable().optional(),
    }),
  ),
});

export const RevealChattersSchema = z.object({
  data: z.array(
    z.object({
      chatterId: text,
      firstName: z.string(),
      lastName: z.string(),
      /** An agency member's login e-mail, `null` for a provider's team; absent reads as `null` (ADR 0076). */
      email: z.string().max(320).nullable().optional(),
      /** The platform's role, never a right in Impera (ADR 0076 § 3); absent or `null` reads as empty. */
      role: z.string().max(64).nullable().optional(),
      isBot: z.boolean(),
      isExternal: z.boolean(),
      removedAt: z.iso.datetime({ offset: true }).nullable(),
      modelIds: z.array(text),
    }),
  ),
});

const day = z.iso.date();
const laterCount = cents.nullable();

export const RevealDailyStatsSchema = z.object({
  /** The zone of its days: Reveal documents `Europe/Paris`. */
  timezone: text.optional(),
  currency: text,
  data: z.array(
    z.object({
      date: day,
      modelId: text,
      newSubscribers: cents,
      /** Documented; optional so that a missing one never stops the check of CRM-02 (read as `null`). */
      unsubscribes: cents.optional(),
      activeSubscribers: cents,
      renewals: cents.optional(),
      revenueTtc: cents,
      revenueHt: cents,
      agencyRevenue: cents,
      modelRevenue: cents,
      ppvPurchased: cents,
      ppvSent: laterCount,
      messagesSent: laterCount,
      messagesReceived: laterCount,
    }),
  ),
});

export const RevealChatterDailyStatsSchema = z.object({
  /** The zone of its days: Reveal documents `Europe/Paris`. */
  timezone: text.optional(),
  currency: text,
  data: z.array(
    z.object({
      date: day,
      chatterId: text.nullable(),
      modelId: text,
      salesCount: cents,
      revenueTtc: cents,
      agencyRevenue: cents,
      modelRevenue: cents,
      netRevenue: cents,
      ppvPurchased: cents,
      ppvSent: laterCount,
      messagesSent: laterCount,
    }),
  ),
});

const chatterPeriodCounts = {
  chatterId: text.nullable(),
  fansContacted: laterCount,
  fansBuyers: laterCount,
  ppvSent: laterCount,
  ppvUnlocked: laterCount,
  messagesSent: laterCount,
  scriptMessagesSent: laterCount,
};
const measure = z.number().min(0).nullable();

/**
 * `GET /v1/chatter-stats` (Reveal's doc, 24/12/2026): a whole period, each fan counted once. `chatters` for every model
 * of the key together, with the reply time; `data` by chatter and model, without it.
 */
export const RevealChatterPeriodSchema = z.object({
  timezone: text.optional(),
  chatters: z.array(
    z.object({
      ...chatterPeriodCounts,
      medianResponseTimeSeconds: measure,
      responsesUnder5MinPct: measure.refine((value) => value === null || value <= 100),
      responsesMeasured: laterCount,
    }),
  ),
  data: z.array(z.object({ ...chatterPeriodCounts, modelId: text })),
});

/**
 * `POST /v1/webhooks`: 201 with the webhook and its `secret`, shown once: `{ endpoint: { id }, secret }` since the
 * documentation of 26/12/2026. The one before gave no shape: the two fields are still read side by side, or under
 * `data`. Read as one `{ id, secret }`.
 */
const RevealWebhookSchema = z.object({ id: text, secret: text });
export const RevealCreatedWebhookSchema = z.union([
  RevealWebhookSchema,
  z.object({ data: RevealWebhookSchema }).transform(({ data }) => data),
  z
    .object({ endpoint: z.object({ id: text }), secret: text })
    .transform(({ endpoint, secret }) => ({ id: endpoint.id, secret })),
]);

/**
 * A delivery Reveal posts to Impera: `{ id, event, createdAt, data }`, `data` being a line of `/v1/sales`. Only its
 * id and its position are read: the line itself is read again from `/v1/sales`, in the register's order, so nothing of
 * the fan in `data` is ever parsed nor kept.
 */
const bounded = text.max(200);
export const RevealDeliverySchema = z.object({
  id: bounded,
  event: text,
  data: z.object({ cursor: bounded }),
});

/**
 * The net of a tracking link and of its days (model plus agency, without VAT nor commission): documented on both routes
 * since (read on 2026-12-24), no real answer seen. Absent or of another shape it reads as `null` (« not given »), and
 * never stops the reading of the rest.
 */
const laterNetRevenue = cents.nullable().optional().catch(null);

/** `/v1/tracking-links`: the links of the models in the key's scope, with their totals (ADR 0177 § 6). */
export const RevealTrackingLinksSchema = z.object({
  currency: text,
  data: z.array(
    z.object({
      trackingLinkId: text,
      modelId: text,
      name: z.string(),
      /** Its public address: what a redirect link leads to (ADR 0206 § 7). Without it the rest is still read. */
      url: z.url().nullable().optional().catch(null),
      createdAt: z.iso.datetime({ offset: true }),
      clicks: cents,
      newSubscribers: cents,
      paidSubscribers: cents,
      revenueTtc: cents,
      netRevenue: laterNetRevenue,
    }),
  ),
});

/** `/v1/stats/tracking-links/daily`: a link's days with activity only (ADR 0177 § 6). */
export const RevealTrackingLinkDailySchema = z.object({
  /** The zone of its days: Reveal documents `Europe/Paris`. */
  timezone: text.optional(),
  currency: text,
  data: z.array(
    z.object({
      date: day,
      trackingLinkId: text,
      modelId: text,
      clicks: cents,
      newSubscribers: cents,
      revenueTtc: cents,
      netRevenue: laterNetRevenue,
    }),
  ),
});

/**
 * `POST /v1/scripts/batch` (read in the documentation on 2026-12-24, no real answer seen): the scripts created, in the
 * order sent. Only what Impera keeps is read: Reveal's id, and the name that proves the order.
 */
export const RevealCreatedScriptsSchema = z.object({
  data: z.array(z.object({ id: bounded, name: z.string() })),
});

/** A refused batch: which script of it, and Reveal's code. Its `message` may quote our text, so it is not read. */
export const RevealScriptRefusalSchema = z.object({
  index: z.number().int().nonnegative().nullable().optional(),
  code: bounded,
});

/** `GET /v1/scripts?modelId`: the list, without any text. */
export const RevealScriptsPageSchema = z.object({
  data: z.array(z.object({ id: bounded, name: z.string(), createdAt: z.iso.datetime({ offset: true }) })),
  pageInfo: z.object({ hasNextPage: z.boolean(), endCursor: z.string().nullable() }),
});

/*
 * Posts, stories and Mass DM (Reveal's bot documentation, 26/12/2026). It shows the answers in part only: the fields
 * read here are the ones it names, or the ones it takes in the matching request. A list or an answer of another shape
 * is refused, and the publication is left to a person: to confirm at the first real call.
 */
const maybeInstant = z.iso.datetime({ offset: true }).nullable().optional();

export const RevealCreatedRefSchema = z.object({ id: bounded });

/** A Mass DM cancelled may still be listed: its status, undocumented, is only looked at for that. */
export const RevealPublicationSchema = z.object({
  id: bounded,
  content: z.string().nullable().optional(),
  planifiedAt: maybeInstant,
  scheduledAt: maybeInstant,
  plannedAt: maybeInstant,
  status: z.string().nullable().optional(),
  sentCount: z.number().nullable().optional(),
});

const RevealNamedSchema = z.object({ id: bounded, name: z.string() });
/** Her lists of fans, her vault's folders: the documentation does not say whether they come in an envelope. */
const FolderSchema = RevealNamedSchema.extend({ parentId: bounded.nullish(), modelId: bounded.optional() });
export const RevealFoldersSchema = z
  .union([
    z.array(FolderSchema),
    z.object({
      data: z.array(FolderSchema),
      pageInfo: z.object({ hasNextPage: z.literal(false) }).optional(),
    }),
  ])
  .transform((answer) => (Array.isArray(answer) ? answer : answer.data));
export const RevealNamedListSchema = z
  .union([z.array(RevealNamedSchema), z.object({ data: z.array(RevealNamedSchema) })])
  .transform((answer) => (Array.isArray(answer) ? answer : answer.data));

/** Where a file goes before it is added to the vault. */
export const RevealUploadSchema = z.object({
  uploadKey: z.string().min(1).max(500),
  uploadUrl: z.string().min(1).max(5000),
  headers: z.record(z.string(), z.string()).default({}),
});

/** The documentation does not say the vault's items: only what is needed is read, and a missing name finds nothing. */
export const RevealVaultPageSchema = z.object({
  data: z.array(z.object({ id: bounded, name: z.string().nullish() })),
  pageInfo: z.object({ hasNextPage: z.boolean(), endCursor: z.string().nullable() }),
});

export const RevealPublicationsPageSchema = z.object({
  data: z.array(RevealPublicationSchema),
  pageInfo: z.object({ hasNextPage: z.boolean(), endCursor: z.string().nullable() }),
});

/** Any refusal: a stable code beside its readable message, which is never kept. */
export const RevealRefusalCodeSchema = z.object({ code: bounded });
