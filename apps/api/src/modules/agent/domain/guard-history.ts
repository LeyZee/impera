import { normalise } from '@impera/contracts';

import { type GuardViolation } from './guard-settings';

/*
 * Her answer against what she already sent him: `repetition` and `closed_question_streak`. Split out of `guards.ts`,
 * which re-exports what other modules use.
 */

/** The text a repetition compares: normalised, without emojis or punctuation. */
function plain(text: string): string {
  return normalise(text)
    .replace(/[^\p{L}\p{N}' ]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Shorter than this, the same bubble twice is a « ok » or a « mdrr », not a repetition. */
const REPEATED_MIN_CHARS = 15;
// What she sent before the loaded history: a short ritual (« Dors bien toi ✨ ») comes back weeks later, as anyone's.
const SENT_BEFORE_MIN_CHARS = 25;
/** Her opening is its first two words: « coucou toi », « hey bébé ». */
const OPENING_WORDS = 2;
const OPENING_STREAK = 3;
/**
 * A formula she already used with him (lecture de la passe 1, 21/11): four words in a row met in one of her last
 * turns, or the same opening as one of them. Soft: her answer is rewritten once, then goes as it is.
 */
const REUSED_WORDS = 4;
const REUSED_TURNS = 6;
/**
 * A line of hers copied: seven words in a row of any message she already sent him, however far back (passe 2 du 26/11,
 * « tu penses à moi depuis tout à l'heure » said again). Soft, like a formula: rewritten once, then goes.
 */
const COPIED_WORDS = 7;

function wordRuns(text: string, size = REUSED_WORDS): string[] {
  const words = plain(text)
    .split(' ')
    .filter((word) => word !== '');
  return words
    .slice(0, Math.max(0, words.length - size + 1))
    .map((_, i) => words.slice(i, i + size).join(' '));
}

const openingOf = (turn: readonly string[]): string | undefined => {
  const words = plain(turn[0] ?? '')
    .split(' ')
    .filter((word) => word !== '');
  return words.length >= OPENING_WORDS ? words.slice(0, OPENING_WORDS).join(' ') : undefined;
};

// A question he answers with yes or no; an open one asks how, why, what (« raconte »).
const OPEN_QUESTION =
  /\b(quoi|comment|pourquoi|quel|quelle|quels|quelles|qu'est-ce|qu'est ce|ou|combien|quand|raconte|dis-moi|dis moi|parle-moi|parle moi|lequel|laquelle|qui)\b/;

/** The last question of a turn: undefined without one, true when it is closed. */
function closedQuestion(turn: readonly string[]): boolean | undefined {
  const questions = turn
    .flatMap((bubble) => bubble.split(/(?<=\?)/))
    .filter((part) => part.trim().endsWith('?'));
  const last = questions.at(-1);
  return last === undefined ? undefined : !OPEN_QUESTION.test(normalise(last));
}

/**
 * Against what she already sent him. A bubble sent again blocks: the same line twice to the same fan reads as a
 * machine (recette AGR-05). The same opening a third time in a row, a third closed question in a row in her last
 * turns stay soft: they serve the calibration first (P3-13).
 */
export function againstHistory(
  bubbles: readonly string[],
  turns: readonly (readonly string[])[],
  sentBefore: readonly string[],
): GuardViolation[] {
  const violations: GuardViolation[] = [];
  const recent = new Set(turns.flat().map(plain));
  const older = new Set(sentBefore.map(plain));
  bubbles.forEach((bubble, bubbleIndex) => {
    const text = plain(bubble);
    if (
      (text.length >= REPEATED_MIN_CHARS && recent.has(text)) ||
      (text.length >= SENT_BEFORE_MIN_CHARS && older.has(text))
    ) {
      violations.push({ code: 'repetition', severity: 'blocking', bubbleIndex, match: text });
    }
  });
  const copied = new Set([...sentBefore, ...turns.flat()].flatMap((text) => wordRuns(text, COPIED_WORDS)));
  bubbles.forEach((bubble, bubbleIndex) => {
    if (violations.some((v) => v.bubbleIndex === bubbleIndex)) return;
    const match = wordRuns(bubble, COPIED_WORDS).find((run) => copied.has(run));
    if (match !== undefined) violations.push({ code: 'repetition', severity: 'soft', bubbleIndex, match });
  });
  const opening = openingOf(bubbles);
  const lastOpenings = turns.slice(-(OPENING_STREAK - 1)).map(openingOf);
  if (
    opening !== undefined &&
    lastOpenings.length === OPENING_STREAK - 1 &&
    lastOpenings.every((previous) => previous === opening) &&
    !violations.some((v) => v.code === 'repetition' && v.bubbleIndex === 0)
  ) {
    violations.push({ code: 'repetition', severity: 'soft', bubbleIndex: 0, match: opening });
  }
  const lately = turns.slice(-REUSED_TURNS);
  const usedRuns = new Set(lately.flat().flatMap(wordRuns));
  const usedOpenings = new Set(lately.map(openingOf).filter((o) => o !== undefined));
  bubbles.forEach((bubble, bubbleIndex) => {
    if (violations.some((v) => v.code === 'repetition' && v.bubbleIndex === bubbleIndex)) return;
    const reused =
      wordRuns(bubble).find((run) => usedRuns.has(run)) ??
      (bubbleIndex === 0 && opening !== undefined && usedOpenings.has(opening) ? opening : undefined);
    if (reused !== undefined)
      violations.push({ code: 'repetition', severity: 'soft', bubbleIndex, match: reused });
  });
  const asked = [...turns.map(closedQuestion), closedQuestion(bubbles)].filter((q) => q !== undefined);
  if (closedQuestion(bubbles) === true && asked.length >= 3 && asked.slice(-3).every((closed) => closed)) {
    violations.push({ code: 'closed_question_streak', severity: 'soft' });
  }
  return violations;
}
