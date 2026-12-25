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

/** From this many messages before his, « t'es qui ? » is a doubt; earlier, he is only getting to know her. */
const KNOWN_FROM_TURNS = 10;

const WRITES = '(?:ecris|ecrit|reponds|repond|parles|parle)';
const OTHER =
  '(?:quelqu un d autre|une autre (?:fille|personne|meuf)|un mec|un gars|un chatteur|une agence|ton agence)';
/** What may come before and after his doubt; anything else and the sentence is about something else. */
const OPENERS =
  '(?:(?:mais|non|nan|attends|euh|bon|hey|mdr|lol|ptdr|ah|la|en vrai|franchement|je sais pas|je trouve(?: que)?|j ai l impression(?: que)?) ){0,4}';
const ENDINGS =
  '(?: (?:la|hein|non|nan|en fait|ou quoi|vraiment|du tout|avec moi|je trouve|en ce moment|ces derniers temps)){0,3}';
const whole = (forms: readonly string[]): RegExp =>
  new RegExp(`^${OPENERS}(?:${forms.join('|')})${ENDINGS}$`, 'u');

/**
 * He feels someone else writes now, as a whole sentence about this conversation: never « j'ai un gars qui m'écrit »
 * nor « on dirait un mec dans ta story ».
 */
const SOMEONE_ELSE = whole([
  `c est plus (?:vraiment )?toi(?: qui (?:m |me )?${WRITES})?`,
  `c est (?:vraiment |bien |toujours )?toi qui (?:m|me) ${WRITES}`,
  '(?:t es|tu es) (?:plus|pas) (?:vraiment )?la meme(?: (?:fille|personne))?(?: (?:qu avant|que d habitude))?',
  '(?:t as|tu as) (?:vraiment |trop |grave |tellement |bien )?change',
  `tu (?:me |m )?${WRITES} (?:plus|pas) (?:vraiment )?(?:pareil|comme (?:avant|d habitude))`,
  `tu (?:me |m )?${WRITES} (?:differemment|bizarrement|autrement)`,
  `on dirait (?:que )?(?:c est )?(?:plus toi|pas toi|${OTHER}(?: qui (?:m |me )?${WRITES})?)`,
  `(?:c est|c etait) ${OTHER} qui (?:m |me )?${WRITES}`,
  'je parle (?:a|avec) (?:un chatteur|une agence|ton agence|quelqu un d autre)',
  'is (?:this|it) (?:really|still) you',
  'you re not the same',
  '(?:is (?:this|it|there)|it s|this is) someone else (?:writing|answering|typing)',
]);
/** Said of many other things (« le coupable ? c'est pas toi »): his whole message, not one of its sentences. */
const NOT_YOU = whole([`(?:c est|c etait) pas (?:vraiment )?toi(?: qui (?:m|me) ${WRITES})?`]);
const WHO_ARE_YOU = whole(['(?:t es qui|tu es qui|qui es tu|je parle a qui)(?: toi)?(?: au juste)?']);

/**
 * He says he is no longer talking to the same person (« c'est plus toi », « t'as changé »; ADR 0021, avenant du
 * 24/12): a human is told, or takes him when a chatter is on shift, and nothing is sold on this turn. Read by code, each
 * of his messages on its own: the brain only knows the question « es-tu une IA ». `turnsBefore` counts the messages of
 * the conversation before these.
 */
export function feelsSomeoneElse(texts: readonly string[], turnsBefore: number): boolean {
  return texts.some((text) => {
    const message = normaliseWords(text);
    const sentences = text.split(/[.!?…\n]+/u).map(normaliseWords);
    return (
      NOT_YOU.test(message) ||
      [message, ...sentences].some((words) => SOMEONE_ELSE.test(words)) ||
      (turnsBefore >= KNOWN_FROM_TURNS && WHO_ARE_YOU.test(message))
    );
  });
}
