import type { GuardViolation } from './guards';

/**
 * No shouting (Charles 04/12): frank words, never loud. A word of three letters or more written
 * all in capitals, three « ! » in a row (two are joy, Charles 25/12), or a burst of « ? » or « ?! » is shouting; the capital at the start of her
 * bubble stays hers. Soft, written once more.
 */
const CAPS_WORD = /(?<![\p{L}{])\p{Lu}{3,}(?![\p{L}}])/gu;
/** Written in capitals by everyone: a name, not a shout (« FIFA » had her answer rewritten, audit du 23/12/2026). */
const ACRONYMS = new Set(
  'FIFA PSG NBA NFL UFC GTA USA SNCF RATP TGV RER BMW VTT SUV DVD SMS GPS CDI CDD RTT RSA CAF IUT BTS IRM TVA'.split(
    ' ',
  ),
);
const BURST = /!{3,}|\?{3,}|[!?]*(?:\?!|!\?)[!?]+/u;

export function checkVolume(bubbles: readonly string[]): GuardViolation[] {
  const violations: GuardViolation[] = [];
  bubbles.forEach((bubble, bubbleIndex) => {
    // Her account tokens (« {{instagram}} ») are the code's, never her words.
    const words = bubble.replace(/\{\{[^}]*\}\}/gu, ' ');
    const shouted = (words.match(CAPS_WORD) ?? []).find((word) => !ACRONYMS.has(word));
    const match = shouted ?? BURST.exec(words)?.[0];
    if (match !== undefined) violations.push({ code: 'shouting', severity: 'soft', bubbleIndex, match });
  });
  return violations;
}
