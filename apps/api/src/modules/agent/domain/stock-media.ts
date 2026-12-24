import { normalise } from '@impera/contracts';

import type { GuardViolation } from './guards';

/**
 * A media of her script is stock, shot once for every fan (Charles 04/12, méthode « Adapter le script au fan »): the
 * words that bring it never say it holds something of his. His name, what he asked of her, an answer to his words,
 * « filmé pour toi »: what is his lies in her words around the media, never in the media.
 */
const SHOT_FOR_HIM = new RegExp(
  [
    // « filmé pour toi », « je l'ai tournée rien que pour toi », « faite exprès pour toi »
    String.raw`\b(?:filme|filmee|filmes|tourne|tournee|enregistre|enregistree|fait|faite|faites|prise?s?)\b.{0,20}\b(?:rien que |juste |specialement |expres )?pour toi\b`,
    String.raw`\b(?:rien que|specialement|expres) pour toi\b`,
  ].join('|'),
  'u',
);

/** What of him the media would hold beyond a shoot for him: his request, his words, his name. */
const ANSWERS_HIM = new RegExp(
  [
    // « ce que tu m'as demandé », « comme tu voulais », « j'ai fait exactement ce que tu m'as dit »
    String.raw`\bce que tu m'?(?:as|avais) (?:dit|demande|ecrit)\b`,
    String.raw`\bcomme tu (?:me l'?as demande|l'?as demande|voulais|m'?as dit|me l'?as dit)\b`,
    String.raw`\bexactement ce que tu\b`,
    // « je gémis ton prénom », « en criant ton nom »
    String.raw`\b(?:gemis|gemir|crie|crier|murmure|murmurer|soupire|dis|dire|gemissant|criant|murmurant|disant)\b.{0,10}\bton (?:prenom|nom)\b`,
  ].join('|'),
  'u',
);

/**
 * Read on her words when a step of her script goes with them: a match is written once more, then it goes (soft). When
 * she announces the shoot of the step (`shooting`, avenant du 24/12/2026 à l'ADR 0098), saying she shoots it for him is
 * what the code asked her to say; that it holds his request, his words or his name is still read.
 */
export function checkStockMedia(bubbles: readonly string[], shooting = false): GuardViolation[] {
  const violations: GuardViolation[] = [];
  bubbles.forEach((bubble, bubbleIndex) => {
    const text = normalise(bubble);
    const match = (shooting ? undefined : SHOT_FOR_HIM.exec(text)?.[0]) ?? ANSWERS_HIM.exec(text)?.[0];
    if (match !== undefined)
      violations.push({ code: 'stock_media_made_his', severity: 'soft', bubbleIndex, match });
  });
  return violations;
}
