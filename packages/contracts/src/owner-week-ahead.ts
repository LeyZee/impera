import { z } from 'zod';

import { CreatorIdSchema } from './ids';

/**
 * « La semaine qui vient » of the owner's weekly review (ADR 0194 § 2, item 9): what can be seen coming, to plan, not
 * the alerts already received. Counts only, never a fan nor a member.
 */

/** One creator's créneaux of the week to come still to fill, as Équipe › Calendrier counts them (`slotsToFill`). */
export const WeekToFillCreatorSchema = z.strictObject({
  creatorId: CreatorIdSchema,
  /** Créneaux with at least one place to fill. */
  slots: z.number().int().nonnegative(),
  /** Places to fill on them: a créneau that wants two chatters and has none counts two. */
  places: z.number().int().nonnegative(),
  /** Minutes of those créneaux left with nobody on them. */
  openMinutes: z.number().int().nonnegative(),
});
export type WeekToFillCreator = z.infer<typeof WeekToFillCreatorSchema>;

export const WeekToFillSchema = z.strictObject({ creators: z.array(WeekToFillCreatorSchema) });
export type WeekToFill = z.infer<typeof WeekToFillSchema>;

/**
 * One creator's conversations where Lyah has no script left to open (ADR 0150 § 9) at the time read: the last of
 * `scripts_exhausted` and `script_started` is the first.
 */
export const ScriptsExhaustedSchema = z.strictObject({
  creators: z.array(
    z.strictObject({ creatorId: CreatorIdSchema, conversations: z.number().int().nonnegative() }),
  ),
});
export type ScriptsExhausted = z.infer<typeof ScriptsExhaustedSchema>;
