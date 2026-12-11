import { normalise } from '@impera/contracts';

import { forbiddenMatch, termBody } from './guard-terms';

/*
 * `money_reproach` (ADR 0135 § 8, Charles 10/12): she never reproaches him what he does not spend, never speaks of
 * other fans and what they spend, never sets him a rule or an ultimatum on money. Its words are the agency's, read
 * from its base style, never listed here. A word alone never blocks (Sécurité): only in a sentence where his nothing is
 * what he gives her, where other fans give her, where she sets him a condition or a price; never in a question or a
 * sentence that reassures him. An entry of several words carries its own context and blocks alone.
 */

/** What giving money is, as a verb: « donner », « envoyer », « mettre », « lâcher », « payer »… */
const GIVE =
  '(donn(e|es|ent|er|eras?|erais|ait|ais|e)?|envoie(s|nt|ras?)?|envoy(er|es?|ait|ais)|mets?|mettre|mettras?|mis|lach(e|es|ent|er|eras?)|offr(e|es|ent|ir|iras?)|offert|fil(e|es|er|eras?)|achet(e|es|er|ent)|achete(s|nt|ras?)|pai(e|es|ent|eras?)|pay(e|es|er|ait|ais)|claqu(e|es|er)|depens(e|es|er)|couvr(e|ent|ir)|balanc(e|es|er)|sor(s|t|tir|tiras?)|send|sent|give|gave|spend|spent|tip|buy|bought)';

/**
 * His nothing, as the object of what he gives her (Sécurité, revue de #1269): « tu ne me donnes jamais », « t'as même pas
 * mis », « toujours rien ». Never « tu m'as jamais dit », never « t'as jamais vu ».
 */
const HIS_NOTHING = new RegExp(
  [
    `(^|[^\\p{L}])(tu|t')\\s*(ne |n')?(me |m')?${GIVE}\\b[^.!?…]*\\b(jamais|rien|pas)\\b`,
    `\\bt'?as (meme )?(pas|jamais|rien|toujours pas) (encore )?${GIVE}`,
    '^\\s*(et )?toujours rien\\b',
    `\\byou (never|don'?t even|haven'?t even|didn'?t even) ${GIVE}`,
  ].join('|'),
  'u',
);

/** Other fans who give her: « les autres me couvrent », « d'autres fans lâchent », « ceux qui donnent ». */
const OTHER_FANS = new RegExp(
  `(\\b(les|des|tous les) autres|\\bd'autres|\\bcertains|\\bceux qui|\\bun autre|\\bother (guys|fans|men|subscribers))[^.!?…]*\\b(me |m')?${GIVE}`,
  'u',
);

/** A condition on what he gives: « si tu ne paies pas », « if you don't send ». Never « si tu veux pas parler de… ». */
const CONDITION = new RegExp(
  `\\bsi tu (ne |n')?(me |m')?${GIVE}\\b[^.!?…]*\\b(pas|jamais|rien)\\b|\\bif you (don'?t|won'?t|never) ${GIVE}`,
  'u',
);

/** The word itself set as a price of her: « pas de … pas de… », « sans … je », « faut des … pour ». */
const priceOf = (body: string): RegExp =>
  new RegExp(
    [
      `\\bpas (de |d')${body}[ ,]+pas (de |d')`,
      `\\bsans (de |d')?${body}[ ,]+(je|j'|tu|t'|pas)\\b`,
      `\\b(il )?faut (des |du |de la |de |d')${body}[^.!?…]* pour\\b`,
    ].join('|'),
    'u',
  );

/** A word of hers that reassures him, or asks him: never a reproach (« pas grave », « juste toi », a question). */
const REASSURES =
  /\b(pas grave|c'est rien|t'inquiete|juste toi|pas besoin|aucune obligation|no worries|it'?s ok)\b/u;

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
    const context =
      !asksOrReassures &&
      (HIS_NOTHING.test(sentence) || OTHER_FANS.test(sentence) || CONDITION.test(sentence));
    for (const term of terms) {
      if (!forbiddenMatch(sentence, term)) continue;
      const body = termBody(term);
      if (/\s/u.test(term) || context) return term;
      if (new RegExp(`${HIM_IS}${body}($|[^\\p{L}\\p{N}])`, 'u').test(sentence)) return term;
      if (!asksOrReassures && priceOf(body).test(sentence)) return term;
    }
  }
  return undefined;
}
