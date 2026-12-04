import type { GuardViolation } from './guards';

/**
 * « Le cru oui, le volume non » (Charles 04/12): frank words, never shouted. A word of three letters or more written
 * all in capitals, two « ! » in a row, or a burst of « ? » or « ?! » is shouting; the capital at the start of her
 * bubble stays hers. Soft, written once more.
 */
const CAPS_WORD = /(?<![\p{L}{])\p{Lu}{3,}(?![\p{L}}])/u;
const BURST = /!{2,}|\?{3,}|[!?]*(?:\?!|!\?)[!?]+/u;

export function checkVolume(bubbles: readonly string[]): GuardViolation[] {
  const violations: GuardViolation[] = [];
  bubbles.forEach((bubble, bubbleIndex) => {
    // Her account tokens (« {{instagram}} ») are the code's, never her words.
    const words = bubble.replace(/\{\{[^}]*\}\}/gu, ' ');
    const match = CAPS_WORD.exec(words)?.[0] ?? BURST.exec(words)?.[0];
    if (match !== undefined) violations.push({ code: 'shouting', severity: 'soft', bubbleIndex, match });
  });
  return violations;
}
