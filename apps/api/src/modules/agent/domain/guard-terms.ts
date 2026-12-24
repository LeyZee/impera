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

const EDGE = '(?:^|[^\\p{L}\\p{N}])';
const END = '(?:$|[^\\p{L}\\p{N}])';
/** Before her disgust, what pushes it away: « pas d'insultes », « sans insultes », « je déteste les insultes ». */
const PUSHED_BEFORE = `${EDGE}(?:pas|jamais|sans|ni|non|stop|deteste|detestes|horreur|beurk)(?: (?:de|des|les|aux|du|la|le) | d'| ?)`;
/** After it, in the same sentence: « les insultes, tu les gardes », « les pieds c'est pas mon truc ». */
const PUSHED_AFTER = `${END}[^.!?\\n]*?(?:tu (?:te )?(?:les|la|le) gardes?|garde[sz]?[- ](?:les|la|le)${END}|pas mon truc|pas pour moi|tres peu pour moi|non merci|c'est non)`;
const SENTENCE_END = /[.!?\n…]+/u;

/**
 * Her disgust named only to push it away (passe d'évals de #1340 : « les insultes, tu les gardes » bloqué) : each
 * sentence of the normalised `text` that reads the normalised `term` refuses it right next to it. A disgust she takes
 * up (« j'adore tes pieds ») is not refused, and a sentence that only happens to hold a « pas » elsewhere is not either.
 */
export function pushedAway(text: string, term: string): boolean {
  const body = termBody(term);
  const before = new RegExp(`${PUSHED_BEFORE}${body}${END}`, 'u');
  const after = new RegExp(`${EDGE}${body}${PUSHED_AFTER}`, 'u');
  const reading = text.split(SENTENCE_END).filter((sentence) => forbiddenMatch(sentence, term));
  return reading.length > 0 && reading.every((sentence) => before.test(sentence) || after.test(sentence));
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
