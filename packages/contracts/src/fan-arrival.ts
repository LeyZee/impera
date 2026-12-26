import { z } from 'zod';

import { BlurhashSchema } from './connector';
import { ConversationIdSchema, CreatorIdSchema, FanIdSchema } from './ids';
import { CalendarDaySchema } from './team-members';

/**
 * « L'arrivée d'un fan » (Charles, 24/12/2026): what a new subscriber receives, in order, and how many write back.
 * Impera sends none of it: the agency pastes each text in the platform by hand and says so here, which dates a trial.
 * Her welcome's messages alone may be put in the platform from here, with the agency's key (ADR 0214): the platform
 * still sends them.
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
/** The platform sends a welcome message within a day of the subscription, or of the message before it. */
export const ARRIVAL_DELAY_SECONDS_MAX = 86_400;
/** The least the platform waits between two welcome messages; the first one may leave at once. */
export const ARRIVAL_NEXT_DELAY_SECONDS_MIN = 15;
/** The platform's id of a media of her vault. */
const MediaRefSchema = z.string().min(1).max(200);
/** The platform takes several media on one message; the form gives one, a chain written there may hold more. */
const MediaRefsSchema = z.array(MediaRefSchema).max(30);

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
  /** Which media of her vault; none beside a `media`, nobody chose it here (pasted by hand). */
  mediaRefs: MediaRefsSchema,
  /** How long after he subscribes, for a first welcome message; after the message before it, for the next ones. */
  delaySeconds: z.number().int().min(0).max(ARRIVAL_DELAY_SECONDS_MAX).nullable(),
};

/** `POST /v1/creators/:creatorId/arrival/texts` → 201 `FanArrival`: a new version, pasted in the platform or not yet. */
export const NewArrivalTextBodySchema = z
  .strictObject({
    /** Chosen by the client: a replay writes nothing twice. */
    id: z.uuid(),
    ...content,
    mediaRefs: MediaRefsSchema.default([]),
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
  })
  .refine((b) => b.mediaRefs.length === 0 || b.media !== 'none', {
    message: 'Un média du coffre a une sorte',
    path: ['mediaRefs'],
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

/** One message of the chain the platform sends, by the slot it stands in here. */
export const WelcomeSlotSchema = z.enum(['welcome_1', 'welcome_2', 'welcome_3']);
export type WelcomeSlot = z.infer<typeof WelcomeSlotSchema>;

export const WelcomeStepSchema = z.strictObject({
  slot: WelcomeSlotSchema,
  text: z.string(),
  delaySeconds: z.number().int().nonnegative().nullable(),
  media: z
    .strictObject({
      /** Empty, told by hand: nobody said which media of her vault it is. */
      refs: MediaRefsSchema,
      /** `null`, a media her synchronised vault does not have. */
      kind: ArrivalMediaSchema.exclude(['none']).nullable(),
      seconds: z.number().int().nonnegative().nullable(),
    })
    .nullable(),
});
export type WelcomeStep = z.infer<typeof WelcomeStepSchema>;

/** Why a message cannot be put in place as it is written. */
export const WelcomeProblemSchema = z.strictObject({
  slot: WelcomeSlotSchema,
  reason: z.enum([
    'delay_missing',
    'delay_too_short',
    /** Said to go with a media, none chosen in her vault. */
    'media_missing',
    /** No longer in her vault. */
    'media_gone',
    /** Sold, priced or in a script: it would leave for free. */
    'media_for_sale',
  ]),
});
export type WelcomeProblem = z.infer<typeof WelcomeProblemSchema>;

/**
 * `off`, the server writes nothing at the platform; `not_linked`, the key knows no account of hers; `no_access`, no key
 * or one without « Message de bienvenue »: in the three, the texts are pasted by hand. `silent`, the platform did not
 * answer this time.
 */
export const WelcomeAccessSchema = z.enum(['off', 'not_linked', 'no_access', 'silent', 'ready']);
export type WelcomeAccess = z.infer<typeof WelcomeAccessSchema>;

/** `GET /v1/creators/:creatorId/arrival/welcome`: her welcome read at the platform now, beside what is written here. */
export const WelcomeAtPlatformSchema = z.strictObject({
  creatorId: CreatorIdSchema,
  access: WelcomeAccessSchema,
  /** The owner alone puts it in place. */
  mayPut: z.boolean(),
  /** What the platform sends, as last read; `null`, never read. */
  current: z.array(WelcomeStepSchema).max(3).nullable(),
  readAt: z.iso.datetime().nullable(),
  /** What Impera holds in place there; differs from `current` when somebody changed it at the platform. */
  told: z.array(WelcomeStepSchema).max(3),
  changedThere: z.boolean(),
  /** What would be put in place now: `told` with what was written since. */
  next: z.array(WelcomeStepSchema).max(3),
  problems: z.array(WelcomeProblemSchema),
  /** A chain was asked and nobody could read yet whether it is in place. */
  checking: z.boolean(),
  /** The last asked chain, refused by the platform, while `next` is still it: nothing changed for a subscriber. */
  refusal: z.enum(['text', 'other']).nullable(),
  /** Stopped from here, and still. */
  cut: z.boolean(),
  /** Since when the chain in place is, when it was put from here. */
  since: z.iso.datetime().nullable(),
  /** The chain in place before this one, to come back to; `null`, there was none. */
  before: z
    .strictObject({
      steps: z.array(WelcomeStepSchema).min(1).max(3),
      from: z.iso.datetime().nullable(),
      to: z.iso.datetime(),
    })
    .nullable(),
});
export type WelcomeAtPlatform = z.infer<typeof WelcomeAtPlatformSchema>;

/**
 * What the owner asks: `put` what is written here, `restore` what Impera holds in place over a change made there, go
 * back to the chain `before`, `cut` it, or `keep` the platform's own (nothing is written there).
 */
export const WelcomeGestureSchema = z.enum(['put', 'restore', 'before', 'cut', 'keep']);
export type WelcomeGesture = z.infer<typeof WelcomeGestureSchema>;

/** `POST /v1/creators/:creatorId/arrival/welcome` → `WelcomeAnswer`. */
export const WelcomeGestureBodySchema = z.strictObject({
  /** Chosen by the client: the same gesture again is not a second one. */
  id: z.uuid(),
  gesture: WelcomeGestureSchema,
  /** The two chains the person had before their eyes: another one now, and nothing is written. */
  current: z.array(WelcomeStepSchema).max(3),
  target: z.array(WelcomeStepSchema).max(3),
});
export type WelcomeGestureBody = z.infer<typeof WelcomeGestureBodySchema>;

export const WelcomeAnswerSchema = z.strictObject({
  outcome: z.enum([
    /** Read again there after the writing: it is what was asked. */
    'done',
    /** Something moved since the page was read, there or here: nothing written. */
    'moved',
    /** Another gesture is still being checked: nothing written. */
    'busy',
    'refused',
    /** A message of that chain cannot leave: its media is sold now, or left her vault. Nothing written. */
    'blocked',
    /** Asked too much of the platform, or it does not answer: nothing written. */
    'later',
    /** Asked, its answer lost: read again until it is known. */
    'checking',
  ]),
  welcome: WelcomeAtPlatformSchema,
});
export type WelcomeAnswer = z.infer<typeof WelcomeAnswerSchema>;

/** `GET /v1/creators/:creatorId/arrival/media`: her vault's media that may leave for free, the newest first. */
export const WelcomeMediaSchema = z.strictObject({
  media: z.array(
    z.strictObject({
      ref: MediaRefSchema,
      kind: ArrivalMediaSchema.exclude(['none']),
      seconds: z.number().int().nonnegative().nullable(),
      uploadedAt: z.iso.datetime({ offset: true }),
      folder: z.string().nullable(),
      /** The platform's blurred preview: a few colours, never the image. */
      blurhash: BlurhashSchema.nullable(),
    }),
  ),
});
export type WelcomeMedia = z.infer<typeof WelcomeMediaSchema>;

/** A subscriber of now who never wrote nor tapped an opener, his welcome over (« Jamais écrit », ADR 0214). */
export const SilentFanSchema = z.strictObject({
  fanId: FanIdSchema,
  conversationId: ConversationIdSchema,
  creatorId: CreatorIdSchema,
  displayName: z.string(),
  subscribedAt: z.iso.datetime(),
  /** The last time somebody wrote to him; an automatic message or a Mass DM is nobody's. `null`, never. */
  contactedAt: z.iso.datetime().nullable(),
  /** Who said he takes care of him, and is still at it. */
  heldBy: z
    .strictObject({ you: z.boolean(), name: z.string().nullable(), since: z.iso.datetime() })
    .nullable(),
});
export type SilentFan = z.infer<typeof SilentFanSchema>;

/** Arrived in the last seven days; before; already written to, without an answer. */
export const SilentGroupSchema = z.enum(['recent', 'older', 'contacted']);
export type SilentGroup = z.infer<typeof SilentGroupSchema>;

export const SILENT_GROUP_PAGE = 20;
const SILENT_GROUP_MAX = 1000;
const shown = z.coerce.number().int().min(0).max(SILENT_GROUP_MAX).default(SILENT_GROUP_PAGE);

/** `GET /v1/fans/silent`: how many lines of each group; without `creatorId`, every creator the reader follows. */
export const SilentFansQuerySchema = z.strictObject({
  creatorId: CreatorIdSchema.optional(),
  q: z.string().trim().max(100).optional(),
  recent: shown,
  older: shown,
  contacted: shown,
});
export type SilentFansQuery = z.infer<typeof SilentFansQuerySchema>;

export const SilentFansSchema = z.strictObject({
  creators: z.array(
    z.strictObject({
      creatorId: CreatorIdSchema,
      /** `never`, her subscribers were never read; `stale`, not since hours: neither gives a number. */
      read: z.enum(['ok', 'never', 'stale']),
      /** Subscribers whose conversation Impera has not read, or not from its start: nothing is said of them. */
      unknown: count,
    }),
  ),
  /** Every group in full, whatever the lines asked. */
  counts: z.strictObject({ recent: count, older: count, contacted: count }),
  /** The latest subscriber first in each. */
  recent: z.array(SilentFanSchema),
  older: z.array(SilentFanSchema),
  contacted: z.array(SilentFanSchema),
});
export type SilentFans = z.infer<typeof SilentFansSchema>;
