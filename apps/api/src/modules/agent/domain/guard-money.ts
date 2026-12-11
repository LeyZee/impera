import { normalise } from '@impera/contracts';

import { forbiddenMatch, termBody } from './guard-terms';

/*
 * `money_reproach` (ADR 0135 § 8, Charles 10/12): she never reproaches him what he does not spend, never speaks of
 * other fans and what they spend, never sets him a rule or an ultimatum on money. Its words are the agency's, read
 * from its base style, never listed here. A word alone never blocks (Sécurité): only in a sentence where she reproaches
 * him, names other fans, or sets him a condition. An entry of several words carries its own context and blocks alone.
 */

/** He is reproached his absence: « tu ne m'… jamais », « t'as même pas », « toujours rien ». */
const HIS_NOTHING =
  /(^|[^\p{L}])(tu|t')[^.!?…]*\b(jamais|rien|meme pas|toujours pas|plus rien)\b|\byou (never|don'?t even|haven'?t even|didn'?t even)\b/u;

/** Other fans, or other men, said of her: « les autres mecs », « d'autres me… », « other guys ». */
const OTHER_FANS =
  /(\b(les|des|tous les)\s+autres|\bd'autres|\bcertains|\bun autre)\s+(mecs|gars|fans|hommes|abonnes|clients|types|me\b|m'|eux\b|qui\b)|\bother (guys|fans|men|subscribers)\b/u;

/** A condition on him: « si tu ne… pas », « if you don't ». Never « sinon », her « by the way ». */
const CONDITION = /\bsi tu\b[^.!?…]*\b(pas|jamais|rien)\b|\bif you (don'?t|won'?t|never)\b/u;

/** Said of him, right before the word: « t'es un … », « espèce de … », « you're so … ». */
const HIM_IS =
  "(^|[^\\p{L}])(t'es|tu es|t'etais|espece de|sale|quel|quelle|you'?re|you are)( (un|une|vraiment|trop|si|tellement|qu'un|qu'une|a|so|such a|really))*\\s+";

const sentencesOf = (text: string): readonly string[] => text.match(/[^.!?…\n]+[.!?…]*/gu) ?? [];

/**
 * The entry of hers this text reproaches him with, `undefined` when none. `words` is the agency's list; empty, the
 * guard is off.
 */
export function moneyReproachOf(text: string, words: readonly string[]): string | undefined {
  const terms = words.map(normalise).filter((term) => term !== '');
  if (terms.length === 0) return undefined;
  for (const sentence of sentencesOf(text)) {
    const context = HIS_NOTHING.test(sentence) || OTHER_FANS.test(sentence) || CONDITION.test(sentence);
    for (const term of terms) {
      if (!forbiddenMatch(sentence, term)) continue;
      if (/\s/u.test(term) || context) return term;
      if (new RegExp(`${HIM_IS}${termBody(term)}($|[^\\p{L}\\p{N}])`, 'u').test(sentence)) return term;
    }
  }
  return undefined;
}
