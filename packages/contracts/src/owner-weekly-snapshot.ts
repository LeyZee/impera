import { z } from 'zod';

import { AgencyInsightsSchema } from './agency-insights';
import { StockCategorySchema } from './content-stock';
import { DeliveryRecordSchema } from './creator-week';
import { CreatorIdSchema } from './ids';
import { LyahRangeSchema } from './lyah-overview';
import { ScriptsExhaustedSchema, WeekToFillSchema } from './owner-week-ahead';
import {
  OwnerReviewUnmeasuredSchema,
  WeekBuyersSchema,
  WeekChatterSchema,
  WeekMarginSchema,
  WeekObjectiveSchema,
} from './owner-weekly-review';
import { CalendarDaySchema } from './team-members';

/**
 * A part of the review: what was read, or `not_read` when its read gave nothing (no setting, no rate, a read that
 * failed). Each part carries its own coverage (ADR 0194 § 4, item 3); the screen shows « pas encore mesurée ».
 */
function part<T extends z.ZodType>(data: T) {
  return z.discriminatedUnion('state', [
    z.strictObject({ state: z.literal('read'), data }),
    z.strictObject({ state: z.literal('not_read') }),
  ]);
}

/** The week's sales as the Dashboard reads a calendar week (ADR 0146): figures, days, fans, subscribers. */
export const OwnerWeekSalesSchema = AgencyInsightsSchema.pick({
  totals: true,
  byCreator: true,
  days: true,
  previousDays: true,
  fans: true,
  subscribers: true,
  dollarsLeftOut: true,
}).strict();
export type OwnerWeekSales = z.infer<typeof OwnerWeekSalesSchema>;

/** « La semaine qui vient » (ADR 0194 § 2, item 9): the week after the one reviewed. */
export const OwnerWeekAheadSchema = z.strictObject({
  toFill: part(WeekToFillSchema),
  /** Each creator's coffre categories under their target (`short`, `low`, `empty`); a creator with none is left out. */
  stock: part(
    z.array(z.strictObject({ creatorId: CreatorIdSchema, categories: z.array(StockCategorySchema) })),
  ),
  scriptsExhausted: part(ScriptsExhaustedSchema),
});
export type OwnerWeekAhead = z.infer<typeof OwnerWeekAheadSchema>;

/**
 * The owner's weekly review, frozen once computed (ADR 0194 § 1, item 3): one per week, read by him alone. Counts and
 * amounts, never a fan nor an excerpt (§ 3, item 2).
 */
export const OwnerWeeklyReviewSchema = z.strictObject({
  /** The Monday of the week reviewed. */
  week: CalendarDaySchema,
  computedAt: z.iso.datetime(),
  objective: part(WeekObjectiveSchema),
  sales: part(OwnerWeekSalesSchema),
  margin: part(WeekMarginSchema),
  buyers: part(WeekBuyersSchema),
  lyah: part(LyahRangeSchema),
  chatters: part(z.array(WeekChatterSchema)),
  deliveries: part(
    z.array(z.strictObject({ creatorId: CreatorIdSchema, weeks: z.array(DeliveryRecordSchema) })),
  ),
  ahead: OwnerWeekAheadSchema,
  /** What the code does not count yet. */
  unmeasured: z.array(OwnerReviewUnmeasuredSchema),
});
export type OwnerWeeklyReview = z.infer<typeof OwnerWeeklyReviewSchema>;

/** `GET /v1/weekly-review/weeks`: the weeks frozen, the latest first, for the arrows of « La semaine ». */
export const OwnerWeeklyReviewWeeksSchema = z.strictObject({ weeks: z.array(CalendarDaySchema) });
export type OwnerWeeklyReviewWeeks = z.infer<typeof OwnerWeeklyReviewWeeksSchema>;

export const OwnerWeeklyReviewParamsSchema = z.strictObject({ week: CalendarDaySchema });
