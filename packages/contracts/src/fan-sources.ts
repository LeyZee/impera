import { z } from 'zod';

import { PlatformSchema } from './enums';
import { FanBoostIdSchema } from './ids';
import { TrackingLinkPlacementSchema } from './sales-feed';
import { RedirectLinkIdSchema } from './telegram-channel';

/*
 * « D'où viennent les fans » (ADR 0206): what each network brings a creator, by the platform's tracking links and the
 * hours the owner notes. Totals only, never a fan. The owner's alone: the money of a source is his steering.
 */

const count = z.number().int().nonnegative();
const cents = z.number().int();

/** The spans the screen reads, in days, today included. */
export const FAN_SOURCE_SPANS = [7, 30, 90] as const;
export const FanSourceSpanSchema = z.literal(FAN_SOURCE_SPANS);
export type FanSourceSpan = z.infer<typeof FanSourceSpanSchema>;

/** The minutes of a week: no source takes more. */
export const FAN_SOURCE_MINUTES_MAX = 7 * 24 * 60;
/** Minutes a week on one source; null until the owner notes them, never 0 (an hour is what the net is divided by). */
const minutesPerWeek = z.number().int().min(1).max(FAN_SOURCE_MINUTES_MAX).nullable();

export const FAN_BOOST_KINDS = ['feed', 'discover', 'stories'] as const;
export const FanBoostKindSchema = z.enum(FAN_BOOST_KINDS);
export type FanBoostKind = z.infer<typeof FanBoostKindSchema>;

export const FanSourceSchema = z.strictObject({
  source: TrackingLinkPlacementSchema,
  fans: count,
  clicks: count,
  /** Over the span, past buyers included; null when the platform did not give the net of every day with an amount. */
  netMinor: cents.nullable(),
  minutesPerWeek,
  /** `netMinor` for each hour noted over the days covered; null without one or the other. */
  netPerHourMinor: cents.nullable(),
  /** Since its links were made, never over the span (ADR 0206 § 3). */
  life: z.strictObject({ fans: count, netMinor: cents.nullable(), netPerFanMinor: cents.nullable() }),
  /** The days with activity of the span, in order; a day that is absent was quiet. */
  days: z.array(z.strictObject({ day: z.iso.date(), fans: count, clicks: count })),
  /**
   * The step before the tracking links (ADR 0206 § 7): the clicks of the redirect links that lead to them, robots left
   * out, beside the platform's own over the same days, from `from`. Null unless every link of the source has one, read.
   */
  redirect: z.strictObject({ from: z.iso.date(), clicks: count, platformClicks: count }).nullable(),
});
export type FanSource = z.infer<typeof FanSourceSchema>;

/**
 * Whether a source can be named the best (ADR 0206 § 2), and if not, the first thing missing:
 * - `no_links`: no tracking link at all; `unplaced`: links, none with a place;
 * - `single`: one source only, nothing to compare; `minimum_missing`: the owner has not set how many fans it takes;
 * - `too_early`: fewer than two sources reach it; `net_missing`: the platform did not give their net;
 * - `hours_missing`: a source that reaches it has no hours noted; `ready`: `ranking` holds, best first.
 */
export const FanSourceAnswerSchema = z.discriminatedUnion('state', [
  z.strictObject({
    state: z.enum(['no_links', 'unplaced', 'single', 'minimum_missing', 'too_early', 'net_missing']),
  }),
  z.strictObject({ state: z.literal('hours_missing'), sources: z.array(TrackingLinkPlacementSchema).min(1) }),
  z.strictObject({ state: z.literal('ready'), ranking: z.array(TrackingLinkPlacementSchema).min(2) }),
]);
export type FanSourceAnswer = z.infer<typeof FanSourceAnswerSchema>;

export const FanSourceLinkSchema = z.strictObject({
  platform: PlatformSchema,
  platformLinkId: z.string().min(1),
  name: z.string(),
  createdAt: z.iso.datetime(),
  placement: TrackingLinkPlacementSchema.nullable(),
  /** Over the span. */
  fans: count,
  lifeFans: count,
});
export type FanSourceLink = z.infer<typeof FanSourceLinkSchema>;

export const FanBoostSchema = z.strictObject({
  id: FanBoostIdSchema,
  kind: FanBoostKindSchema,
  day: z.iso.date(),
  /** What the owner paid, VAT included, in euro cents. */
  paidMinor: count,
  /** Null while its day is not over, or without a day read to compare it with. A gap, not a proof (ADR 0206 § 6). */
  result: z
    .strictObject({
      fans: count,
      /** The average of the same days of the week before it, four at most, those boosted left out. */
      usualFans: count,
      weeks: z.number().int().min(1).max(4),
      /** `fans` less `usualFans`; not above zero, the boost brought nobody more. */
      extraFans: z.number().int(),
      /** What each fan more cost; null when there is none. */
      costPerFanMinor: cents.nullable(),
    })
    .nullable(),
});
export type FanBoost = z.infer<typeof FanBoostSchema>;

const settings = {
  /** How many fans a source needs over the span to be compared; null until the owner sets it: the code has none. */
  minimumFans: z.number().int().min(1).max(100_000).nullable(),
  lastPublicPostOn: z.iso.date().nullable(),
  /** Her rank read by the owner in the platform's Discover, and the day he read it. */
  discover: z.strictObject({ rank: z.number().int().min(1).max(100_000), day: z.iso.date() }).nullable(),
};
export const FanSourceSettingsSchema = z.strictObject(settings);
export type FanSourceSettings = z.infer<typeof FanSourceSettingsSchema>;

/** A tracking link, by its platform and the platform's id. */
export const TrackingLinkKeySchema = z.strictObject({
  platform: PlatformSchema,
  platformLinkId: z.string().min(1).max(200),
});
export type TrackingLinkKey = z.infer<typeof TrackingLinkKeySchema>;

/**
 * Where a redirect link ends up, followed through the redirect service's own links (ADR 0206 § 7): one tracking link of
 * hers; `several`, whose clicks cannot be told apart; `telegram`, past which the network of origin is lost; `unknown`,
 * no tracking link of hers.
 */
export const REDIRECT_TRAIL_ENDS = ['tracking_link', 'several', 'telegram', 'unknown'] as const;
export const RedirectTrailEndSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('tracking_link'), link: TrackingLinkKeySchema }),
  z.strictObject({ kind: z.enum(['several', 'telegram', 'unknown']) }),
]);
export type RedirectTrailEnd = z.infer<typeof RedirectTrailEndSchema>;

export const FanSourceRedirectSchema = z.strictObject({
  id: RedirectLinkIdSchema,
  name: z.string(),
  enabled: z.boolean(),
  /** Null until the service was read. */
  leadsTo: RedirectTrailEndSchema.nullable(),
  /** Its clicks over the span, robots left out, from the first day read; null while its hours are not read. */
  read: z.strictObject({ from: z.iso.date(), clicks: count }).nullable(),
});
export type FanSourceRedirect = z.infer<typeof FanSourceRedirectSchema>;

/** `GET /v1/creators/:creatorId/fan-sources?days=30`. */
export const FanSourcesReadSchema = z.strictObject({
  /** The days read, both included; `from` is later than the span asked for while the links were not read that far. */
  span: z.strictObject({ days: FanSourceSpanSchema, from: z.iso.date(), to: z.iso.date(), covered: count }),
  /** The oldest reading among her links; null without one. */
  readAt: z.iso.datetime().nullable(),
  answer: FanSourceAnswerSchema,
  /** The placed sources, most fans first. */
  sources: z.array(FanSourceSchema),
  /** Every new subscriber of the span; null when the platform's days were not read. */
  totalFans: count.nullable(),
  /** `totalFans` less the placed sources, never below zero: no amount, the platform gives none (ADR 0206 § 4). */
  unlinkedFans: count.nullable(),
  links: z.array(FanSourceLinkSchema),
  /** Her redirect links, with where each leads. */
  redirects: z.array(FanSourceRedirectSchema),
  /** What a fan of her placed links brought since they were made, on average; null when it is not known. */
  netPerFanMinor: cents.nullable(),
  /** Estimated from the fans of her links over 30 days (ADR 0206 § 5); null where the platform has no such rule. */
  visibility: z
    .strictObject({
      fans: count,
      percent: count,
      maxPercent: count,
      /** Fans missing for the next step; null at the top. */
      fansToNext: count.nullable(),
      nextPercent: count.nullable(),
      fansForMax: count,
    })
    .nullable(),
  /** The latest day first. */
  boosts: z.array(FanBoostSchema),
  settings: FanSourceSettingsSchema,
});
export type FanSourcesRead = z.infer<typeof FanSourcesReadSchema>;

/** `PUT …/fan-sources/hours`: the sources named only, the others keep theirs. */
export const FanSourceHoursBodySchema = z.strictObject({
  hours: z
    .array(z.strictObject({ source: TrackingLinkPlacementSchema, minutesPerWeek }))
    .min(1)
    .max(TrackingLinkPlacementSchema.options.length)
    .refine((hours) => new Set(hours.map((one) => one.source)).size === hours.length, 'a source named twice'),
});
export type FanSourceHoursBody = z.infer<typeof FanSourceHoursBodySchema>;

/** `PATCH …/fan-sources/settings`: what is given is written, null empties it. */
export const FanSourceSettingsPatchSchema = z
  .strictObject(settings)
  .partial()
  .refine((patch) => Object.keys(patch).length > 0, 'nothing to change');
export type FanSourceSettingsPatch = z.infer<typeof FanSourceSettingsPatchSchema>;

/** `PUT …/fan-sources/boosts/:boostId`: noted or corrected; the id is the screen's, so a retry notes nothing twice. */
export const FanBoostBodySchema = z.strictObject({
  kind: FanBoostKindSchema,
  day: z.iso.date(),
  paidMinor: z.number().int().min(1).max(10_000_000),
});
export type FanBoostBody = z.infer<typeof FanBoostBodySchema>;

/** `PUT …/fan-sources/links/:platform/:platformLinkId`: where the link is placed; null takes it out. */
export const FanSourcePlacementBodySchema = z.strictObject({
  placement: TrackingLinkPlacementSchema.nullable(),
});
