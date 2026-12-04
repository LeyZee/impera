import { z } from 'zod';

/**
 * The texts the agency writes around a step's media in the script editor (ADR 0112 § 4 and § 9 bis), played by the
 * agent: the teaser before the media, the message just after it, and the one nudge of a paid step (« pas lu », « lu,
 * pas acheté »). Off by default, per creator: the owner turns it on in Créatrices › (elle) › Compte. Each delay is the
 * owner's (avenant du 27/11/2026, rule 8 bis): unset, that message never leaves. No duration of the method is written
 * in the repository; the bounds below are technical ones.
 */

/** The shortest useful delay: the connector reads his conversation about every 30 s (ADR 0112 § 9 bis). */
export const SCRIPT_TEXT_DELAY_MIN_SECONDS = 30;
/** A bound, not a rule: a message after the media never goes out past the hot session anyway (§ 9 bis). */
export const SCRIPT_TEXT_DELAY_MAX_SECONDS = 6 * 3_600;

const DelaySchema = z
  .number()
  .int()
  .min(SCRIPT_TEXT_DELAY_MIN_SECONDS)
  .max(SCRIPT_TEXT_DELAY_MAX_SECONDS)
  .nullable();

export const ScriptTextsSettingSchema = z.strictObject({
  /** The agent reads the agency's texts and each step's rhythm; off, it plays the script as before them. */
  enabled: z.boolean().default(false),
  /** Seconds after the step for « juste après »; `null`: never sent. */
  justAfterSeconds: DelaySchema.default(null),
  /** Seconds after a paid step he has not read for « pas lu »; `null`: never sent. */
  unreadSeconds: DelaySchema.default(null),
  /** Seconds after a paid step he read and did not buy for « lu, pas acheté »; `null`: never sent. */
  readNotBoughtSeconds: DelaySchema.default(null),
});
export type ScriptTextsSetting = z.infer<typeof ScriptTextsSettingSchema>;

/** `GET` and `PUT /v1/creators/:id/script-texts` (the owner's alone): the switch and the three delays, whole. */
export const ScriptTextsBodySchema = z.strictObject({
  enabled: z.boolean(),
  justAfterSeconds: DelaySchema,
  unreadSeconds: DelaySchema,
  readNotBoughtSeconds: DelaySchema,
});
export type ScriptTextsBody = z.infer<typeof ScriptTextsBodySchema>;

/** Which message after the media a job writes (ADR 0112 § 9 bis): « juste après », or the one nudge of a paid step. */
export const SCRIPT_AFTER_MEDIA_TRIGGERS = ['just_after', 'nudge'] as const;
export const ScriptAfterMediaTriggerSchema = z.enum(SCRIPT_AFTER_MEDIA_TRIGGERS);
export type ScriptAfterMediaTrigger = z.infer<typeof ScriptAfterMediaTriggerSchema>;
