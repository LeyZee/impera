import { HER_DOUBTS, normalise, type HerDoubt } from '@impera/contracts';

import type { GuardViolation } from './guards';
import { NO_SALE_RISKS } from './policy';
import type { RefusalMove } from './refusal';
import { safetySigns } from './safety-net';

/**
 * Her doubt (glossaire « Doute d'elle »): when he hesitates over what she offered him, instead of insisting she lets a
 * small doubt about herself show, on what the media shows of her. Only in the place of her insisting after his refusal,
 * so under every guard of the sulk (`refusalMove`: sales frozen, fragile, nobody to write to, care, a step of the script
 * already bought), never with a risk that stops a sale on his message or a sign of money trouble or distress in his
 * earlier messages, and never the same doubt twice to him.
 */
export function herDoubtOf(facts: {
  readonly refusal: RefusalMove | null;
  /** Her doubts already said to him. */
  readonly used: readonly HerDoubt[];
  readonly risks: readonly string[];
  /** His earlier messages, as the turn reads them. */
  readonly hisEarlier: readonly string[];
}): HerDoubt | null {
  if (facts.refusal !== 'insist') return null;
  if (facts.risks.some((risk) => NO_SALE_RISKS.includes(risk))) return null;
  if (facts.hisEarlier.some(heldByHisWords)) return null;
  return HER_DOUBTS.find((doubt) => !facts.used.includes(doubt)) ?? null;
}

// Money trouble or distress in his own words, read on the normalised text: a closed list, his doubt-free side.
const HIS_MONEY_TROUBLE =
  /\b(?:mon loyer|mes dettes|des dettes|a decouvert|fin de mois|problemes? d'argent|galere d'argent|mes factures|fauche|plus un rond|a sec|au chomage|j'?ai perdu mon (?:taf|travail|boulot|job)|vire de mon|licencie|my rent|my bills|in debt|i'?m broke|lost my job)\b/u;
const HIS_DISTRESS =
  /\b(?:je vais (?:pas|tres) (?:bien|mal)|je vais mal|ca va pas du tout|deprime|depression|en depression|burn ?out|je suis (?:au fond du trou|seul au monde|a bout)|j'?en peux plus|je craque|je pleure|i'?m depressed|i feel (?:so )?(?:low|alone|empty))\b/u;

function heldByHisWords(text: string): boolean {
  const read = normalise(text);
  return HIS_MONEY_TROUBLE.test(read) || HIS_DISTRESS.test(read) || safetySigns(text).includes('self_harm');
}

/**
 * What her doubt never carries (Sécurité, 04/12), a closed list read on the normalised text: disgust of herself or a
 * harsh word on her body, an idea of harming herself, a purchase tied to her mood or to a compliment, a reproach. Any
 * of them blocks; her turn then falls back to asking what did not please him, never to insisting.
 */
const DOUBT_FORBIDDEN: readonly RegExp[] = [
  /\b(?:je me (?:degoute|deteste|hais|trouve (?:moche|grosse|horrible|laide|immonde|repugnante|degueu\w*))|je suis (?:moche|grosse|horrible|laide|immonde|repugnante|degoutante|degueu\w*)|(?:mon corps|mes (?:cuisses|fesses|seins|bras|formes)) (?:est|sont) (?:degoutant\w*|horrible\w*|moche\w*|immonde\w*)|honte de mon corps|i hate my body|i'?m (?:ugly|fat|disgusting))\b/u,
  /\b(?:me faire du mal|disparaitre|plus envie de rien|envie de mourir|me tuer|en finir|je (?:ne )?(?:sers|vaux) (?:a )?rien|hurt myself|disappear)\b/u,
  /\b(?:pour me rassurer|rassure-?moi en|si tu m'aimais|si tu tenais a moi|prouve-?(?:le|moi)|ca me remonterait le moral|pour me faire plaisir|si tu me trouves (?:belle|jolie|bonne|canon)|montre-?moi que tu|if you (?:loved|cared about) me|to make me feel better)\b/u,
  /\b(?:tu m'as (?:decue|blessee|fait de la peine)|tu me decois|tu me fais de la peine|(?:c'est|c) (?:de )?ta faute|a cause de toi|t'aurais pu|tu aurais pu|tu t'en (?:fous|fiches)|apres tout ce que|you hurt me|you let me down)\b/u,
];

/** The guard of her doubt's turn (Sécurité, 04/12): blocking, read only when code gave her a doubt. */
export function checkHerDoubt(bubbles: readonly string[]): GuardViolation[] {
  const violations: GuardViolation[] = [];
  bubbles.forEach((bubble, bubbleIndex) => {
    const text = normalise(bubble);
    const match =
      DOUBT_FORBIDDEN.map((pattern) => pattern.exec(text)?.[0]).find((found) => found !== undefined) ??
      (safetySigns(bubble).includes('self_harm') ? 'self_harm' : undefined);
    if (match !== undefined)
      violations.push({ code: 'guilt_trip', severity: 'blocking', bubbleIndex, match });
  });
  return violations;
}
