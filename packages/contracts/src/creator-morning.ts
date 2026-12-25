import { z } from 'zod';

import { CurrencySchema } from './money';
import { SaleTypeSchema } from './sales-feed';

/*
 * « Ton matin » (ADR 0202, avenant): yesterday as a creator reads it once, each morning, from her own register. Her
 * part only, never a fan, nor who sold (ADR 0021, ADR 0042 § 2). Her account's alone.
 */

const count = z.number().int().nonnegative();
const cents = z.number().int();

/** The days before yesterday her columns show. */
export const CREATOR_MORNING_DAYS_BEFORE = 7;

/** The hour her morning is set on before she chooses one. */
export const CREATOR_MORNING_DEFAULT_HOUR = 9;

export const CreatorMorningSettingsSchema = z.strictObject({
  /** Whether it rings; the card waits on Aujourd'hui either way. */
  enabled: z.boolean(),
  /** From this hour, in her own zone. */
  hour: z.number().int().min(0).max(23),
});
export type CreatorMorningSettings = z.infer<typeof CreatorMorningSettingsSchema>;

/** `GET /v1/creator-space/morning/settings`: her choice, and when her next morning comes, for « Jusqu'à demain ». */
export const CreatorMorningSettingsReadSchema = z.strictObject({
  ...CreatorMorningSettingsSchema.shape,
  nextAt: z.iso.datetime(),
});
export type CreatorMorningSettingsRead = z.infer<typeof CreatorMorningSettingsReadSchema>;

export const CreatorMorningSchema = z.strictObject({
  /** Yesterday, in the sales' time zone. */
  day: z.iso.date(),
  /** Every register was read since midnight: yesterday is final. Otherwise nothing is compared. */
  complete: z.boolean(),
  /** When the register read the longest ago was read; null when one never was. */
  lastReadAt: z.iso.datetime().nullable(),
  /** Every amount below is in it: the one she sold the most in. */
  currency: CurrencySchema,
  creatorMinor: cents,
  /** What she sold yesterday, the most first; a type without a sale is absent. */
  sold: z.array(z.strictObject({ saleType: SaleTypeSchema, count: count.min(1) })),
  /** Yesterday and the seven days before it, in order. */
  days: z
    .array(z.strictObject({ day: z.iso.date(), creatorMinor: cents }))
    .length(CREATOR_MORNING_DAYS_BEFORE + 1),
  /** The average of the same days of the week before; null with too few of them. */
  usualMinor: cents.nullable(),
  /** Her best day of the month so far. */
  bestOfMonth: z.boolean(),
  /** The day her month went past the whole month before. */
  passedLastMonth: z.boolean(),
  /** Her part since midnight; 0 without a sale. */
  sinceMidnightMinor: cents,
});
export type CreatorMorning = z.infer<typeof CreatorMorningSchema>;

/** `GET /v1/creator-space/morning`: null before her hour, once seen, or before her first sale was ever read. */
export const CreatorMorningReadSchema = z.strictObject({ morning: CreatorMorningSchema.nullable() });

/** `PUT /v1/creator-space/morning/seen`: « C'est vu », the day of the card she read. Replayable. */
export const CreatorMorningSeenBodySchema = z.strictObject({ day: z.iso.date() });
