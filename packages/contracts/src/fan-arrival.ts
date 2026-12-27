import { z } from 'zod';

import { CreatorIdSchema } from './ids';
import { CalendarDaySchema } from './team-members';

/**
 * « L'arrivée d'un fan » (Charles, 24/12/2026): what a new subscriber receives, in order, and how many write back.
 * Impera sends none of it: the agency pastes each text in the platform by hand and says so here, which dates a trial.
 */

/** Where a text sits on his way in: her profile's line, the openers he may tap, her welcome's messages in order. */
export const ArrivalSlotSchema = z.enum(['profile', 'openers', 'welcome_1', 'welcome_2', 'welcome_3']);
export type ArrivalSlot = z.infer<typeof ArrivalSlotSchema>;

export const ArrivalMediaSchema = z.enum(['none', 'photo', 'video', 'voice']);
export type ArrivalMedia = z.infer<typeof ArrivalMediaSchema>;

/** Technical bounds of the form, none of them the agency's. */
export const ARRIVAL_TEXT_MAX = 1000;
export const ARRIVAL_OPENERS_MAX = 5;
export const ARRIVAL_MEDIA_SECONDS_MAX = 600;
/** The platform sends a welcome message within a day of the subscription. */
export const ARRIVAL_DELAY_SECONDS_MAX = 86_400;

/**
 * Words of hers beside `%NAME%`, which stands for any short name: a text without them would read any short message
 * written by hand as her welcome (Sécurité, #1371).
 */
const saysSomething = (text: string): boolean => /[\p{L}\p{N}]/u.test(text.replaceAll('%NAME%', ''));

const content = {
  slot: ArrivalSlotSchema,
  /** Her words: one text, several for the openers; none, a second or third message taken out. */
  texts: z.array(z.string().trim().min(1).max(ARRIVAL_TEXT_MAX)).max(ARRIVAL_OPENERS_MAX),
  media: ArrivalMediaSchema,
  mediaSeconds: z.number().int().min(1).max(ARRIVAL_MEDIA_SECONDS_MAX).nullable(),
  /** How long after he subscribes, for a welcome message. */
  delaySeconds: z.number().int().min(0).max(ARRIVAL_DELAY_SECONDS_MAX).nullable(),
};

/** `POST /v1/creators/:creatorId/arrival/texts` → 201 `FanArrival`: a new version, pasted in the platform or not yet. */
export const NewArrivalTextBodySchema = z
  .strictObject({
    /** Chosen by the client: a replay writes nothing twice. */
    id: z.uuid(),
    ...content,
    /** « C'est collé »: the platform sends it from now on. */
    pasted: z.boolean(),
  })
  .refine((b) => b.texts.every(saysSomething), {
    message: 'Écris des mots, pas seulement son prénom',
    path: ['texts'],
  })
  .refine((b) => b.slot === 'openers' || b.texts.length <= 1, {
    message: 'Un seul texte par message',
    path: ['texts'],
  })
  .refine((b) => b.texts.length > 0 || b.slot === 'welcome_2' || b.slot === 'welcome_3', {
    message: 'Écris un texte',
    path: ['texts'],
  })
  .refine((b) => b.slot.startsWith('welcome_') || (b.media === 'none' && b.delaySeconds === null), {
    message: 'Un média et un délai vont avec un message de bienvenue seulement',
    path: ['media'],
  })
  .refine((b) => b.mediaSeconds === null || b.media === 'video' || b.media === 'voice', {
    message: 'Une durée va avec une vidéo ou un vocal',
    path: ['mediaSeconds'],
  });
export type NewArrivalTextBody = z.infer<typeof NewArrivalTextBodySchema>;

export const ArrivalTextSchema = z.strictObject({
  id: z.uuid(),
  ...content,
  /** The instant it was said pasted, else written. */
  at: z.iso.datetime(),
});
export type ArrivalText = z.infer<typeof ArrivalTextSchema>;

/** What Impera itself last read on the platform, for the openers and the first welcome message. */
export const ArrivalSeenSchema = z.strictObject({
  texts: z.array(z.string()),
  delaySeconds: z.number().int().positive().nullable(),
  at: z.iso.datetime(),
});
export type ArrivalSeen = z.infer<typeof ArrivalSeenSchema>;

export const ArrivalSlotViewSchema = z.strictObject({
  slot: ArrivalSlotSchema,
  /** What the platform sends, by what the agency said; `null`, never told here. */
  inPlace: ArrivalTextSchema.nullable(),
  /** Written since, waiting to be pasted. */
  toPaste: ArrivalTextSchema.nullable(),
  /** `null`, a slot the platform does not give, or nothing read yet. */
  seen: ArrivalSeenSchema.nullable(),
});
export type ArrivalSlotView = z.infer<typeof ArrivalSlotViewSchema>;

const count = z.number().int().nonnegative();

/** New subscribers of some days, each one given the full delay to write. `wrote + touched + silent` is `arrived`. */
export const ArrivalRateSchema = z.strictObject({
  from: CalendarDaySchema,
  to: CalendarDaySchema,
  /** The platform's own count when it has every day, else the fans Impera saw arrive. */
  arrived: count,
  /** Whether `arrived` is the platform's count. */
  official: z.boolean(),
  /** Wrote words of his own in time. */
  wrote: count,
  /** Tapped a ready-made opener, then nothing of his own in time. */
  touched: count,
  /** Among `touched`, those somebody answered in time (an automation is nobody). */
  touchedAnswered: count,
  silent: count,
  /** After which message those who wrote did. */
  wroteAfter: z.strictObject({ openers: count, welcome_1: count, welcome_2: count, welcome_3: count }),
});
export type ArrivalRate = z.infer<typeof ArrivalRateSchema>;

export const ArrivalVerdictSchema = z.enum(['better', 'worse', 'unclear']);
export type ArrivalVerdict = z.infer<typeof ArrivalVerdictSchema>;

export const ArrivalTrialSchema = z.strictObject({
  changed: ArrivalSlotSchema,
  /** The media of her welcome's messages, in order, before and since. */
  mediaBefore: z.array(ArrivalMediaSchema),
  mediaAfter: z.array(ArrivalMediaSchema),
  /** `null`, no day before it to compare with. */
  before: ArrivalRateSchema.nullable(),
  /** `null` until its first day is complete. */
  after: ArrivalRateSchema.nullable(),
  lastDay: CalendarDaySchema,
  /** The day the last subscribers of the trial have had their full delay. */
  answerOn: CalendarDaySchema,
  /** `null` while it runs. */
  verdict: ArrivalVerdictSchema.nullable(),
});
export type ArrivalTrial = z.infer<typeof ArrivalTrialSchema>;

/** `GET /v1/creators/:creatorId/arrival` */
export const FanArrivalSchema = z.strictObject({
  creatorId: CreatorIdSchema,
  /** The hours a new subscriber has to write. */
  hours: z.number().int().positive(),
  /** The trial's days, else the last complete ones; `null`, no complete day yet. */
  rate: ArrivalRateSchema.nullable(),
  trial: ArrivalTrialSchema.nullable(),
  slots: z.array(ArrivalSlotViewSchema),
});
export type FanArrival = z.infer<typeof FanArrivalSchema>;

/** One message of her welcome as she rereads it: the latest version, pasted or about to be. */
export const HerArrivalMessageSchema = z.strictObject({
  id: z.uuid(),
  slot: ArrivalSlotSchema,
  text: z.string().min(1),
  media: ArrivalMediaSchema,
  mediaSeconds: z.number().int().positive().nullable(),
  delaySeconds: z.number().int().nonnegative().nullable(),
  /** She said she reread these very words. */
  read: z.boolean(),
  /** Said pasted: what it goes with is there too. */
  inPlace: z.boolean(),
  /** Since when it stands as it is, pasted or waiting to be: what she sent before says nothing of it. */
  since: z.iso.datetime(),
});
export type HerArrivalMessage = z.infer<typeof HerArrivalMessageSchema>;

/** `GET /v1/creator-space/arrival` (her): what each new subscriber receives in her name, never a figure. */
export const HerArrivalSchema = z.strictObject({ messages: z.array(HerArrivalMessageSchema) });
export type HerArrival = z.infer<typeof HerArrivalSchema>;

/** `POST /v1/creator-space/arrival/read` → 200 `HerArrival`: the versions she had before her eyes. */
export const ReadArrivalBodySchema = z.strictObject({ ids: z.array(z.uuid()).min(1).max(3) });
export type ReadArrivalBody = z.infer<typeof ReadArrivalBodySchema>;
