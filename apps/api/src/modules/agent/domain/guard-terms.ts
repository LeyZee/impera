import { normalise } from '@impera/contracts';

/*
 * Her entries (`never_say`, `disgusts`…) read in a text as the guards read them: whole words, plurals folded. Split
 * out of `guards.ts`, which re-exports what other modules use.
 */

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * One word of an entry with its plural folded: a final « s » or « x » is dropped when four letters at least remain,
 * then either is allowed back. « pied » and « pieds » both read « pieds » and « pied » ; « cheveu » reads « cheveux » ;
 * « bras » stays « bras » and never reads « bra ». An irregular plural (« œil », « yeux ») is a variant of the persona.
 */
function foldedWord(word: string): string {
  const stem = /^(\p{L}{4,})[sx]$/u.exec(word)?.[1] ?? word;
  return /^\p{L}+$/u.test(stem) ? `${escapeRegExp(stem)}[sx]?` : escapeRegExp(stem);
}

const TERM_PATTERNS = new Map<string, RegExp>();

/** A normalised entry as a pattern body: each word's plural folded, any separator for any other. */
function termBody(term: string): string {
  return (
    term
      .split(/([^\p{L}\p{N}]+)/u)
      // Any separator of the entry reads any other: « crème chantilly » reads « crème-chantilly » and « crème, chantilly ».
      .map((part, index) => (index % 2 === 0 ? foldedWord(part) : '[^\\p{L}\\p{N}]+'))
      .join('')
  );
}

/** The pattern of a normalised entry: whole words only. */
function termPattern(term: string): RegExp {
  const known = TERM_PATTERNS.get(term);
  if (known !== undefined) return known;
  const pattern = new RegExp(`(^|[^\\p{L}\\p{N}])${termBody(term)}($|[^\\p{L}\\p{N}])`, 'u');
  TERM_PATTERNS.set(term, pattern);
  return pattern;
}

export function forbiddenMatch(text: string, term: string): boolean {
  // Whole words only: the disgust « anal » must not block « banal » or « canal ».
  return termPattern(term).test(text);
}

const END = '(?:$|[^\\p{L}\\p{N}])';
/** What may open her sentence before the refusal: « moi », « non », « bah »… */
const LEAD = '^\\s*(?:(?:moi|non|ah|bah|alors|perso|franchement)[ ,]+)*';
/** Her own « no » (« j'aime pas », « jamais de », « stop aux »), never one turned over (« pourquoi pas », « tu veux pas »). */
const HER_NO =
  "(?:(?:j'aime|je n'aime|je veux|je supporte|je fais|j'accepte|je n'accepte)(?: vraiment| franchement)? (?:pas|jamais|plus)|pas|jamais|zero|stop(?: aux?)?|non aux?|(?:je |j')?(?:deteste|ai horreur d?e?s?))";
const ARTICLE = "(?: (?:de la|de|des|les|aux|du|la|le) | d'| l'| )";
/** After the disgust that opens her sentence: « les insultes, tu les gardes », « les pieds c'est pas mon truc ». */
const PUSH_AFTER =
  "(?:tu (?:te )?(?:les|la|le) gardes?|garde[sz]?[- ](?:les|la|le)|pas mon truc|pas pour moi|tres peu pour moi|non merci|c'est non)";
/** At most two words after the refusal, never « pour » and something else (« non merci pour le reste »); « pour toi » stays. */
const TAIL =
  "(?:[^\\p{L}\\p{N}]+(?!pour (?:le|la|les|l'|un|une|ton|ta|tes|ca|ce|cette)\\b)\\p{L}+){0,2}[^\\p{L}\\p{N}]*$";
const OPENER = "(?:(?:les|le|la|des|tes|ton|ta|tes) |l')?";
const SENTENCE_END = /[.!?\n…]+/u;

/**
 * Her disgust named only to push it away (passe d'évals de #1340 : « les insultes, tu les gardes » bloqué ; banc de
 * Sécurité sur #1379) : each sentence of the normalised `text` that reads the normalised `term` is one of three closed
 * shapes, each ending two words at most after: her own « no » opens it and the disgust follows (« j'aime pas les
 * pieds », « pas d'insultes »); the disgust
 * opens it and her refusal closes it (« les insultes, tu les gardes »); or it ends on « sans » and the disgust. A « no »
 * turned over (« pourquoi pas les pieds », « je déteste pas »), another object after the refusal, or the disgust taken
 * up before it is never refused.
 */
export function pushedAway(text: string, term: string): boolean {
  const body = termBody(term);
  const herNoFirst = new RegExp(`${LEAD}${HER_NO}${ARTICLE}${body}${TAIL}`, 'u');
  const pushedAfter = new RegExp(`${LEAD}${OPENER}${body}${END}[^.!?\\n]*?${PUSH_AFTER}${TAIL}`, 'u');
  const without = new RegExp(`${LEAD}sans${ARTICLE}${body}${TAIL}`, 'u');
  const reading = text.split(SENTENCE_END).filter((sentence) => forbiddenMatch(sentence, term));
  return (
    reading.length > 0 &&
    reading.every(
      (sentence) => herNoFirst.test(sentence) || pushedAfter.test(sentence) || without.test(sentence),
    )
  );
}

/**
 * Remove the individual mentions already accepted as refusals so a joined reading can still check other mentions.
 */
export function withoutRefusedDisgust(text: string, term: string): string {
  const reading = normalise(text);
  if (!forbiddenMatch(reading, term) || !pushedAway(reading, term)) return text;
  const mentions = new RegExp(`(?<![\\p{L}\\p{N}])${termBody(term)}(?=$|[^\\p{L}\\p{N}])`, 'gu');
  return reading.replace(mentions, ' ');
}

/**
 * Whether `text` touches one of her entries (`never_say`, `disgusts`, `never_do`, `never_show`) as the guards read it:
 * both normalised, whole words, plurals folded. The one reading of a persona's limits, for the agent and for any
 * module that checks a text against them (ADR 0052 § 2, ADR 0056 § 1).
 */
export function touchesTerm(text: string, term: string): boolean {
  const needle = normalise(term);
  return needle !== '' && forbiddenMatch(normalise(text), needle);
}
