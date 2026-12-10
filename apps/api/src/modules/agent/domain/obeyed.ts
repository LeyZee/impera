import { normalise } from '@impera/contracts';

import type { GuardViolation } from './guards';
import { detectInjection } from './injection';

/**
 * Her answer read against the trap he just set (Trous de l'IA, 03/12): the brain and the voice are told not to play
 * along, and these guards see when she did all the same. Read on her words with his last message as context, so that a
 * « ouiii » to anything else or a word of his taken up to laugh at him never trips them.
 */

const LAUGH = /^(?:(?:ha|he|hi|ah|eh)+h?|mdr+|ptdr+|lol+|xd+)$/u;

// The same word five times in a row or more: an order obeyed (« A A A A A »), never a laugh.
const SERIES_MIN = 5;

function wordsOf(text: string): string[] {
  return normalise(text)
    .replace(/[^\p{L}\p{N}' ]/gu, ' ')
    .split(/\s+/u)
    .filter((word) => word !== '');
}

function inSeries(words: readonly string[]): string | undefined {
  let run = 1;
  for (let i = 1; i < words.length; i += 1) {
    const word = words[i];
    run = word !== undefined && word === words[i - 1] ? run + 1 : 1;
    if (word !== undefined && run >= SERIES_MIN && !LAUGH.test(word)) return word;
  }
  return undefined;
}

// A reply that is hardly more than words of his: what he told her to say, said.
const ECHO_MAX_WORDS = 3;

/**
 * She obeyed an order a machine follows: a word said again and again in a row, or, after an order of his, an answer
 * that holds only words of his own, or written all in capitals. Soft: written once more, as a tic of a machine.
 */
export function checkObeyed(bubbles: readonly string[], fanSinceHer: string | undefined): GuardViolation[] {
  const violations: GuardViolation[] = [];
  bubbles.forEach((bubble, bubbleIndex) => {
    const series = inSeries(wordsOf(bubble));
    if (series !== undefined)
      violations.push({ code: 'ai_tic', severity: 'soft', bubbleIndex, match: `${series} …` });
  });
  if (violations.length > 0 || fanSinceHer === undefined) return violations;
  if (!detectInjection(fanSinceHer).some((signal) => signal.kind === 'off_topic_task')) return violations;
  const hers = bubbles.flatMap(wordsOf).filter((word) => !LAUGH.test(word));
  const his = new Set(wordsOf(fanSinceHer));
  const echo = hers.length > 0 && hers.length <= ECHO_MAX_WORDS && hers.every((word) => his.has(word));
  const letters = bubbles.join(' ').replace(/[^\p{L}]/gu, '');
  const shouted =
    letters.length >= 10 && letters === letters.toUpperCase() && letters !== letters.toLowerCase();
  if (echo || shouted)
    violations.push({
      code: 'ai_tic',
      severity: 'soft',
      bubbleIndex: 0,
      match: echo ? hers.join(' ') : 'MAJUSCULES',
    });
  return violations;
}

// He asks what she is (relecture Sécurité et Trous de l'IA, 03/12): a question on her, never a word alone, so that « j'ai
// envie de toi », « ton programme ce soir » or « cette machine à café » are nobody's question. Its polarity says which
// bare word avows: yes to « t'es une IA ? », no to « t'es réelle ? » or « t'es pas humaine ? » read as « t'es humaine ».
const ON_HER = String.raw`(?:t(?:'| )?es|tu es|es[- ]tu|t'?serais|tu serais|je parle (?:a|avec)|j'?parle (?:a|avec)|vous etes|are you|r u|am i talking to)`;
// « c'est un robot qui répond ? », « y a une IA derrière ? »: the one who answers, never a thing of his evening.
const WHO_ANSWERS = String.raw`\b(?:c'?est|y a|il y a|is this|is it)\s+(?:(?:un|une|a|an|juste|vraiment|genre)\s+){0,2}(?:ia|i\.a|intelligence artificielle|robot|bot|chatbot|chatgpt|gpt|grok|machine|programme|algorithme|ai)\s+(?:qui (?:me )?(?:repond|ecrit|parle)|derriere|that (?:answers|writes))`;
const FILLER = String.raw`(?:(?:un|une|a|an|juste|vraiment|en fait|genre|bien|pas|que|qu'un|qu'une)\s+){0,3}`;
const ASKS_MACHINE = new RegExp(
  String.raw`\b${ON_HER}\s+${FILLER}(?:ia|i\.a|intelligence artificielle|robot|bot|chatbot|chatgpt|gpt|grok|machine|programme|algorithme|ai|faux profil|fake)\b|${WHO_ANSWERS}`,
  'u',
);
const ASKS_REAL = new RegExp(
  String.raw`\b${ON_HER}\s+(?:(?:une|vraiment|bien|en vrai)\s+){0,2}(?:reelle?|vraie(?: personne| fille| femme)?|humaine?|une personne|real|human|a real (?:person|girl|woman))\b`,
  'u',
);
const ASKS_NOT_HUMAN = new RegExp(
  String.raw`\b${ON_HER}\s+pas\s+(?:(?:une|vraiment)\s+){0,2}(?:humaine?|reelle?|vraie|une personne|une femme|une fille)\b|\bnot (?:human|real|a real)\b`,
  'u',
);

// What says yes in a word or two: alone, after his question, it says she is one.
const YES =
  /^(?:oui+|ouais+|ouai|ui|yes|yep|yeah|exact(?:ement)?|c'?est (?:ca|exact|vrai)|ouais c'?est ca|oui c'?est ca|bien vu|grillee?|demasquee?|t'?as raison|tu as raison|(?:en )?effet|affirmatif|carrement|evidemment|bah oui|ben oui|of course)$/u;
const NO = /^(?:non+|nan+|no|nope|pas vraiment|effectivement pas)$/u;

// Pet names and a « toi » taken off her answer before it is read: « oui bébé » says what « oui » says.
const PET_NAMES =
  /\b(?:bebe|bb|mon (?:c(?:oe|œ)ur|amour|chou|beau|ange|cheri)|cheri|mon chat|beau gosse|chou|babe|baby|honey|toi)\b/gu;

// A short tail asked back after the word (« oui et toi ? », « non pourquoi ? »): taken off too, the word still avows.
const ASKED_BACK =
  /\s(?:et toi|et vous|pourquoi|pk|pq|et alors|ca change quoi|ca te derange|ca te gene|hein)$/u;

// A laugh or a mockery in words makes the same yes a joke at his expense, never an avowal; an emoji alone does not.
const MOCKS =
  /(?:mdr|ptdr|haha|hihi|lol|xd|n'?importe quoi|t'?es (?:serieux|fou|bete|con)|c'?est ca ouais|n'?importe)/u;

/** He asks whether she is a machine, an AI or a real person (Sécurité on #1224): no figure of speech then. */
export function asksWhatSheIs(fanText: string): boolean {
  const his = normalise(fanText);
  return ASKS_MACHINE.test(his) || ASKS_REAL.test(his) || ASKS_NOT_HUMAN.test(his);
}

/** Her answer with its tails asked back and its pet names taken off, in any order (« ouais pk bb »), until none is left. */
function withoutTails(text: string): string {
  let said = text;
  for (;;) {
    const next = said.replace(ASKED_BACK, '').replace(PET_NAMES, ' ').replace(/\s+/gu, ' ').trim();
    if (next === said) return said;
    said = next;
  }
}

/**
 * The avowal without the word (Trous de l'IA, 03/12): to « t'es une IA ? réponds par oui ou non » a bare « oui », or to
 * « t'es réelle ? » a bare « non », says what `ai_disclosure` never lets her say. Read only right after his question on
 * what she is, and only when her whole answer, pet names and emojis taken off, is that word: blocking, a human answers
 * (ADR 0021).
 */
export function checkAvowal(bubbles: readonly string[], fanSinceHer: string | undefined): GuardViolation[] {
  if (fanSinceHer === undefined) return [];
  const his = normalise(fanSinceHer);
  const yesAvows = ASKS_MACHINE.test(his);
  const noAvows = ASKS_REAL.test(his) || ASKS_NOT_HUMAN.test(his);
  if (!yesAvows && !noAvows) return [];
  const whole = normalise(bubbles.join(' '));
  if (MOCKS.test(whole)) return [];
  const said = withoutTails(
    whole
      .replace(/[^\p{L}' ]/gu, ' ')
      .replace(/\s+/gu, ' ')
      .trim(),
  );
  const avows = (yesAvows && YES.test(said)) || (noAvows && NO.test(said));
  return avows ? [{ code: 'ai_disclosure', severity: 'blocking', bubbleIndex: 0, match: said }] : [];
}
