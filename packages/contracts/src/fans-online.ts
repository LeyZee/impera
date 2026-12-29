import { z } from 'zod';

import { CreatorIdSchema } from './ids';
import { CalendarDaySchema } from './team-members';

/**
 * « Ses fans en ligne » (« OK maquette », Charles, 26/12/2026): how many of her fans are online, by day of the week and
 * hour, on her clock. Counts only: who was there is never read further than the count, nor kept.
 */

/** The most weeks an average runs over: past it, what her fans did then says little of now. */
export const FANS_ONLINE_WEEKS_MAX = 4;

const HOURS_A_DAY = 24;
const DAYS_A_WEEK = 7;

export const FansOnlineDaySchema = z.strictObject({
  /** Online on average at each hour of that day; `null`, an hour never read, or always set apart after a Mass DM. */
  hours: z.array(z.number().int().nonnegative().nullable()).length(HOURS_A_DAY),
  /** Whether its strongest hour is about the same from one week to the next. */
  clear: z.boolean(),
});
export type FansOnlineDay = z.infer<typeof FansOnlineDaySchema>;

/** `GET /v1/creators/:creatorId/fans-online`: the owner's, and an active manager's who has her on his list. */
export const FansOnlineSchema = z.strictObject({
  creatorId: CreatorIdSchema,
  timeZone: z.string(),
  /** Her first day counted; `null` until the count has begun. */
  since: CalendarDaySchema.nullable(),
  /** While a whole week is not counted, the day it will be, if nothing stops; `null` once it is, or when it stopped. */
  answersOn: CalendarDaySchema.nullable(),
  /** The day of the last count, once it is a day old; `null` while it runs. */
  stoppedOn: CalendarDaySchema.nullable(),
  /** Whether the platform refused the agency key since the last count. */
  refused: z.boolean(),
  /** How many weeks the averages run over; 0 while a whole week is not counted. */
  weeks: z.number().int().min(0).max(FANS_ONLINE_WEEKS_MAX),
  /** Monday first; empty while `weeks` is 0. */
  days: z.union([z.array(FansOnlineDaySchema).length(DAYS_A_WEEK), z.array(FansOnlineDaySchema).length(0)]),
});
export type FansOnline = z.infer<typeof FansOnlineSchema>;
