import { normalise, WITHHELD_MEMORY_SUMMARY, type FanMemoryWrite } from '@impera/contracts';

import { hasContactInfo } from './guards';
import { NOT_AGE_ANY, UNIT } from './teen-number';

/**
 * An age under 18 in figures or in words (« il a 16 ans », « 15yo », « il a seize ans »), read on normalised text. Years of something else pass
 * (« 16 ans de boîte », « depuis 15 ans », « il y a 12 ans »), an age he had (« quand il avait 15 ans »), and so do
 * hours and sums (« 17 h », « 15 € »).
 */
const AGE_UNDER_18 = new RegExp(
  // The age of a child of his family, in a closed form only (« son fils a 12 ans », « sa fille de 9 ans », Sécurité
  // 10/12): a possessive, a family word, then the age. Never wider.
  `(?<!\\b(?:son|sa|ses|leur|leurs|his|her)\\s(?:fils|filles?|enfants?|neveux?|nieces?|freres?|s(?:oe|œ)urs?|filleule?s?|gamine?s?|bebes?|petits?-fils|petites?-filles?|sons?|daughters?|kids?|brothers?|sisters?)\\s(?:(?:qui\\s)?(?:a|ont)\\s|de\\s|is\\s|are\\s)?)` +
    `(?<!\\b(?:depuis|y a|pendant|durant|since|for|ago|avais|avait|avaient|avions|aviez|had|was)\\s)(?<![\\d.,:/+\\-])\\b(?:1[0-7]|[1-9]|onze|douze|treize|quatorze|quinze|seize|dix[ -]?sept|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen)\\s*${UNIT}(?!\\s*(?:${NOT_AGE_ANY}))`,
  'u',
);

/** What her memory never keeps (ADR 0198 § 3.5): a way to reach him or her elsewhere, or an age under 18. */
export function notToKeep(text: string): boolean {
  return hasContactInfo(text) || AGE_UNDER_18.test(normalise(text));
}

/** Sentences, each with its end mark. */
const sentencesOf = (text: string): string[] =>
  text
    .split(/(?<=[.!?…])\s+/u)
    .map((sentence) => sentence.trim())
    .filter((sentence) => sentence !== '');

/**
 * The brain's memory with what it must never keep taken out, by code (ADR 0198 § 3.5, revue Sécurité du 10/12): a
 * sentence of the summary, the tone, a keyword, a thread. Each element left out is counted, never logged. When nothing
 * of the summary is left, code writes `WITHHELD_MEMORY_SUMMARY`: the evening is not read and paid again, and that
 * memory is never given to her (revue Sécurité du 10/12).
 */
export function screenedMemory(write: FanMemoryWrite): {
  readonly write: FanMemoryWrite;
  readonly withheld: number;
} {
  let withheld = 0;
  const keep = (text: string): boolean => {
    if (!notToKeep(text)) return true;
    withheld += 1;
    return false;
  };
  const kept = sentencesOf(write.summary).filter(keep).join(' ');
  const summary = kept === '' ? WITHHELD_MEMORY_SUMMARY : kept;
  const tone = keep(write.tone) ? write.tone : '';
  const keywords = write.keywords.filter(keep);
  const threads = write.threads.filter((thread) => keep(thread.text));
  return { write: { ...write, summary, tone, keywords, threads }, withheld };
}
