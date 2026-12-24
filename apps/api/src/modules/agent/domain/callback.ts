import { normaliseWords } from '@impera/contracts';

import type { HistoryTurn } from './turn-history';

/** Her recent messages a callback is checked against: one she already made is never made again. */
const HER_WINDOW = 20;
/** A word that carries the detail, not the grammar around it. */
const KEY_WORD_MIN = 5;
const GRAMMAR = new Set([
  'alors',
  'apres',
  'avant',
  'avoir',
  'cette',
  'comme',
  'encore',
  'faire',
  'leurs',
  'notre',
  'parce',
  'quand',
  'toujours',
  'votre',
  'vraiment',
]);

function keyWords(text: string): string[] {
  return normaliseWords(text)
    .split(' ')
    .filter((word) => word.length >= KEY_WORD_MIN && !GRAMMAR.has(word));
}

/** Words compared by their first letters: « chaudière » and « chaudières », « répare » and « réparer » meet. */
const STEM = KEY_WORD_MIN;
const stem = (word: string): string => word.slice(0, STEM);

/** At least half the detail's words, by stem, in the text: the same detail said again. */
const carries = (text: string, keys: readonly string[]): boolean => {
  const stems = new Set(keyWords(text).map(stem));
  return keys.filter((key) => stems.has(stem(key))).length * 2 >= keys.length;
};

/**
 * The brain's callback, kept only when it is a real one (Charles 23/12/2026, comme la créatrice): a detail from earlier in
 * the conversation, turned into a joke or a tease. Dropped when it only echoes his last message (the voice never
 * repeats his words back), or when she already brought it up: never the same callback twice. Too short to tell, kept.
 */
export function freshCallback(
  callback: string | undefined,
  history: readonly HistoryTurn[],
): string | undefined {
  if (callback === undefined) return undefined;
  const keys = keyWords(callback);
  if (keys.length < 2) return callback;
  const hisLast = history.findLast((turn) => turn.from === 'fan');
  if (hisLast !== undefined && carries(hisLast.text, keys)) return undefined;
  const hers = history.filter((turn) => turn.from === 'creator').slice(-HER_WINDOW);
  return hers.some((turn) => carries(turn.text, keys)) ? undefined : callback;
}
