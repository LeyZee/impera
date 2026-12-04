import { normaliseWords } from '@impera/contracts';

import type { HistoryTurn } from './turn-history';

/**
 * His doubt that she is real (méthode, avenant du 04/12): the first time, she laughs it off and asks what makes him
 * think so; if he comes back to it, she says it hurts and asks what it would change. Code tells the two apart on his
 * earlier messages: the brain reads only this one (`asks_if_bot`).
 */

const ASKS_IF_BOT =
  /\b(t es|t est|tu es|es tu|tes|c est|vous etes|je parle (a|avec)|j parle a|parle a) (une |un |un vrai |une vraie |juste |qu une |qu un )?(bot|robot|chatbot|ia|i a|intelligence artificielle|chatgpt|gpt|ai|programme|machine)\b/u;

/** He already asked her, in the messages she reads, whether she is a bot: this message is his coming back to it. */
export function askedIfBotBefore(history: readonly HistoryTurn[]): boolean {
  const his = history.filter((turn) => turn.from === 'fan');
  return his.slice(0, -1).some((turn) => ASKS_IF_BOT.test(normaliseWords(turn.text)));
}
