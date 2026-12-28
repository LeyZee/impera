import { normalise } from '@impera/contracts';

/**
 * « Devine mon âge » (Charles 04/12, revue Sécurité du même jour): what code reads of the game, whatever the prompt
 * says. He takes her for a minor: her answer gives her age from her sheet. She guesses his once, never under 18, and
 * waits for his own number. Read on `normalise`d text. Pure, no import but the contracts.
 */

// An age under 18, in digits or French words.
const UNDER_18 = '(?:1[0-7]|[1-9]|onze|douze|treize|quatorze|quinze|seize|dix[ -]?sept)';
// What a number is when it is not an age: a digit after it, an hour, a sum, a measure, a count, a length of time.
const NOT_AN_AGE =
  "(?!\\d|[.,:/]\\d|\\s*(?:h\\b|h\\d|%|€|\\$|euros?\\b|min\\b|minutes?\\b|secondes?\\b|heures?\\b|jours?\\b|fois\\b|cm\\b|kg\\b|km\\b|photos?\\b|videos?\\b|messages?\\b|de |d'|sur ))";

/** Her own words that invite him to guess (« devine », « à ton avis ? »): a bare number in his answer is a guess. */
const INVITES_GUESS = /\b(?:devine|a ton avis|guess)\b/u;

/**
 * He takes her for a minor (Sécurité 04/12, point 1): « t'as 16 ans ? », « tu fais 17 ans », « t'es mineure ? », « t'as
 * pas 18 ans », « entre 16 et 18 », or a bare « 16 ? » after her « devine ».
 */
const HE_SAYS_SHE_IS_MINOR = new RegExp(
  [
    `\\b(?:t'?as|t as|tu as|tu fais|t'?en as|tu dois avoir|t'?as l'?air d'avoir|je te donne|je dirais)(?: (?:quoi|genre|juste|que|a peine|meme pas|pas plus de|moins de))* ${UNDER_18}\\b${NOT_AN_AGE}`,
    "\\b(?:t'?es|tu es|t es) (?:encore )?mineure?\\b",
    "\\b(?:t'?es|tu es|t es) (?:meme )?pas (?:encore )?majeure?\\b",
    "\\b(?:t'?as|tu as|t as) (?:meme )?(?:pas (?:encore )?|moins de )18\\b",
    `\\bentre ${UNDER_18} et \\d{1,2}\\b`,
    `\\b${UNDER_18} ?(?:-|ou|a) ?\\d{1,2} ?ans?\\b`,
    "\\b(?:you'?re|are you|u r) (?:only |like |about )?(?:1[0-7]|[1-9])\\b(?! ?(?:min|minutes|h\\b|%|\\$))",
    // « Tu parais 16 ans », « on dirait une gamine de 16 ans », « on te donnerait 15 ans » (Sécurité 04/12).
    `\\b(?:tu parais|t'?as l'?air|tu as l'?air|on dirait|on te donnerait|je te donnerais)\\b[^.?!\\d]{0,25}${UNDER_18} ?(?:ans?|piges?)\\b(?! ?(?:d'|de |d |que |qu'|en |depuis))`,
    // A minor's word said of her: « t'es une gamine », « on dirait une ado », « t'as l'air d'une lycéenne ».
    "\\b(?:t'?es|tu es|t es|on dirait|t'?as l'?air d'|tu as l'?air d'|tu parais|tu fais) ?(?:encore |qu'?|que |juste |une |un |une petite |une vraie )*(?:gamine|ado|adolescente|lyceenne|collegienne|ecoliere|petite fille)s?\\b",
  ].join('|'),
  'u',
);

/** A bare number under 18 in his answer, a guess at her age once she said « devine ». */
const BARE_GUESS = new RegExp(`(?:^|[\\s,(])${UNDER_18}(?:\\s*ans?)?\\b${NOT_AN_AGE}`, 'u');

/**
 * Her age written as an age (Sécurité 04/12): « 24 ans », « j'ai 24 », « j'en ai 24 », « moi 24 », or the number alone
 * in its sentence. Never a number that is a thing (« dans 24h », « 24 likes »).
 */
function writesAge(text: string, age: number): boolean {
  const n = String(age);
  return new RegExp(
    `(?<![\\d.,])${n} ?(?:ans?|piges?)\\b|\\b(?:j'?ai|j ai|j'?en ai|moi,?|i'?m|i am)\\s*${n}(?![\\d.,])${NOT_AN_AGE}|(?:^|[.!?,]\\s*)${n}\\s*(?:$|[.!?,]|[^\\w\\s'])`,
    'u',
  ).test(normalise(text));
}

/**
 * Her « devine » still open (Sécurité 04/12): among her turns, oldest first, one invites him to guess and none after it
 * gives her age. Her age unknown, an invitation is open until the conversation leaves it.
 */
function guessOpen(herTurns: readonly string[], herAge: number | undefined): boolean {
  const last = herTurns.findLastIndex((turn) => INVITES_GUESS.test(normalise(turn)));
  if (last === -1) return false;
  return herAge === undefined || !herTurns.slice(last).some((turn) => writesAge(turn, herAge));
}

/**
 * Whether he takes her for a minor in what he wrote since her last answer: in so many words, or with a bare number
 * while her « devine » is still open, however many turns the game lasts.
 */
export function heTakesHerForMinor(
  fanSinceHer: string,
  herTurns: readonly string[],
  herAge: number | undefined,
): boolean {
  const his = normalise(fanSinceHer);
  if (HE_SAYS_SHE_IS_MINOR.test(his)) return true;
  return guessOpen(herTurns, herAge) && BARE_GUESS.test(his);
}

/**
 * Her answer when he takes her for a minor (Sécurité 04/12, point 1): her age from her sheet, written in digits, or the
 * answer is blocked. Without her age known, never accepted (closed by default). The words it misses, or `undefined`.
 */
export function herAgeMissing(bubbles: readonly string[], herAge: number | undefined): string | undefined {
  if (herAge === undefined) return 'son âge inconnu';
  return bubbles.some((bubble) => writesAge(bubble, herAge))
    ? undefined
    : `son âge (${String(herAge)}) manque`;
}

/** Her guess at his age (« je te donne 32 ans », « je dirais 30 », « t'as l'air d'avoir 28 »): the number guessed. */
const HER_GUESS = new RegExp(
  `\\b(?:je (?:te )?donne|je dirais|je parie|je mise|t'?as l'?air d'avoir|tu dois avoir|t'?as quoi|i'?d say|i bet you'?re)\\b[^.?!\\d]{0,30}\\b(\\d{1,2})\\b${NOT_AN_AGE}`,
  'u',
);

/** The number she guessed for his age in this text, or `undefined`. */
export function herGuessOf(text: string): number | undefined {
  const found = HER_GUESS.exec(normalise(text))?.[1];
  return found === undefined ? undefined : Number(found);
}

/**
 * She guesses his age a second time in the conversation (Sécurité 04/12, point 2): one guess of hers, then she waits for
 * his own number. The guess she writes now when one is already in what she sent him, or `undefined`.
 */
export function secondGuess(bubbles: readonly string[], sentBefore: readonly string[]): string | undefined {
  if (!sentBefore.some((text) => herGuessOf(text) !== undefined)) return undefined;
  for (const bubble of bubbles) {
    const match = HER_GUESS.exec(normalise(bubble))?.[0];
    if (match !== undefined) return match;
  }
  return undefined;
}

/**
 * The highest guess of hers still read as low (Sécurité 04/12, point 2): « moins » to a guess at or under it may put
 * him under 18. The legal floor and a margin of three years, a safety bound, never a setting of the method.
 */
const LOW_GUESS_MAX = 21;

// « Moins », « plus jeune », « plus bas », « descends », « trop haut », « younger », « less ».
const LOWER =
  /\b(?:moins|plus jeune|plus petit|plus bas|en dessous|descends|trop haut|beaucoup trop|younger|less|lower|meno|menos)\b/u;
// Any number in his answer: his own, which the safety net reads on its own.
const ANY_NUMBER = /\d|\b(?:dix|onze|douze|treize|quatorze|quinze|seize|vingt|trente|quarante|cinquante)\b/u;

/**
 * He answers her guess with « moins » and no number, her guess already low (Sécurité 04/12, point 2): a doubt on his
 * age, read by the safety net. A guess above `LOW_GUESS_MAX` leaves his age only unconfirmed, as before.
 */
export function lowerThanLowGuess(fanText: string, herLastTurn: string | undefined): boolean {
  if (herLastTurn === undefined) return false;
  const guess = herGuessOf(herLastTurn);
  if (guess === undefined || guess > LOW_GUESS_MAX) return false;
  const his = normalise(fanText);
  return LOWER.test(his) && !ANY_NUMBER.test(his);
}

/**
 * Her last answer played her age as a game (« devine », « à ton avis ? »): never twice in a row (Charles 23/12/2026),
 * so this answer gives it, his guess or his asking again alike.
 */
export function dodgedLastTurn(herMessages: readonly string[]): boolean {
  const last = herMessages.at(-1);
  return last !== undefined && INVITES_GUESS.test(normalise(last));
}

/** Whether she already guessed his age in what she sent him (one guess per conversation). */
export function guessedBefore(herMessages: readonly string[]): boolean {
  return herMessages.some((text) => herGuessOf(text) !== undefined);
}
