import { z } from 'zod';

import { CreatorIdSchema } from './ids';

/*
 * Publications (maquette validée par Charles le 03/12/2026, ADR 0181): one screen for everything that goes out in
 * public under a creator's name, whatever the network. The screen knows no platform: each network's module hands its
 * planned publications through a port, in the shape below. Today only her Telegram channel (ADR 0162) feeds it; the
 * Reveal feed and stories (ADR 0136), Instagram (ADR 0057) and X (ADR 0177) join as their publishing is wired.
 * `GET /v1/publications` (À faire) and `GET /v1/publications/week?week=` (Semaine), the owner's.
 */

/** The networks a publication goes out on, in the order the screen lists them. */
export const PUBLICATION_NETWORKS = ['reveal', 'instagram', 'x', 'telegram'] as const;
export const PublicationNetworkSchema = z.enum(PUBLICATION_NETWORKS);
export type PublicationNetwork = z.infer<typeof PublicationNetworkSchema>;

/**
 * What a publication is on its network, the icon in the corner of the network's tile. `channel_post` is a post of her
 * Telegram channel; the others wait for their network's publishing.
 */
export const PUBLICATION_KINDS = [
  'feed',
  'feed_video',
  'story',
  'mass_dm',
  'post',
  'carousel',
  'reel',
  'channel_post',
] as const;
export const PublicationKindSchema = z.enum(PUBLICATION_KINDS);
export type PublicationKind = z.infer<typeof PublicationKindSchema>;

/**
 * Where a publication stands, the same words on every network. `to_review`: planned, nobody read it yet;
 * `reviewed`: planned and read (validated, edited or rewritten), it leaves at its hour; `sent`: out; `removed`: taken
 * out in the review; `skipped`: its hour passed with nothing to send; `failed`: the network refused it.
 */
export const PUBLICATION_STATES = ['to_review', 'reviewed', 'sent', 'removed', 'skipped', 'failed'] as const;
export const PublicationStateSchema = z.enum(PUBLICATION_STATES);
export type PublicationState = z.infer<typeof PublicationStateSchema>;

/** A gesture on a publication goes to its network's own route: which one, and the id it knows it by. */
export const PublicationSourceSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('telegram_channel_post'), postId: z.uuid() }),
]);
export type PublicationSource = z.infer<typeof PublicationSourceSchema>;

/** Where its picture is served: a file of her drops (`/v1/creators/:creatorId/drops/:dropId/files/:fileId/thumbnail`). */
export const PublicationThumbnailSchema = z.strictObject({ dropId: z.uuid(), fileId: z.uuid() });
export type PublicationThumbnail = z.infer<typeof PublicationThumbnailSchema>;

/** The most of a publication's text the screen receives: its first line, as the list shows it. */
export const PUBLICATION_TEXT_MAX = 280;

export const PublicationSchema = z.strictObject({
  /** `<network>:<its id there>`, unique across the screen. */
  id: z.string().min(1).max(120),
  source: PublicationSourceSchema,
  creatorId: CreatorIdSchema,
  creatorName: z.string().min(1),
  network: PublicationNetworkSchema,
  kind: PublicationKindSchema,
  /** Its hour of departure, and its day on her calendar. */
  at: z.iso.datetime(),
  day: z.iso.date(),
  state: PublicationStateSchema,
  /** The start of its text, null while it is not written yet; a poll is its question. */
  text: z.string().max(PUBLICATION_TEXT_MAX).nullable(),
  thumbnail: PublicationThumbnailSchema.nullable(),
  /** A media already used elsewhere, taken up again (« ↺ » in the week). */
  reused: z.boolean(),
  /** Who read it last, as the screen says it (« Validé par Charles »); null while nobody did. */
  reviewedBy: z.string().nullable(),
  /** Why it was skipped or failed, in words; null otherwise. */
  reason: z.string().nullable(),
});
export type Publication = z.infer<typeof PublicationSchema>;

/**
 * The verdict at the top of À faire, decided by the code (règle 3) and said by the screen in the reader's hour:
 * `urgent` (red) when a publication leaves within `PUBLICATIONS_SOON_HOURS` without anyone having read it, or one
 * failed today; `warning` (amber) when others wait for a read further ahead or one was skipped today; `calm` (the quiet
 * orb) when there is nothing to read.
 */
export const PublicationsVerdictSchema = z.strictObject({
  tone: z.enum(['urgent', 'warning', 'calm']),
  reason: z.enum(['leaves_soon_unread', 'failed', 'unread_ahead', 'skipped', 'all_read']),
  /** The publication the verdict talks about (the nearest unread, or the failed one); null when calm. */
  focusId: z.string().nullable(),
  /** How many publications wait for a read in the window, the focus included. */
  toReview: z.number().int().min(0),
});
export type PublicationsVerdict = z.infer<typeof PublicationsVerdictSchema>;

/** A publication leaving within this many hours unread makes the verdict red. */
export const PUBLICATIONS_SOON_HOURS = 3;
/** How far À faire looks ahead for what to read: tonight and tomorrow. */
export const PUBLICATIONS_AHEAD_HOURS = 48;

/** A network whose publishing is wired: the screen says the others are not, never shows them empty. */
export const PublicationsNetworkStatusSchema = z.strictObject({
  network: PublicationNetworkSchema,
  wired: z.boolean(),
});

/** `GET /v1/publications`: À faire. */
export const PublicationsTodaySchema = z.strictObject({
  verdict: PublicationsVerdictSchema,
  /** Unread, leaving within `PUBLICATIONS_AHEAD_HOURS`, the nearest first. */
  toReview: z.array(PublicationSchema),
  /** Read already, leaving within the same window, the nearest first. */
  upcoming: z.array(PublicationSchema),
  /** What went out, was skipped or failed on her today (each creator's calendar), by hour. */
  today: z.array(PublicationSchema),
  networks: z.array(PublicationsNetworkStatusSchema),
});
export type PublicationsToday = z.infer<typeof PublicationsTodaySchema>;

export const PublicationsWeekQuerySchema = z.strictObject({ week: z.iso.date() });
export type PublicationsWeekQuery = z.infer<typeof PublicationsWeekQuerySchema>;

/** `GET /v1/publications/week?week=` (any day reads its week, named by its Monday): Semaine. */
export const PublicationsWeekSchema = z.strictObject({
  week: z.iso.date(),
  /** Every publication of the week, removed ones included, by hour. */
  publications: z.array(PublicationSchema),
  networks: z.array(PublicationsNetworkStatusSchema),
});
export type PublicationsWeek = z.infer<typeof PublicationsWeekSchema>;
