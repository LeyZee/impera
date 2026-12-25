import { z } from 'zod';

import { ExternalMediaSchema } from './connector';
import { FanIdSchema } from './ids';
import { SaleTypeSchema } from './sales-feed';

/**
 * What he buys, in his sheet beside the conversation (écran Messages, « ok maquette » du 24/12): the platform's
 * register on one side (his purchases, their amounts, never which media: the platform does not say it), the messages
 * Impera read on the other (what was offered to him, what he unlocked). Every amount is in euro cents, his dollars at
 * the last known rate (none known, they are left out).
 */

/** The most purchases listed one by one; the counts and the totals cover them all. */
export const FAN_PURCHASES_LISTED = 50;

/** The parts of a day, on the creator's clock. */
export const DayPartSchema = z.enum(['morning', 'afternoon', 'evening', 'night']);
export type DayPart = z.infer<typeof DayPartSchema>;

/** The hour each part of the day starts at; the last one runs until the first. */
export const DAY_PART_STARTS: Readonly<Record<DayPart, number>> = {
  morning: 6,
  afternoon: 12,
  evening: 18,
  night: 23,
};

const cents = z.number().int().positive();
const count = z.number().int().nonnegative();
const MediaKindSchema = ExternalMediaSchema.shape.kind.exclude(['unknown']);

export const FanPurchaseLineSchema = z.strictObject({
  at: z.iso.datetime(),
  type: SaleTypeSchema,
  amountMinor: cents,
});
export type FanPurchaseLine = z.infer<typeof FanPurchaseLineSchema>;

export const FanSalesSchema = z.strictObject({
  /** How many purchases, refunded ones left out. */
  count,
  /** The cheapest, the dearest and the average; `null` before any purchase. */
  prices: z.strictObject({ min: cents, max: cents, average: cents }).nullable(),
  /** What each nature brought, the largest first. */
  byType: z.array(z.strictObject({ type: SaleTypeSchema, count, amountMinor: cents })),
  /** Newest first, `FAN_PURCHASES_LISTED` at most. */
  latest: z.array(FanPurchaseLineSchema).max(FAN_PURCHASES_LISTED),
  /** The paid media offered to him in the messages Impera read, and those he unlocked. */
  offers: z.strictObject({ offered: count, bought: count }),
  /** The latest paid media he did not unlock; `null` when there is none. */
  missed: z
    .strictObject({ at: z.iso.datetime(), amountMinor: cents, media: MediaKindSchema.nullable() })
    .nullable(),
  /** The kind of media he buys more often than not; `null` while his purchases could be chance. */
  prefers: z.strictObject({ media: MediaKindSchema, bought: count, of: count }).nullable(),
  /** When he buys more often than not, on the creator's clock; `null` while his purchases could be chance. */
  usualTime: DayPartSchema.nullable(),
});
export type FanSales = z.infer<typeof FanSalesSchema>;

/**
 * `GET /v1/fans/:id/sales?creatorId=`: the readers of his card. `sales` is `null` when nothing of his money may guide
 * who writes to him: marked fragile, or his age in doubt.
 */
export const FanSalesViewSchema = z.strictObject({ fanId: FanIdSchema, sales: FanSalesSchema.nullable() });
export type FanSalesView = z.infer<typeof FanSalesViewSchema>;
