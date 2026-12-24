import {
  EVERYDAY_LABEL_MAX,
  type EverydayMedium,
  type EverydaySubjectId,
  type EverydaySubjectState,
} from '@impera/contracts';

/*
 * Her everyday subjects, rules of code (ADR 0203): one ask per subject whatever the number of fans, her no is final
 * until she takes it back. Pure.
 */

/** What a turn hands in: a subject she already has, or a new one named. */
export type EverydayWish =
  { readonly subjectId: EverydaySubjectId } | { readonly label: string; readonly medium: EverydayMedium };

const LEADING_WORDS =
  /^(?:(?:toi|elle|moi|en train de|en train d|avec|a|au|aux|en|dans|sur|le|la|les|l|un|une|des|du|de|d|ton|ta|tes|son|sa|ses|mon|ma|mes) )+/;

/** A name folded for comparison: case, accents, punctuation and the small words before it. */
export function labelKeyOf(label: string): string {
  const words = label
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
  const short = words.replace(LEADING_WORDS, '');
  const key = short === '' ? words : short;
  return (key === '' ? label.trim().toLowerCase() : key).slice(0, EVERYDAY_LABEL_MAX).trim();
}

/** Her lists: what waits for her first, then what she will make, then her noes; the latest spoken of first. */
const RANK: Readonly<Record<EverydaySubjectState, number>> = { asked: 0, accepted: 1, declined: 2 };
export function inHerOrder<
  S extends { readonly state: EverydaySubjectState; readonly lastMentionAt: string },
>(subjects: readonly S[]): S[] {
  return subjects.toSorted(
    (a, b) => RANK[a.state] - RANK[b.state] || b.lastMentionAt.localeCompare(a.lastMentionAt),
  );
}
