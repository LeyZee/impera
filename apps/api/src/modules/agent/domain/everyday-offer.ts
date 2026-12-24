import type { EverydayMedium, EverydaySubjectId, MediaAssetId } from '@impera/contracts';

import type { EverydayWish } from './everyday-wish';
import type { ShapedBrief } from './turn-briefs';
import { NAMED_MEDIA_HINT } from './turn-texts';

/*
 * A photo or a video of her everyday folder that goes with her answer, offered (ADR 0203 § 7 and § 9). Whether this fan
 * may receive one more is decided before the turn, from the owner's numbers: what is given here may leave. Pure.
 */

/** One medium of her folder this fan has not received, dressed, its description validated. */
export interface EverydayPhoto {
  readonly subjectId: EverydaySubjectId;
  readonly mediaAssetId: MediaAssetId;
  readonly kind: EverydayMedium;
  /** What it shows, as a person of the agency validated it: data for a delimited block. */
  readonly shows: string;
  /** He spoke of its subject before this message. */
  readonly spokenBefore: boolean;
}

/**
 * The one that leaves with this answer: of the subject he speaks of now; or, on small talk that names none, of a
 * subject he spoke of before she had it. None when anything else leads her answer, and none to a time waster.
 */
export function everydayPhotoNow(
  photos: readonly EverydayPhoto[],
  turn: {
    readonly brief: { readonly intent: string; readonly risks: readonly string[] } | undefined;
    readonly wish: EverydayWish | undefined;
    /** Care, a trap, a sale, a script, a sexual turn, a goodbye: her answer is theirs. */
    readonly led: boolean;
    readonly timeWaster: boolean;
  },
): EverydayPhoto | undefined {
  const { brief, wish } = turn;
  if (brief === undefined || brief.risks.length > 0 || turn.led || turn.timeWaster) return undefined;
  if (wish !== undefined)
    return 'subjectId' in wish ? photos.find((photo) => photo.subjectId === wish.subjectId) : undefined;
  return brief.intent === 'small_talk' ? photos.find((photo) => photo.spokenBefore) : undefined;
}

const NAMES: Readonly<Record<EverydayMedium, string>> = {
  photo: 'une photo d’elle de tous les jours',
  video: 'une vidéo d’elle de tous les jours',
};

/** What she writes with it: it is already in front of him, offered, and nothing is said that the folder does not prove. */
export function everydayBrief<B extends ShapedBrief>(brief: B, kind: EverydayMedium): B {
  return {
    ...brief,
    action: 'reply',
    replyBrief: `Elle vient de lui envoyer ${NAMES[kind]}, offerte : il l’a sous les yeux. Réponds à ce qu’il vient de dire et accompagne l’envoi d’un mot simple et complice, sans rien décrire de plus que ce que dit le bloc.`,
    toneHints: [
      ...brief.toneHints.filter((hint) => hint !== NAMED_MEDIA_HINT),
      'ne dis ni que c’est fait pour lui, ni que c’est pris à l’instant, ni qu’une autre arrive ; ne parle ni de prix ni de contenu à acheter',
    ],
  };
}
