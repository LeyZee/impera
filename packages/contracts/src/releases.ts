import { z } from 'zod';

import { ContentDropIdSchema, CreatorIdSchema, ReleaseIdSchema } from './ids';
import { MinuteOfDaySchema } from './scheduling';

/*
 * A release (« sortie », ADR 0205): a session of hers that goes out on Reveal as a story, a post and a Mass DM. One
 * yes for the three, any of them may be set aside. Impera sends nothing: a person schedules each part in Reveal's own
 * tool, then says so here. « Scheduled » and « online » are what a person said, never what Impera checked.
 */

/** The parts of a release, in the order they go out. */
export const RELEASE_PARTS = ['story', 'post', 'mass_dm'] as const;
export const ReleasePartKindSchema = z.enum(RELEASE_PARTS);
export type ReleasePartKind = z.infer<typeof ReleasePartKindSchema>;

/**
 * Who the release is for (ADR 0205 § 5). `fans`: the post for her subscribers, the Mass DM to subscribers past and
 * present. `everyone`: a public post, and a trial Mass DM to visitors who never subscribed. The story is always public.
 */
export const RELEASE_AUDIENCES = ['fans', 'everyone'] as const;
export const ReleaseAudienceSchema = z.enum(RELEASE_AUDIENCES);
export type ReleaseAudience = z.infer<typeof ReleaseAudienceSchema>;

/**
 * Where a part stands. `to_review`: nobody said yes yet; `set_aside`: left out by the agency; `approved`: to schedule
 * by hand; `scheduled`, `online`, `not_online`: what a person said of it; `removal_due`: it must be deleted in Reveal;
 * `removed`: out of the release, deleted by hand if it had been scheduled.
 */
export const RELEASE_PART_STATES = [
  'to_review',
  'set_aside',
  'approved',
  'scheduled',
  'online',
  'not_online',
  'removal_due',
  'removed',
] as const;
export const ReleasePartStateSchema = z.enum(RELEASE_PART_STATES);
export type ReleasePartState = z.infer<typeof ReleasePartStateSchema>;

/**
 * Why a part must be deleted, or was: she took it back, the post it announces did not go out, or the agency took its
 * session out of her drops.
 */
export const RELEASE_REMOVAL_REASONS = ['withdrawn', 'post_not_online', 'media_gone'] as const;
export const ReleaseRemovalReasonSchema = z.enum(RELEASE_REMOVAL_REASONS);
export type ReleaseRemovalReason = z.infer<typeof ReleaseRemovalReasonSchema>;

/** The most characters a part's text holds, and the sentence Lyah reads of the release. */
export const RELEASE_TEXT_MAX = 500;
export const ReleaseTextSchema = z.string().trim().min(1).max(RELEASE_TEXT_MAX);
export const RELEASE_TITLE_MAX = 60;
export const RELEASE_CONTEXT_MAX = 400;

/** What a part goes out with: her drop, whole when `fileId` is null. */
export const ReleaseMediaSchema = z.strictObject({
  dropId: ContentDropIdSchema,
  fileId: z.uuid().nullable(),
});
export type ReleaseMedia = z.infer<typeof ReleaseMediaSchema>;

const partShape = {
  kind: ReleasePartKindSchema,
  at: z.iso.datetime(),
  text: ReleaseTextSchema,
  media: ReleaseMediaSchema,
};

const readPart = {
  ...partShape,
  state: ReleasePartStateSchema,
  /** Its hour passed and nobody said whether it is online (ADR 0205 § 2). */
  unconfirmed: z.boolean(),
  removalReason: ReleaseRemovalReasonSchema.nullable(),
  /** Said online before it had to be deleted: it is out there now, not merely about to go. */
  wasOnline: z.boolean(),
  /** She took it back while it was in Reveal, and a person said it is deleted there. */
  deletedInReveal: z.boolean(),
  /** Her own words for it, waiting for the agency; null otherwise. */
  herWords: ReleaseTextSchema.nullable(),
};

/** A part as the agency reads it. */
export const ReleasePartSchema = z.strictObject({
  ...readPart,
  /** Who last said where it stands in Reveal; null while nobody did. */
  said: z.strictObject({ byName: z.string().min(1), byYou: z.boolean(), at: z.iso.datetime() }).nullable(),
});
export type ReleasePart = z.infer<typeof ReleasePartSchema>;

export const ReleaseSchema = z.strictObject({
  id: ReleaseIdSchema,
  creatorId: CreatorIdSchema,
  creatorName: z.string().min(1),
  /** What the screens call it: « la robe rouge ». */
  title: z.string().trim().min(1).max(RELEASE_TITLE_MAX),
  audience: ReleaseAudienceSchema,
  /** Her calendar day of departure. */
  day: z.iso.date(),
  /** What Lyah may say of it, once a part is online. */
  context: z.string().trim().min(1).max(RELEASE_CONTEXT_MAX),
  /** One to three parts, in the order of `RELEASE_PARTS`. */
  parts: z.array(ReleasePartSchema).min(1).max(RELEASE_PARTS.length),
});
export type Release = z.infer<typeof ReleaseSchema>;

/** `GET /v1/releases`: the agency's, over the creators in the reader's reach, the one that asks a gesture first on top. */
export const ReleasesSchema = z.strictObject({ releases: z.array(ReleaseSchema) });
export type Releases = z.infer<typeof ReleasesSchema>;

/** A part as she reads it: what the agency says of it, never who. */
export const HerReleasePartSchema = z.strictObject(readPart);
export type HerReleasePart = z.infer<typeof HerReleasePartSchema>;

/** Hers (`GET /v1/creator-space/releases`): nothing of what Lyah is told. */
export const HerReleaseSchema = z.strictObject({
  id: ReleaseIdSchema,
  title: ReleaseSchema.shape.title,
  audience: ReleaseAudienceSchema,
  day: z.iso.date(),
  parts: z.array(HerReleasePartSchema).min(1).max(RELEASE_PARTS.length),
});
export type HerRelease = z.infer<typeof HerReleaseSchema>;
export const HerReleasesSchema = z.strictObject({ releases: z.array(HerReleaseSchema) });
export type HerReleases = z.infer<typeof HerReleasesSchema>;

export const ReleaseParamsSchema = z.strictObject({ creatorId: CreatorIdSchema, id: ReleaseIdSchema });
export const ReleasePartParamsSchema = z.strictObject({
  creatorId: CreatorIdSchema,
  id: ReleaseIdSchema,
  part: ReleasePartKindSchema,
});
export const HerReleasePartParamsSchema = z.strictObject({
  id: ReleaseIdSchema,
  part: ReleasePartKindSchema,
});

/** `POST /v1/creators/:creatorId/releases/:id/approve`: the parts that go out; the others are set aside, all of them when none is named. */
export const ApproveReleaseBodySchema = z.strictObject({
  parts: z
    .array(ReleasePartKindSchema)
    .max(RELEASE_PARTS.length)
    .refine((parts) => new Set(parts).size === parts.length, { message: 'each part once' }),
});
export type ApproveReleaseBody = z.infer<typeof ApproveReleaseBodySchema>;

/** `PATCH /v1/creators/:creatorId/releases/:id`: what Lyah may say of it. */
export const EditReleaseBodySchema = z.strictObject({
  context: z.string().trim().min(1).max(RELEASE_CONTEXT_MAX),
});
export type EditReleaseBody = z.infer<typeof EditReleaseBodySchema>;

/** `PATCH …/parts/:part`: its text, its hour, or both. A text written also answers her own words. */
export const EditReleasePartBodySchema = z
  .strictObject({ text: ReleaseTextSchema.optional(), at: z.iso.datetime().optional() })
  .refine((body) => body.text !== undefined || body.at !== undefined, { message: 'a text or an hour' });
export type EditReleasePartBody = z.infer<typeof EditReleasePartBodySchema>;

/**
 * `POST …/parts/:part/say`: what a person did or saw in Reveal. `scheduled`: programmed there; `online`,
 * `not_online`: seen, or not, once its hour passed; `removed`: deleted there.
 */
export const RELEASE_SAYINGS = ['scheduled', 'online', 'not_online', 'removed'] as const;
export const ReleaseSayingSchema = z.enum(RELEASE_SAYINGS);
export type ReleaseSaying = z.infer<typeof ReleaseSayingSchema>;
export const SayReleasePartBodySchema = z.strictObject({ said: ReleaseSayingSchema });
export type SayReleasePartBody = z.infer<typeof SayReleasePartBodySchema>;

/** `POST /v1/creator-space/releases/:id/parts/:part/words`: how she would say it. */
export const HerWordsBodySchema = z.strictObject({ text: ReleaseTextSchema });
export type HerWordsBody = z.infer<typeof HerWordsBodySchema>;

/** What the code that prepares a release gives (ADR 0205 § 1); prepared twice from one drop, it is written once. */
export const NewReleaseSchema = z
  .strictObject({
    creatorId: CreatorIdSchema,
    /** The drop it comes from: one release per drop. */
    sourceDropId: ContentDropIdSchema,
    title: z.string().trim().min(1).max(RELEASE_TITLE_MAX),
    audience: ReleaseAudienceSchema,
    day: z.iso.date(),
    context: z.string().trim().min(1).max(RELEASE_CONTEXT_MAX),
    parts: z.array(z.strictObject(partShape)).min(1).max(RELEASE_PARTS.length),
  })
  .refine((release) => new Set(release.parts.map((part) => part.kind)).size === release.parts.length, {
    message: 'each part once',
  });
export type NewRelease = z.infer<typeof NewReleaseSchema>;

/** The bounds of what the owner may type, never the values themselves. */
export const RELEASE_REVIEW_DAYS_MAX = 14;
export const RELEASE_QUIET_DAYS_MAX = 365;

/**
 * When Impera prepares her releases (ADR 0205 § 7), entered by the owner: the days of the week one may go out, Monday
 * 1 to Sunday 7, and the hour of each part on her clock. No day: nothing is prepared. The rhythm and the hours are the
 * agency's, never values of the code.
 */
export const ReleaseSettingsSchema = z
  .strictObject({
    days: z
      .array(z.number().int().min(1).max(7))
      .max(7)
      .refine((days) => new Set(days).size === days.length, { message: 'each day once' }),
    storyMinute: MinuteOfDaySchema,
    postMinute: MinuteOfDaySchema,
    massDmMinute: MinuteOfDaySchema,
    /** How many days after it goes out a release is reviewed (§ 8); `null`: no review. */
    reviewDays: z.number().int().min(1).max(RELEASE_REVIEW_DAYS_MAX).nullable(),
    /** After how many days without writing a fan « had gone quiet »; `null`: the review does not say it. */
    quietDays: z.number().int().min(1).max(RELEASE_QUIET_DAYS_MAX).nullable(),
  })
  .refine((settings) => settings.massDmMinute > settings.postMinute, {
    message: 'Le Mass DM part après le post qu’il annonce',
    path: ['massDmMinute'],
  });
export type ReleaseSettings = z.infer<typeof ReleaseSettingsSchema>;

/**
 * What a day chosen by the owner still lacks for its release to be prepared; `null`: a session is ready for it.
 * `session_asked`: none is ready, and one is already asked of her for before that day.
 */
export const RELEASE_DAY_LACKS = ['session', 'session_asked', 'persona'] as const;
export type ReleaseDayLack = (typeof RELEASE_DAY_LACKS)[number];

/** One creator's days as the screens read them (ADR 0205 § 7). */
export const ReleaseDaysSchema = z.strictObject({
  creatorId: CreatorIdSchema,
  creatorName: z.string().min(1),
  timeZone: z.string().min(1),
  /** `null` until the owner enters them. */
  settings: ReleaseSettingsSchema.nullable(),
  /** The next day chosen that has no release yet; `null` when no day is chosen, or when every one has its release. */
  next: z.strictObject({ day: z.iso.date(), lacks: z.enum(RELEASE_DAY_LACKS).nullable() }).nullable(),
  /** A release of hers is already prepared for today or later: it keeps its hours whatever is saved now. */
  prepared: z.boolean(),
});
export type ReleaseDays = z.infer<typeof ReleaseDaysSchema>;

/** `GET /v1/release-days`: the creators in the reader's reach, by name. */
export const ReleaseDaysListSchema = z.strictObject({ creators: z.array(ReleaseDaysSchema) });
export type ReleaseDaysList = z.infer<typeof ReleaseDaysListSchema>;

export const ReleaseSettingsParamsSchema = z.strictObject({ creatorId: CreatorIdSchema });

/**
 * What the model writes for one release (ADR 0205 § 7): how the screens call it, what Lyah may say of it, and the text
 * of each part asked, `null` for one not asked. Read again by the guards of the code.
 */
export const ReleaseTextsSchema = z.strictObject({
  title: z.string().trim().min(1).max(RELEASE_TITLE_MAX),
  context: z.string().trim().min(1).max(RELEASE_CONTEXT_MAX),
  story: ReleaseTextSchema.nullable(),
  post: ReleaseTextSchema,
  massDm: ReleaseTextSchema.nullable(),
});
export type ReleaseTexts = z.infer<typeof ReleaseTextsSchema>;

/**
 * Where what Impera programs at Reveal stands (ADR 0205, avenant du 26/12 au soir). `programming` is written before
 * Reveal is asked; `out`, `missing`: what Reveal showed after its hour; `removed`: taken back there.
 */
export const RELEASE_SENDING_STEPS = [
  'waiting',
  'programming',
  'accepted',
  'programmed',
  'out',
  'missing',
  'failed',
  'removed',
] as const;
export const ReleaseSendingStepSchema = z.enum(RELEASE_SENDING_STEPS);
export type ReleaseSendingStep = z.infer<typeof ReleaseSendingStepSchema>;

/** Why Impera gives a part back to a person. */
export const RELEASE_SENDING_FAILURES = [
  'unprogrammable',
  'text_refused',
  'key_refused',
  'refused',
  'too_late',
  'wrong_hour',
  'unconfirmed',
  /** No usable key, or her account is linked to no model of Reveal. */
  'not_linked',
  /** Its media are not all in her vault there, or may no longer go out. */
  'media_missing',
  'list_missing',
  'day_full',
  'removal_refused',
  'already_leaving',
] as const;
export const ReleaseSendingFailureSchema = z.enum(RELEASE_SENDING_FAILURES);
export type ReleaseSendingFailure = z.infer<typeof ReleaseSendingFailureSchema>;

/**
 * Where a photo or video on its way into her vault at Reveal stands (ADR 0205, « rangement »). `sending`: its bytes leave,
 * nothing shows in the vault yet; `adding` is written before Reveal is asked to add it; `kept`: it is there.
 */
export const RELEASE_SHELVING_STEPS = ['waiting', 'sending', 'adding', 'kept', 'failed'] as const;
export const ReleaseShelvingStepSchema = z.enum(RELEASE_SHELVING_STEPS);

/** Why a person puts it in the vault by hand. */
export const RELEASE_SHELVING_FAILURES = ['too_heavy', 'file_gone', 'refused', 'unconfirmed'] as const;
export const ReleaseShelvingFailureSchema = z.enum(RELEASE_SHELVING_FAILURES);
export type ReleaseShelvingFailure = z.infer<typeof ReleaseShelvingFailureSchema>;

/** The bound of what the owner may type, never the value itself: Reveal takes no more in a day. */
export const RELEASE_SENDINGS_PER_DAY_MAX = 200;

/** What Impera may program at Reveal by itself for a creator, one switch by gesture, entered by the owner. */
export const ReleasePublishingSchema = z
  .strictObject({
    story: z.boolean(),
    post: z.boolean(),
    massDm: z.boolean(),
    /** The most it programs for her in 24 hours. */
    perDay: z.number().int().min(1).max(RELEASE_SENDINGS_PER_DAY_MAX).nullable(),
  })
  .refine((given) => given.perDay !== null || !(given.story || given.post || given.massDm), {
    message: 'Saisis d’abord le maximum par jour',
    path: ['perDay'],
  });
export type ReleasePublishing = z.infer<typeof ReleasePublishingSchema>;

/** `GET /v1/creators/:creatorId/release-publishing`. `open`: the server's own switch is on. */
export const ReleasePublishingAnswerSchema = z.strictObject({
  publishing: ReleasePublishingSchema,
  open: z.boolean(),
});

const counted = z.number().int().nonnegative();

/**
 * Where a review stands (ADR 0205 § 8). `running`: its days are not over, or not all read yet; `stopped`: they are
 * over, and Impera no longer reads her messages; `done`: everything was read.
 */
export const RELEASE_REVIEW_STATES = ['running', 'stopped', 'done'] as const;

/** A story or a Mass DM in the review: counted once a person said it online, or why it is not. */
export const RELEASE_REVIEW_PART_STATES = ['counted', 'set_aside', 'not_online', 'unconfirmed'] as const;
export const ReleaseReviewPartSchema = z.strictObject({
  kind: z.enum(['story', 'mass_dm']),
  state: z.enum(RELEASE_REVIEW_PART_STATES),
  /** The fans who answered the story, or wrote after the Mass DM. */
  wrote: counted,
  /** Of them, those who had gone quiet before the release; `null` when the owner typed no such delay. */
  quiet: counted.nullable(),
  /** Those whose first purchase followed this part, the last one they reacted to; `null` while sales are not read. */
  bought: counted.nullable(),
});
export type ReleaseReviewPart = z.infer<typeof ReleaseReviewPartSchema>;

/**
 * What followed a release, as the agency reads it: counts and sums, never a fan. It says what came after, never what
 * the release caused.
 */
export const ReleaseReviewSchema = z.strictObject({
  releaseId: ReleaseIdSchema,
  creatorId: CreatorIdSchema,
  creatorName: z.string().min(1),
  title: ReleaseSchema.shape.title,
  /** How many days it covers. */
  days: z.number().int().min(1),
  state: z.enum(RELEASE_REVIEW_STATES),
  /** When its days are over. */
  endsAt: z.iso.datetime(),
  /** The last time Impera read her messages. */
  lastReadAt: z.iso.datetime().nullable(),
  /** Every fan once, whatever he reacted to. */
  wrote: counted,
  /** Those who did both: answered the story and wrote after the Mass DM. */
  both: counted,
  parts: z.array(ReleaseReviewPartSchema).max(2),
  /** Their purchases, net of the platform's share, refunds taken off; `null` while her sales are not read that far. */
  money: z.strictObject({ buyers: counted, netMinor: z.number().int(), refundedMinor: counted }).nullable(),
  /** Who left over the same days, and how many usually do; `null` without enough releases before it. */
  unsubscribed: z.strictObject({ count: counted, usual: counted }).nullable(),
  /** Her last releases, the oldest first and this one last; `null` without enough of them. */
  history: z
    .strictObject({
      usualNetMinor: z.number().int(),
      releases: z
        .array(
          z.strictObject({
            title: ReleaseSchema.shape.title,
            day: z.iso.date(),
            netMinor: z.number().int(),
            buyers: counted,
          }),
        )
        .min(1),
    })
    .nullable(),
});
export type ReleaseReview = z.infer<typeof ReleaseReviewSchema>;

/** `GET /v1/release-reviews`: the last release of each creator in the reader's reach, the latest first. */
export const ReleaseReviewsSchema = z.strictObject({ reviews: z.array(ReleaseReviewSchema) });
export type ReleaseReviews = z.infer<typeof ReleaseReviewsSchema>;

/** Hers (`GET /v1/creator-space/release-review`): who wrote to her, never an amount; `null` when there is nothing to say. */
export const HerReleaseReviewSchema = z.strictObject({
  title: ReleaseSchema.shape.title,
  days: z.number().int().min(1),
  wrote: z.number().int().positive(),
  quiet: counted.nullable(),
});
export type HerReleaseReview = z.infer<typeof HerReleaseReviewSchema>;
export const HerReleaseReviewAnswerSchema = z.strictObject({ review: HerReleaseReviewSchema.nullable() });
