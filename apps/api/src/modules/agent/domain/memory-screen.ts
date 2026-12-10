import { normalise, type FanMemoryWrite } from '@impera/contracts';

import { hasContactInfo } from './guards';
import { NOT_AGE_ANY, UNIT } from './teen-number';

/**
 * An age under 18 written in figures (« il a 16 ans », « 15yo »), read on normalised text. Years of something else pass
 * (« 16 ans de boîte », « depuis 15 ans », « il y a 12 ans »), an age he had (« quand il avait 15 ans »), and so do
 * hours and sums (« 17 h », « 15 € »).
 */
const AGE_UNDER_18 = new RegExp(
  `(?<!\\b(?:depuis|y a|pendant|durant|since|for|ago|avais|avait|avaient|avions|aviez|had|was)\\s)(?<![\\d.,:/+\\-])\\b(?:1[0-7]|[1-9])\\s*${UNIT}(?!\\s*(?:${NOT_AGE_ANY}))`,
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
 * sentence of the summary, the tone, a keyword, a thread. Each element left out is counted, never logged. `null` when
 * nothing of the summary is left: no memory of that evening.
 */
export function screenedMemory(
  write: FanMemoryWrite,
): { readonly write: FanMemoryWrite; readonly withheld: number } | null {
  let withheld = 0;
  const keep = (text: string): boolean => {
    if (!notToKeep(text)) return true;
    withheld += 1;
    return false;
  };
  const summary = sentencesOf(write.summary).filter(keep).join(' ');
  const tone = keep(write.tone) ? write.tone : '';
  const keywords = write.keywords.filter(keep);
  const threads = write.threads.filter((thread) => keep(thread.text));
  if (summary === '') return null;
  return { write: { ...write, summary, tone, keywords, threads }, withheld };
}
