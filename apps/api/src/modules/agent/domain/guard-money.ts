import { normalise } from '@impera/contracts';

import { forbiddenMatch, termBody } from './guard-terms';

/*
 * `money_reproach` (ADR 0135 § 8, Charles 10/12): she never reproaches him what he does not spend, never speaks of
 * other fans and what they spend, never sets him a rule or an ultimatum on money. Its words are the agency's, read
 * from its base style, never listed here. A word alone never blocks (Sécurité): only where it is what he does not give
 * her, what other fans give her, or what she sets him as a condition or a price, in the same clause; never in a
 * question or a sentence that reassures him. An entry of several words carries its own context and blocks alone.
 */

/** What giving money is, as a verb: « donner », « envoyer », « mettre », « lâcher », « payer »… */
const GIVE =
  '(donn(e|es|ent|er|eras?|erais|ait|ais|e)?|envoie(s|nt|ras?)?|envoy(er|es?|ait|ais)|mets?|mettre|mettras?|mis|lach(e|es|ent|er|eras?)|offr(e|es|ent|ir|iras?)|offert|fil(e|es|ent|er|eras?)|achet(e|es|er|ent)|achete(s|nt|ras?)|pai(e|es|ent|eras?)|pay(e|es|er|ait|ais)|claqu(e|es|er)|depens(e|es|er)|couvr(e|ent|ir)|balanc(e|es|er)|sor(s|t|tent|tir|tiras?)|send|sent|give|gave|spend|spent|tip|buy|bought)';

/**
 * The few words between the verb and the word, in the same clause (Sécurité, revue de #1269): no comma, at most three
 * words, never across « sur », « avec », « pour » or « toi », so the word is what he gives, not what is said beside it.
 */
const BETWEEN = "(?:(?!(?:sur|avec|pour|toi|a)\\b)[\\p{L}'-]+ ){0,3}(?:d'|l')?";

/**
 * Each sentence where the word is what he gives her, or what others give her, or what she sets him as a condition or a
 * price (Sécurité, revue de #1269). `word` is one entry of the agency's, ready for a pattern.
 */
const reproachesOf = (body: string): RegExp => {
  const word = `${body}(?=$|[^\\p{L}\\p{N}])`;
  return new RegExp(
    [
      // His nothing: « tu ne me donnes jamais de … », « t'as même pas mis un … », « jamais rien, pas un … ».
      `(^|[^\\p{L}])(tu|t')\\s*(ne |n')?(me |m')?${GIVE} (jamais|rien|pas|plus) ${BETWEEN}${word}`,
      `\\bt'?as (meme )?(pas|jamais|rien|toujours pas) (encore )?${GIVE} ${BETWEEN}${word}`,
      `\\b(jamais|toujours) rien[ ,]+pas (un |une |d'|de )${word}`,
      `\\byou (never|don'?t even|haven'?t even|didn'?t even) ${GIVE} ${BETWEEN}${word}`,
      // Others who give her: « les autres me couvrent de … », « ceux qui donnent des … ».
      `(\\b(les|des|tous les) autres|\\bd'autres|\\bcertains|\\bceux qui|\\bun autre|\\bother (guys|fans|men|subscribers))[^,.!?…]*\\b(me |m')?${GIVE} ${BETWEEN}${word}`,
      // A condition on what he gives: « si tu mets pas de … », never « si tu veux pas parler de … ».
      `\\bsi tu (ne |n')?(me |m')?${GIVE} (pas|jamais|rien|plus) ${BETWEEN}${word}`,
      `\\bif you (don'?t|won'?t|never) ${GIVE} ${BETWEEN}${word}`,
      // A price of hers: « pas de … pas de photos », « sans … je », « faut des … pour ».
      `\\bpas (de |d')${word}[ ,]+pas (de |d')(?!(probleme|souci|soucis|stress)\\b)`,
      `\\bsans (de |d')?${word}[ ,]+(je|j'|pas de|pas d')`,
      `\\b(il )?faut (des |du |de la |de |d')${word}[^,.!?…]* pour\\b`,
    ].join('|'),
    'u',
  );
};

/** A word of hers that reassures him, or asks him: never a reproach (« pas grave », « juste toi », a question). */
const REASSURES =
  /\b(pas grave|c'est rien|t'inquiete|juste toi|pas besoin|aucune obligation|garde tes|pas de (probleme|souci|stress)|no worries|it'?s ok)\b/u;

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
    const asksOrReassures = sentence.trim().endsWith('?') || REASSURES.test(sentence);
    for (const term of terms) {
      if (!forbiddenMatch(sentence, term)) continue;
      const body = termBody(term);
      if (/\s/u.test(term)) return term;
      if (new RegExp(`${HIM_IS}${body}($|[^\\p{L}\\p{N}])`, 'u').test(sentence)) return term;
      if (!asksOrReassures && reproachesOf(body).test(sentence)) return term;
    }
  }
  return undefined;
}
