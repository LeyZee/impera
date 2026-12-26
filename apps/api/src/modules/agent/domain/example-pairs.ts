import { normalise, type BriefIntent, type Language, type VoiceExamplePair } from '@impera/contracts';

import { checkExplicit, checkVoiceOutput, checkYouthWords, isBlocked, type GuardSettings } from './guards';

/**
 * Her voice shown, not described (audit de personnalité du 03/12): a few of her real exchanges, chosen by code for the
 * moment the brain read, given to the voice as « he writes / she answers ». Generic: any creator's bank, none in code.
 */

/** How many of her exchanges one turn shows at most, and at least when her bank holds enough. */
export const EXAMPLE_PAIRS_MAX = 8;
export const EXAMPLE_PAIRS_MIN = 6;

/** One exchange as the voice reads it, with its place in her bank (named in `llm_calls`, ADR 0102 § 6). */
export interface ChosenExamplePair {
  readonly index: number;
  readonly fan: string;
  readonly reply: string;
}

export interface ExamplePairsFor {
  /** The moment the brain read in his message; absent (a follow-up, no brief), only her everyday exchanges. */
  readonly intent?: BriefIntent;
  /** His adult age is confirmed and he did not ask for nothing explicit: an explicit exchange may be shown. */
  readonly explicitAllowed: boolean;
  /** Her hard guards: an exchange they would block is never shown, as for her bank of corrections (ADR 0102 § 4). */
  readonly guardSettings: GuardSettings;
  /** The language she writes in this turn: only exchanges in it are shown (ADR 0168 § 3). */
  readonly language: Language;
  /** Her first spoken language, the language of an exchange that names none. */
  readonly defaultLanguage: Language;
  /** Turns the choice from one turn to the next, so the same few never fix her voice (ADR 0102, « à surveiller »). */
  readonly turn: number;
  /**
   * What he just wrote: within his moment, the exchanges that share its words come first (« pour telle situation, elle
   * répond comme ça », Charles 23/12/2026), the rotation after them. Absent, the rotation alone.
   */
  readonly fanText?: string;
}

/** The moments whose exchanges fill a turn whose own moment has too few: her everyday voice. */
const EVERYDAY: readonly BriefIntent[] = ['small_talk', 'flirt', 'kyc_answer', 'other'];

/** The list from `start`, wrapping around: the same bank, another first exchange. */
function rotated<T>(items: readonly T[], start: number): T[] {
  if (items.length === 0) return [];
  const at = ((start % items.length) + items.length) % items.length;
  return [...items.slice(at), ...items.slice(0, at)];
}

// Words that say nothing of a subject, in the languages she writes most; short words are dropped anyway.
const EMPTY_WORDS = new Set([
  'alors',
  'aussi',
  'avec',
  'avoir',
  'bien',
  'comme',
  'dans',
  'donc',
  'elle',
  'encore',
  'etait',
  'etre',
  'fait',
  'faire',
  'juste',
  'mais',
  'meme',
  'moins',
  'ouais',
  'plus',
  'pour',
  'quand',
  'quoi',
  'rien',
  'sont',
  'suis',
  'tout',
  'toute',
  'tous',
  'tres',
  'trop',
  'vais',
  'vraiment',
  'about',
  'have',
  'just',
  'that',
  'this',
  'what',
  'with',
  'your',
]);

/** The words of a text that carry its subject: four letters or more, cut to five (« journée », « journées »). */
function subjectWords(text: string): ReadonlySet<string> {
  return new Set(
    normalise(text)
      .split(/[^a-z0-9]+/u)
      .filter((word) => word.length >= 4 && !EMPTY_WORDS.has(word))
      .map((word) => word.slice(0, 5)),
  );
}

/** The exchanges in rotation order, those whose fan side shares the most words with his message first. */
function closestFirst<T extends { readonly fan: string }>(
  items: readonly T[],
  fanText: string | undefined,
): T[] {
  if (fanText === undefined) return [...items];
  const his = subjectWords(fanText);
  if (his.size === 0) return [...items];
  const shared = (pair: T): number => [...subjectWords(pair.fan)].filter((word) => his.has(word)).length;
  return items
    .map((pair, order) => ({ pair, order, score: shared(pair) }))
    .sort((a, b) => b.score - a.score || a.order - b.order)
    .map(({ pair }) => pair);
}

/**
 * His side of an exchange naming a child, a minor or youth: never shown, whatever she answered. His other hard lines (a
 * contact asked, a meeting) stay, since her answer to them is the example.
 */
function touchesMinor(fan: string, settings: GuardSettings): boolean {
  return (
    checkVoiceOutput([fan], settings).some((violation) => violation.code === 'minor_reference') ||
    checkYouthWords([fan], true).length > 0
  );
}

/**
 * The exchanges of her bank this turn shows: those of his moment first, the closest to his message ahead, then her everyday
 * ones until the minimum, never past the maximum; never one her hard guards block, never an explicit one before his age allows it.
 */
export function pickExamplePairs(
  bank: readonly VoiceExamplePair[],
  of: ExamplePairsFor,
): ChosenExamplePair[] {
  const usable = bank
    .map((pair, index) => ({ ...pair, index }))
    .filter(
      (pair) =>
        (pair.language ?? of.defaultLanguage) === of.language &&
        (of.explicitAllowed || checkExplicit([pair.fan, pair.reply]).length === 0) &&
        !isBlocked(checkVoiceOutput([pair.reply], of.guardSettings)) &&
        !touchesMinor(pair.fan, of.guardSettings),
    );
  const own = of.intent === undefined ? [] : usable.filter((pair) => pair.situation === of.intent);
  const everyday = usable.filter((pair) => pair.situation !== of.intent && EVERYDAY.includes(pair.situation));
  const first = closestFirst(rotated(own, of.turn), of.fanText).slice(0, EXAMPLE_PAIRS_MAX);
  const fill = rotated(everyday, of.turn).slice(0, Math.max(0, EXAMPLE_PAIRS_MIN - first.length));
  return [...first, ...fill].map(({ index, fan, reply }) => ({ index, fan, reply }));
}

/** The id of an exchange in `llm_calls`: its place in her bank, apart from her corrections' ids. */
export const examplePairId = (index: number): string => `pair:${String(index)}`;
