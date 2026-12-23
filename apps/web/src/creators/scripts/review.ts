import type {
  ContentDropFileId,
  DescriptionReviewReason,
  DropDescriptionsReview,
  DropMediaReview,
  HandIntensity,
  MediaDescriptionId,
  ScriptStageAccess,
} from '@impera/contracts';

/**
 * Créatrices › Scripts, the review of a sent script (SC-04 lot c3, ADR 0030 § 3, ADR 0083 § 7): its steps in the
 * script's order, each with its media and the description each is shown with, what « Tout valider » validates, and
 * where the script stands. Pure, so that what the screen offers is tested without it.
 */

/** Why a description waits for a human, as the agency reads it; `flagged` is an alert, the others a doubt. */
export const REASON_LABELS: Readonly<Record<DescriptionReviewReason, string>> = {
  back_reference: 'Renvoie à un autre média',
  not_alone: 'Quelqu’un d’autre apparaît',
  unsure: 'Lyah n’est pas sûre',
  flagged: 'Alerte de sécurité',
};

export const KIND_LABELS: Readonly<Record<DropMediaReview['kind'], string>> = {
  image: 'Photo',
  video: 'Vidéo',
  audio: 'Note vocale',
};

/** The levels the agency picks when it writes a description by hand, gentlest first, as the screen says them. */
export const HAND_INTENSITY_LABELS: Readonly<Record<HandIntensity, string>> = {
  soft: 'Doux',
  suggestive: 'Suggestif',
  explicit: 'Explicite',
  hardcore: 'Hard',
};

export interface ReviewStep {
  readonly key: string;
  /** « E2A », as her cards say. */
  readonly code: string;
  readonly name: string;
  /** Offered or paid, as its card says: an offered step shows « Offert », never a price to fix. */
  readonly access: ScriptStageAccess;
  readonly media: readonly DropMediaReview[];
  /** What « Tout valider » validates: each description still open with nothing holding it back. */
  readonly batch: readonly MediaDescriptionId[];
  /** Open descriptions that wait for a human, each validated alone. */
  readonly alone: number;
  /** A photo or a video with no description yet. */
  readonly undescribed: number;
}

/** A medium the vision describes: an audio note never is (ADR 0083 § 1). */
export const describable = (media: DropMediaReview): boolean => media.kind !== 'audio';

/** The media asked again of her: what describes them goes with them, so nothing of it is left to validate. */
export type RedoneMedia = ReadonlyMap<ContentDropFileId, string>;
const NONE_REDONE: RedoneMedia = new Map();

/** Her script's steps in its order, each with its media; a file of no step (a slot the version lost) is left out. */
export function reviewSteps(
  review: DropDescriptionsReview,
  redone: RedoneMedia = NONE_REDONE,
): readonly ReviewStep[] {
  const byFile = new Map(review.media.map((media) => [media.fileId, media]));
  // Any other drop than a script has no steps (recette créatrice 1): its media, in her order, as one.
  const steps =
    review.steps.length === 0 && review.media.length > 0
      ? [
          {
            step: 'drop',
            code: '',
            name: '',
            access: 'free' as const,
            fileIds: review.media.map((media) => media.fileId),
          },
        ]
      : review.steps;
  return steps.map((step) => {
    const media = step.fileIds.flatMap((id) => {
      const one = byFile.get(id);
      return one === undefined ? [] : [one];
    });
    const open = media.flatMap((one) => {
      const description = one.description;
      return description?.validatedAt === null && !redone.has(one.fileId) ? [description] : [];
    });
    return {
      key: step.step,
      code: step.code,
      name: step.name,
      access: step.access,
      media,
      batch: open.filter((description) => description.reviewReasons.length === 0).map((d) => d.id),
      alone: open.filter((description) => description.reviewReasons.length > 0).length,
      undescribed: media.filter((one) => describable(one) && one.description === null).length,
    };
  });
}

export interface ReviewStanding {
  /** Descriptions still to validate, the ones waiting for a human included. */
  readonly open: number;
  readonly undescribed: number;
  /** Of those, the ones the AI gave up on: they wait for the agency, not for the AI. */
  readonly failed: number;
  /** Every photo and video described and validated, and the synthesis of now validated. */
  readonly done: boolean;
}

export function reviewStanding(
  review: DropDescriptionsReview,
  redone: RedoneMedia = NONE_REDONE,
): ReviewStanding {
  const seen = review.media.filter((one) => describable(one) && !redone.has(one.fileId));
  const open = seen.filter((one) => one.description !== null && one.description.validatedAt === null).length;
  const undescribed = seen.filter((one) => one.description === null).length;
  const failed = seen.filter((one) => one.description === null && one.describeFailed).length;
  // A drop that is not a script has no synthesis (recette créatrice 1): its descriptions are the whole of it.
  const summaryDone =
    review.steps.length === 0 ||
    (review.summary !== null && review.summary.current && review.summary.validatedAt !== null);
  return {
    open,
    undescribed,
    failed,
    done: open === 0 && undescribed === 0 && summaryDone && redone.size === 0,
  };
}

/** « 2 descriptions à valider », « Synthèse à valider », « Tout est validé »: one line on where the drop stands. */
export function standingLine(review: DropDescriptionsReview, redone: RedoneMedia = NONE_REDONE): string {
  const { open, undescribed, failed, done } = reviewStanding(review, redone);
  if (done) return 'Tout est validé';
  // Given up by the AI: nothing comes by itself, the line says what is the agency's to do.
  if (failed > 0)
    return failed === 1
      ? 'Lyah n’a pas pu décrire 1 média : à toi de le relancer'
      : `Lyah n’a pas pu décrire ${String(failed)} médias : à toi de les relancer`;
  if (undescribed > 0)
    return undescribed === 1
      ? '1 média attend sa description'
      : `${String(undescribed)} médias attendent leur description`;
  if (open > 0) return open === 1 ? '1 description à valider' : `${String(open)} descriptions à valider`;
  if (redone.size > 0)
    return redone.size === 1 ? '1 média à refaire' : `${String(redone.size)} médias à refaire`;
  if (!review.summary?.current) return 'La synthèse s’écrit';
  return 'Synthèse à valider';
}
