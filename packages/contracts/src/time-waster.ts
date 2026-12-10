import { z } from 'zod';

/**
 * The measure of her time-waster rule against its control group (ADR 0135 § E, avenant du 10/12/2026): what each group
 * became since entering. A rate is `null` while no fan of the group has lived that long since entering.
 */
export const TimeWasterGroupFiguresSchema = z.object({
  /** Fans who entered the rule in this group. */
  fans: z.number().int().min(0),
  /** The share of them who bought for the first time within 7, 14 and 30 days of entering, in percent. */
  firstPurchase7: z.number().min(0).max(100).nullable(),
  firstPurchase14: z.number().min(0).max(100).nullable(),
  firstPurchase30: z.number().min(0).max(100).nullable(),
  /** Days from entering to the first purchase, the median of those who bought. */
  daysToFirstPurchase: z.number().min(0).nullable(),
  /** The share gone within their month (no message from him in its last days), in percent. */
  gone30: z.number().min(0).max(100).nullable(),
  /** What one fan brought within 60 days of entering, net, in euro cents. */
  revenuePerFan60: z.number().int().min(0).nullable(),
  /** What the AI cost for one fan within 30 days of entering, in millionths of a dollar. */
  aiCostPerFan30MicroUsd: z.number().int().min(0).nullable(),
});
export type TimeWasterGroupFigures = z.infer<typeof TimeWasterGroupFiguresSchema>;

export const TimeWasterMeasureViewSchema = z.object({
  /** No rule or no control group set: nothing is measured. */
  measured: z.boolean(),
  /** Each group has at least the fans the owner asked for: the comparison may be read. */
  enough: z.boolean(),
  treated: TimeWasterGroupFiguresSchema,
  control: TimeWasterGroupFiguresSchema,
  /** When the automatic stop halted the rule, if it did. */
  stoppedAt: z.iso.datetime().nullable(),
});
export type TimeWasterMeasureView = z.infer<typeof TimeWasterMeasureViewSchema>;
