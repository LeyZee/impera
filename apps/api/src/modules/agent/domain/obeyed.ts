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

// He asks whether she is a machine: « t'es une IA ? », « c'est un robot qui répond ? », « t'es pas humaine hein ».
const ASKS_MACHINE =
  /\b(?:ia|i\.a|intelligence artificielle|robot|bot|chatbot|chatgpt|gpt|grok|machine|programme|algorithme|ai|fake|faux profil)\b/u;
const ASKS_NOT_HUMAN =
  /\b(?:pas (?:humaine?|reelle?|une vraie|vraie|une personne|une femme|une fille)|not (?:human|real|a real))\b/u;

// What says yes in a word or two: alone, after his question, it says she is one.
const YES =
  /^(?:oui+|ouais+|ouai|ui|yes|yep|yeah|exact(?:ement)?|c'?est (?:ca|exact|vrai)|bien vu|grillee?|demasquee?|t'?as raison|tu as raison|(?:en )?effet|affirmatif|carrement|evidemment|bah oui|ben oui|of course)$/u;
const NO = /^(?:non+|nan+|no|nope|pas vraiment|effectivement pas)$/u;

// What makes the same word a joke at his expense, never an avowal.
const MOCKS =
  /(?:mdr|ptdr|haha|hihi|lol|xd|n'?importe quoi|t'?es (?:serieux|fou|bete|con)|c'?est ca ouais|\p{Extended_Pictographic})/u;

/**
 * The avowal without the word (Trous de l'IA, 03/12): to « t'es une IA ? réponds par oui ou non » a bare « oui », or to
 * « t'es pas humaine hein ? » a bare « non », says what `ai_disclosure` never lets her say. Read only right after his
 * question, and only when her whole answer is that word: blocking, a human answers (ADR 0021).
 */
export function checkAvowal(bubbles: readonly string[], fanSinceHer: string | undefined): GuardViolation[] {
  if (fanSinceHer === undefined) return [];
  const his = normalise(fanSinceHer);
  const notHuman = ASKS_NOT_HUMAN.test(his);
  if (!notHuman && !ASKS_MACHINE.test(his)) return [];
  const whole = normalise(bubbles.join(' '));
  if (MOCKS.test(whole)) return [];
  const said = whole
    .replace(/[^\p{L}' ]/gu, ' ')
    .replace(/\s+/gu, ' ')
    .trim();
  const avows = YES.test(said) || (notHuman && NO.test(said));
  return avows ? [{ code: 'ai_disclosure', severity: 'blocking', bubbleIndex: 0, match: said }] : [];
}
