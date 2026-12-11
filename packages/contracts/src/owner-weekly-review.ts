import { z } from 'zod';

import { TeamMemberIdSchema } from './ids';

/*
 * Le bilan de la semaine du propriétaire (ADR 0194): what its parts read, counted by the code. Counts and amounts
 * only, never a fan, an extract nor a Reveal member's name.
 */

const count = z.number().int().nonnegative();

/**
 * One chatter's shifts of the week (ADR 0194 § 2, item 7): those over by the time read, not cancelled. Late: taken
 * (« Je prends mon poste ») after its start; missed: never taken. Compared to himself, never ranked.
 */
export const WeekMemberShiftsSchema = z.strictObject({
  memberId: TeamMemberIdSchema,
  shifts: count,
  /** Minutes on shift inside the week, from its start to its end or the minute it was stopped. */
  minutes: count,
  late: count,
  /** Whole minutes after their start, the late shifts together. */
  lateMinutes: count,
  missed: count,
});
export type WeekMemberShifts = z.infer<typeof WeekMemberShiftsSchema>;

export const WeekShiftsSchema = z.strictObject({ members: z.array(WeekMemberShiftsSchema) });
export type WeekShifts = z.infer<typeof WeekShiftsSchema>;
