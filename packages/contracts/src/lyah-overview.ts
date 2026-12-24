import { z } from 'zod';

import { HandoffCauseSchema } from './events';
import { CreatorIdSchema } from './ids';
import { LyahTodaySchema } from './lyah-today';

/**
 * Lyah › Aperçu (maquette du moniteur validée par Charles le 06/12/2026, « ok maquette moniteur »): the owner's screen
 * of how the AI works, every creator he runs together. The night, the last 7 nights or the last 30: a night runs from
 * her evening to the next morning, in the agency's zone.
 */
export const LYAH_PERIODS = ['night', 'week', 'month'] as const;
export const LyahPeriodSchema = z.enum(LYAH_PERIODS);
export type LyahPeriod = z.infer<typeof LyahPeriodSchema>;

const count = z.number().int().nonnegative();
const at = z.iso.datetime({ offset: true });

/** One night of the chart: what she sold and what her AI cost, and whether the day's AI cap cut her. */
export const LyahNightSchema = z.strictObject({
  from: at,
  salesMinor: count,
  aiCostMinor: count,
  /** A conversation was handed to a human because the AI cap was reached (cause `budget`). */
  capHit: z.boolean(),
});
export type LyahNight = z.infer<typeof LyahNightSchema>;

/** One hour of the night in progress: what she sold, in euro cents. */
export const LyahSoldHourSchema = z.strictObject({ from: at, salesMinor: count });
export type LyahSoldHour = z.infer<typeof LyahSoldHourSchema>;

export const LyahCreatorLineSchema = z.strictObject({
  creatorId: CreatorIdSchema,
  name: z.string().min(1),
  conversations: count,
  salesMinor: count,
  aiCostMinor: count,
  salesPerAiEuro: z.number().nonnegative().nullable(),
  fansWaiting: count,
});
export type LyahCreatorLine = z.infer<typeof LyahCreatorLineSchema>;

/** What the AI and the people wrote over the period, compared per conversation. */
const SideSchema = z.strictObject({ conversations: count, salesMinor: count });

/** One hour of the last 24: AI calls, those that failed, those answered by the fallback model. */
export const LyahHourSchema = z.strictObject({ from: at, calls: count, failed: count, fallback: count });
export type LyahHour = z.infer<typeof LyahHourSchema>;

/** `GET /v1/lyah/overview?period=…`, the owner's alone. Money in euro cents. */
export const LyahOverviewSchema = z.strictObject({
  period: LyahPeriodSchema,
  /** The verdict, the lights and the totals over the period (the card « Lyah aujourd'hui » for one night). */
  summary: LyahTodaySchema,
  /** The last 14 nights (30 for `month`), oldest first, the night in progress last. */
  nights: z.array(LyahNightSchema).min(1),
  /** The night in progress hour by hour, from its start to now, oldest first; quiet hours at zero. */
  tonight: z.array(LyahSoldHourSchema).min(1),
  /** Why she handed conversations to a human over the period, most frequent first; causes never seen left out. */
  handoffs: z.array(z.strictObject({ cause: HandoffCauseSchema, count: count.min(1) })),
  /** One line per creator the owner runs, the most sold first. */
  creators: z.array(LyahCreatorLineSchema),
  team: z.strictObject({ ai: SideSchema, human: SideSchema }),
  /** The last 24 hours, one per hour, oldest first. */
  health: z.array(LyahHourSchema).length(24),
  /**
   * Who answers now the fans who wrote over the period (`responderOf`, audit des workflows point 8), counted per
   * conversation: `nobody` is the one to act on.
   */
  responders: z.strictObject({ lyah: count, lyah_proposes: count, chatter: count, nobody: count }),
});
export type LyahOverview = z.infer<typeof LyahOverviewSchema>;

export const LyahOverviewQuerySchema = z.strictObject({ period: LyahPeriodSchema.default('night') });

/**
 * Lyah face à l'équipe over a range the caller names (ADR 0194 § 2, item 6): the owner's weekly review reads its
 * Monday-to-Monday week, never the card's rolling nights. Counts and euro cents only; the dollars are converted at
 * the latest rate, the AI's cost at the budget's own rate, as the card counts them.
 */
export const LyahSideSchema = z.strictObject({
  /** Conversations where this side wrote at least once over the range: the fans it was active with. */
  conversations: count,
  /** Sales the platform's register gives this side's account over the range. */
  sales: count,
  salesEurMinor: count,
});
export type LyahSide = z.infer<typeof LyahSideSchema>;

export const LyahRangeCreatorSchema = z.strictObject({
  creatorId: CreatorIdSchema,
  ai: LyahSideSchema,
  human: LyahSideSchema,
  /** Her AI calls' exact cost over the range, every purpose. */
  aiCostEurMinor: count,
});
export type LyahRangeCreator = z.infer<typeof LyahRangeCreatorSchema>;

export const LyahRangeSchema = z.strictObject({
  from: at,
  to: at,
  creators: z.array(LyahRangeCreatorSchema),
  /** Some dollars could not be converted (no rate yet): the euros are short of them. */
  dollarsUnconverted: z.boolean(),
});
export type LyahRange = z.infer<typeof LyahRangeSchema>;
