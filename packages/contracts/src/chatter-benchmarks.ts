import { z } from 'zod';

import { CreatorIdSchema, TeamMemberIdSchema } from './ids';
import { CurrencySchema } from './money';

/**
 * A chatter's benchmarks (« repères », method § 10.18-32, ADR 0170 § 41): figures the code computes over a period for
 * one chatter on one creator, without any call to the model. Each is compared with the same chatter's previous period,
 * never with another chatter (§ 10). Under the coverage the owner sets, the review is « partiel » (§ 44): the delays and
 * the omissions are then left uncounted, so a hole in the sync never looks like a good week.
 *
 * The thresholds (the hours of the time bands, when a fan counts as engaged, how many top payers, the coverage) are
 * the agency's method, never written here (rule 8 bis): the owner sets them. Until he does, nothing is computed.
 */

/** The four time bands of the method, in the order of the day (method § 10.18-32). */
export const TimeBandSchema = z.enum(['night', 'morning', 'afternoon', 'evening']);
export type TimeBand = z.infer<typeof TimeBandSchema>;
export const TIME_BANDS = TimeBandSchema.options;

const HourSchema = z.number().int().min(0).max(23);

/** A share in whole percents, as the owner types it. */
export const BenchmarkPercentSchema = z.number().int().min(0).max(100);

/** Technical bounds only: what a screen can show, not the method. */
export const BENCHMARK_TOP_PAYERS_MAX = 20;
export const BENCHMARK_ENGAGED_MESSAGES_MAX = 500;

/** The owner's settings for the benchmarks (none of them is a default of the code). */
export const BenchmarkSettingsSchema = z
  .strictObject({
    /** The local hour each band starts at; a band lasts until the next one starts, round the clock. */
    bandStarts: z.strictObject({
      night: HourSchema,
      morning: HourSchema,
      afternoon: HourSchema,
      evening: HourSchema,
    }),
    /** How many messages a fan writes on the chatter's watch, over the period, to count as engaged. */
    engagedMinFanMessages: z.number().int().min(1).max(BENCHMARK_ENGAGED_MESSAGES_MAX),
    /** How many of his biggest payers the concentration adds up. */
    topPayers: z.number().int().min(1).max(BENCHMARK_TOP_PAYERS_MAX),
    /** Under this coverage, the review is « partiel ». */
    coverageMinPercent: BenchmarkPercentSchema,
  })
  .refine((s) => new Set(Object.values(s.bandStarts)).size === TIME_BANDS.length, {
    message: 'Chaque tranche horaire commence à une heure différente.',
    path: ['bandStarts'],
  })
  .refine((s) => bandsInDayOrder(s.bandStarts), {
    message: 'Les tranches se suivent dans l’ordre : nuit, matin, après-midi, soir.',
    path: ['bandStarts'],
  });
export type BenchmarkSettings = z.infer<typeof BenchmarkSettingsSchema>;

/** Whether the four starts follow night, morning, afternoon, evening round the clock (one wrap at most). */
function bandsInDayOrder(starts: Readonly<Record<TimeBand, number>>): boolean {
  const hours = TIME_BANDS.map((band) => starts[band]);
  let wraps = 0;
  for (let i = 0; i < hours.length; i += 1) {
    const next = hours[(i + 1) % hours.length];
    const here = hours[i];
    if (next !== undefined && here !== undefined && next < here) wraps += 1;
  }
  return wraps === 1;
}

/** The band a local hour falls in: the band whose start is the latest at or before it, round the clock. */
export function timeBandOf(hour: number, starts: Readonly<Record<TimeBand, number>>): TimeBand {
  let best: TimeBand = 'night';
  let bestGap = Number.POSITIVE_INFINITY;
  for (const band of TIME_BANDS) {
    const gap = (hour - starts[band] + 24) % 24;
    if (gap < bestGap) {
      bestGap = gap;
      best = band;
    }
  }
  return best;
}

/** A count out of a total; the share is null when the total is zero. */
export const BenchmarkRatioSchema = z.object({
  count: z.number().int().nonnegative(),
  total: z.number().int().nonnegative(),
  percent: BenchmarkPercentSchema.nullable(),
});
export type BenchmarkRatio = z.infer<typeof BenchmarkRatioSchema>;

/** The median delay of his first reply to a fan, in one band. */
export const BandDelaySchema = z.object({
  band: TimeBandSchema,
  replies: z.number().int().nonnegative(),
  medianSeconds: z.number().int().nonnegative().nullable(),
});
export type BandDelay = z.infer<typeof BandDelaySchema>;

export const RevenueConcentrationSchema = z.object({
  currency: CurrencySchema,
  totalMinor: z.number().int().nonnegative(),
  topMinor: z.number().int().nonnegative(),
  payers: z.number().int().nonnegative(),
  percent: BenchmarkPercentSchema.nullable(),
});
export type RevenueConcentration = z.infer<typeof RevenueConcentrationSchema>;

/** The share of the period's conversations and sales whose messages Impera has (§ 44). */
export const SyncCoverageSchema = z.object({
  conversations: BenchmarkRatioSchema,
  sales: BenchmarkRatioSchema,
  /** The lower of the two; null when the period holds nothing to cover. */
  percent: BenchmarkPercentSchema.nullable(),
  partial: z.boolean(),
});
export type SyncCoverage = z.infer<typeof SyncCoverageSchema>;

/**
 * The benchmarks of one period. A null figure is not computed: a partial period leaves the delays and the omissions
 * out, mixed currencies leave the concentration out, and the promises wait for their register (lot 5).
 */
export const ChatterBenchmarksSchema = z.object({
  coverage: SyncCoverageSchema,
  /** Engaged fans of his watch who got at least one offer from him. */
  solicited: BenchmarkRatioSchema.nullable(),
  delays: z.array(BandDelaySchema).nullable(),
  /** His conversations that end on a fan's message left without an answer. */
  unansweredEnds: BenchmarkRatioSchema.nullable(),
  concentration: RevenueConcentrationSchema.nullable(),
  newBuyers: z.number().int().nonnegative(),
  /** Contents he announced over the period and never sent. */
  unsentPromises: BenchmarkRatioSchema.nullable(),
});
export type ChatterBenchmarks = z.infer<typeof ChatterBenchmarksSchema>;

/** The benchmarks of a period beside his previous one (never another chatter's). */
export const ChatterBenchmarksViewSchema = z.object({
  creatorId: CreatorIdSchema,
  memberId: TeamMemberIdSchema,
  from: z.iso.datetime(),
  to: z.iso.datetime(),
  current: ChatterBenchmarksSchema,
  previous: ChatterBenchmarksSchema.nullable(),
});
export type ChatterBenchmarksView = z.infer<typeof ChatterBenchmarksViewSchema>;
