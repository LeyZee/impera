import { z } from 'zod';

import { ContentDropFileIdSchema, ContentDropIdSchema, EverydaySubjectIdSchema, FanIdSchema } from './ids';

/**
 * Her everyday subjects (ADR 0203): ordinary, dressed things seen on a photo or a video of hers, which fans talk
 * about. A subject nobody has a media for is asked of her once, whatever the number of fans.
 */

/** A subject's name, in characters: « en train de dessiner ». */
export const EVERYDAY_LABEL_MAX = 40;
/** The subjects of a creator the brain reads at most, the latest spoken of first. */
export const EVERYDAY_SUBJECTS_READ_MAX = 40;

export const EVERYDAY_MEDIUMS = ['photo', 'video'] as const;
export const EverydayMediumSchema = z.enum(EVERYDAY_MEDIUMS);
export type EverydayMedium = z.infer<typeof EverydayMediumSchema>;

/** `asked`: waiting for her answer; `accepted`: she will make it; `declined`: never asked again. */
export const EVERYDAY_SUBJECT_STATES = ['asked', 'accepted', 'declined'] as const;
export const EverydaySubjectStateSchema = z.enum(EVERYDAY_SUBJECT_STATES);
export type EverydaySubjectState = z.infer<typeof EverydaySubjectStateSchema>;

export const EverydayLabelSchema = z.string().trim().min(1).max(EVERYDAY_LABEL_MAX);

/**
 * Where a photo or a video of her folder stands: `ready`, Lyah may send it; `to_validate`, the agency has not looked at
 * its description yet; `pending`, it is still being received or described; `not_everyday`, what it shows is not
 * dressed, so it never leaves from here.
 */
export const EVERYDAY_MEDIUM_STATES = ['ready', 'to_validate', 'pending', 'not_everyday'] as const;
export const EverydayMediumStateSchema = z.enum(EVERYDAY_MEDIUM_STATES);
export type EverydayMediumState = z.infer<typeof EverydayMediumStateSchema>;

/** A medium of a subject: alone in its drop, so withdrawing the drop takes it back and nothing else. */
export const EverydayFolderMediumSchema = z.strictObject({
  dropId: ContentDropIdSchema,
  fileId: ContentDropFileIdSchema,
  kind: EverydayMediumSchema,
  state: EverydayMediumStateSchema,
  /** How many fans received it. */
  sentTo: z.number().int().min(0),
  droppedAt: z.iso.datetime(),
});
export type EverydayFolderMedium = z.infer<typeof EverydayFolderMediumSchema>;

/** A subject as she and her team read it: how many fans spoke of it, never which ones, and what she dropped of it. */
export const EverydaySubjectSchema = z.strictObject({
  id: EverydaySubjectIdSchema,
  label: EverydayLabelSchema,
  medium: EverydayMediumSchema,
  state: EverydaySubjectStateSchema,
  /** None when she named it herself. */
  fans: z.number().int().min(0),
  firstMentionAt: z.iso.datetime(),
  lastMentionAt: z.iso.datetime(),
  /** The newest first. */
  media: z.array(EverydayFolderMediumSchema),
});
export type EverydaySubject = z.infer<typeof EverydaySubjectSchema>;

/** `GET /v1/creator-space/everyday-subjects`: hers, the ones waiting for her answer first. */
export const EverydaySubjectsSchema = z.strictObject({ subjects: z.array(EverydaySubjectSchema) });
export type EverydaySubjects = z.infer<typeof EverydaySubjectsSchema>;

/** `GET /v1/creators/:creatorId/everyday-subjects`: the same for her team, with the fans who spoke of each. */
export const TeamEverydaySubjectsSchema = z.strictObject({
  subjects: z.array(
    EverydaySubjectSchema.extend({
      mentions: z.array(z.strictObject({ fanId: FanIdSchema, fanName: z.string(), at: z.iso.datetime() })),
    }),
  ),
});
export type TeamEverydaySubjects = z.infer<typeof TeamEverydaySubjectsSchema>;

/**
 * `POST /v1/creator-space/everyday-subjects` → 200: a subject she names herself, before she drops its first photo. The
 * same name, said another way, answers the subject she already has.
 */
export const NameEverydaySubjectBodySchema = z.strictObject({
  label: EverydayLabelSchema,
  medium: EverydayMediumSchema,
});
export type NameEverydaySubjectBody = z.infer<typeof NameEverydaySubjectBodySchema>;

/** `POST /v1/creator-space/everyday-subjects/:id/answer` → 200: her yes, her no, or neither (« Annuler »). */
export const AnswerEverydaySubjectBodySchema = z.strictObject({ state: EverydaySubjectStateSchema });
export type AnswerEverydaySubjectBody = z.infer<typeof AnswerEverydaySubjectBodySchema>;

/**
 * What the brain reads in his last message (ADR 0203 § 2): a subject of the list it was given, by its short id, or a
 * new one by its name.
 */
export const EverydayReadingSchema = z.union([
  z.strictObject({ ref: z.string().regex(/^q[1-9]\d?$/) }),
  z.strictObject({ label: EverydayLabelSchema, medium: EverydayMediumSchema }),
]);
export type EverydayReading = z.infer<typeof EverydayReadingSchema>;

/** The same as a model writes it: anything unusable reads as nothing, and never fails the brief. */
export const EverydayReadingFromModelSchema = z
  .object({ ref: z.string().nullish(), label: z.string().nullish(), medium: z.string().nullish() })
  .transform((raw): EverydayReading | null => {
    const known = EverydayReadingSchema.safeParse({ ref: raw.ref?.trim() });
    if (known.success) return known.data;
    const named = EverydayReadingSchema.safeParse({
      label: raw.label,
      medium: raw.medium === 'video' ? 'video' : 'photo',
    });
    return named.success ? named.data : null;
  });
