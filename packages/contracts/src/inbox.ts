import { z } from 'zod';

/**
 * « À toi », the one inbox (ADR 0188): what waits on a person, one line per gesture, at one of three levels. The line
 * closes when its object is settled, never by a tick. Lot 1 keeps, on the server, the lines a person put aside
 * (« Plus tard »): the lines themselves are still read where the Dashboard read them.
 */

/** Red rings and holds the one neon button; amber is before tonight; grey waits for the morning summary. */
export const INBOX_LEVELS = ['urgent', 'today', 'later'] as const;
export const InboxLevelSchema = z.enum(INBOX_LEVELS);
export type InboxLevel = z.infer<typeof InboxLevelSchema>;

/** How far « Plus tard » may push a line (Charles, 06/12): beyond, the inbox becomes a graveyard. */
export const INBOX_SNOOZE_MAX_DAYS = 3;

/**
 * A line's key: its kind and its subject, stable across reads (`reports`, `invoice:<id>`, `fans-waiting`). Letters,
 * digits and `:-_.` only, so it never carries a word typed by someone.
 */
export const InboxLineKeySchema = z
  .string()
  .min(1)
  .max(160)
  .regex(/^[A-Za-z0-9:._-]+$/u);
export type InboxLineKey = z.infer<typeof InboxLineKeySchema>;

/** A line put aside by the reader, until when. */
export const InboxSnoozeSchema = z.object({
  key: InboxLineKeySchema,
  until: z.iso.datetime({ offset: true }),
});
export type InboxSnooze = z.infer<typeof InboxSnoozeSchema>;

export const InboxSnoozeListSchema = z.object({ snoozes: z.array(InboxSnoozeSchema) });
export type InboxSnoozeList = z.infer<typeof InboxSnoozeListSchema>;

export const PutInboxSnoozeBodySchema = z.object({ until: z.iso.datetime({ offset: true }) });
export type PutInboxSnoozeBody = z.infer<typeof PutInboxSnoozeBodySchema>;

/**
 * Why a « Plus tard » is refused: in the past, or further than the limit. Pure, so the screen and the server say the
 * same; `null` when it holds.
 */
export function snoozeRefusal(until: Date, now: Date): 'past' | 'too_far' | null {
  if (until.getTime() <= now.getTime()) return 'past';
  if (until.getTime() - now.getTime() > INBOX_SNOOZE_MAX_DAYS * 86_400_000) return 'too_far';
  return null;
}

/** A « Plus tard » in the past or beyond the limit: 422, said in French by the route. */
export const INBOX_SNOOZE_UNPROCESSABLE = 'inbox_snooze_unprocessable';

export const InboxSnoozeParamsSchema = z.strictObject({ key: InboxLineKeySchema });
