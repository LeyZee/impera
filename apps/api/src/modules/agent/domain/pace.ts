/**
 * The pace of getting to know him (Playground, Charles 16/11): no questionnaire. She stays on what he just said while
 * it lives, and how much she asks follows how much he writes. Code measures his words and her own habits; the voice
 * only reads the hints it gets (CLAUDE.md rule 3).
 */

/**
 * At most this many words, he writes little: she writes little too, and asks only when the conversation does not go on
 * by itself (Charles 21/11: no question every message, the questionnaire effect).
 */
const QUIET_WORDS = 6;
/** At least this many words, he tells a lot: she bounces on it, asking little. */
const TALKATIVE_WORDS = 25;
/** An emoji in each of her last turns is a tic: she leaves it out this time. */
const EMOJI_STREAK = 2;

export const QUIET_FAN_HINT = 'il écrit peu : elle écrit court aussi';
/**
 * Her last answer asked him something: not a second question in a row (Charles 21/11), unless it bounces on what he just
 * said (Charles 25/12/2026: « j'ai repris la guitare » answered without a word asked made her sound absent).
 */
export const BOUNCING_QUESTION_HINT =
  'elle lui a posé une question à son dernier message : elle réagit d’abord à ce qu’il vient de dire ou le taquine ; une nouvelle question seulement si elle rebondit là-dessus, jamais pour changer de sujet';
/** Her last two answers both asked him something: none this time. */
export const NO_QUESTION_HINT =
  'elle lui a posé une question à ses deux derniers messages : pas de question cette fois, elle réagit à ce qu’il vient de dire ou le taquine';
export const TALKATIVE_FAN_HINT = 'il raconte volontiers : rebondis sur ce qu’il dit';

const EMOJI = /\p{Extended_Pictographic}/gu;

const wordsOf = (text: string): number =>
  text.split(/\s+/u).filter((word) => /[\p{L}\p{N}]/u.test(word)).length;

function emojisOf(texts: readonly string[]): Set<string> {
  return new Set(texts.flatMap((text) => text.match(EMOJI) ?? []));
}

/**
 * The hints for her answer: how much to ask, from the words of his message(s) since her last answer, and the emojis
 * she used in each of her last turns, to leave out now. Her turns are her messages between two of his, oldest first.
 */
export function paceHints(
  fanText: string,
  herTurns: readonly (readonly string[])[],
  natural = false,
): string[] {
  const words = wordsOf(fanText);
  const asked = (turn: readonly string[] | undefined) => turn?.some((text) => text.includes('?')) === true;
  // Two in a row is the motif he would notice; one alone only asks that the next bounces on his words, and nothing at
  // all in her natural form (Charles 10/12/2026).
  const herLastAsked = asked(herTurns.at(-1));
  const asking =
    herLastAsked && asked(herTurns.at(-2))
      ? [NO_QUESTION_HINT]
      : herLastAsked && !natural
        ? [BOUNCING_QUESTION_HINT]
        : words <= QUIET_WORDS
          ? [QUIET_FAN_HINT]
          : words >= TALKATIVE_WORDS
            ? [TALKATIVE_FAN_HINT]
            : [];
  const last = herTurns.slice(-EMOJI_STREAK);
  if (last.length < EMOJI_STREAK) return asking;
  const [first, ...rest] = last.map(emojisOf);
  const tics = [...(first ?? [])].filter((emoji) => rest.every((turn) => turn.has(emoji)));
  return tics.length === 0 ? asking : [...asking, `pas de ${tics.join(' ')} cette fois, varie`];
}

/** His words for this test: lower case, accents off, curly apostrophes made straight. */
function plainOf(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{Mn}/gu, '')
    .replace(/[’`]/gu, "'");
}

/**
 * He asks her to talk about herself: what she does in life, her passions, who she is (Charles 10/12/2026 : « elle peut
 * écrire un message plus long quand le sujet s'y prête »). French and English, the languages his asking is read in.
 */
const ABOUT_HER = new RegExp(
  [
    "\\b(?:tu fais|tu fai|tu fait|qu'est[- ]ce que tu fais|que fais[- ]tu|tu bosses?) (?:quoi )?(?:dans la vie|comme (?:taf|travail|boulot|metier|etudes?)|de (?:tes|ta) (?:journees?|vie|temps libre))",
    "\\b(?:tes|t'as des|tu as des|c'est quoi tes|quelles sont tes|quels sont tes) (?:passions?|hobbies|hobbys|loisirs|centres d'interet)\\b",
    '\\bparle[- ]moi (?:un peu |plus )?de toi\\b',
    '\\braconte[- ]moi (?:un peu |plus )?(?:ta vie|toi|qui tu es)\\b',
    "\\bdis[- ]m'en plus sur toi\\b",
    "\\b(?:t'es qui|qui es[- ]tu|tu es qui)\\b",
    "\\b(?:tu aimes|t'aimes|tu kiffes) faire quoi\\b",
    '\\btell me (?:more )?about (?:yourself|you)\\b',
    '\\bwhat do you do (?:for (?:a living|work|fun)|in life)\\b',
    '\\b(?:your|any) (?:hobbies|passions)\\b',
  ].join('|'),
  'u',
);

/**
 * He may be asking her something about herself: a question, or « et toi ». Only then may the brain's detail of her life
 * reach the voice (audit du 23/12/2026): offered every turn, she placed one every turn.
 */
export function mayAskHer(fanText: string): boolean {
  return fanText.includes('?') || /\b(?:et toi|and you)\b/u.test(plainOf(fanText)) || asksAboutHer(fanText);
}

/** Whether his message(s) since her last answer ask her to talk about herself. */
export function asksAboutHer(fanText: string): boolean {
  return ABOUT_HER.test(plainOf(fanText));
}
