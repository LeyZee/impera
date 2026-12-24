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
/** He feels someone else writes now, said on her or on how she writes; never « c'est plus toi que moi ». */
const SOMEONE_ELSE: readonly RegExp[] = [
  // « c'est plus toi », « c'est pas toi là », « c'est plus toi qui écris »; not « c'est pas toi sur la photo ».
  String.raw`(?:c est|c etait) (?:plus|pas) (?:vraiment )?toi(?: (?:la|hein|non|en fait|ca|du tout|qui (?:m |me )?${WRITES}.*))?$`,
  String.raw`c est (?:vraiment |bien |toujours )?toi qui (?:m |me )?${WRITES}\b`,
  String.raw`(?:t es|tu es) (?:plus|pas) (?:vraiment )?la meme(?: (?:fille|personne|qu avant|que d habitude|en ce moment|depuis .*))?$`,
  String.raw`(?:t as|tu as) (?:vraiment |trop |grave |tellement |bien )?change(?: (?:en ce moment|ces derniers temps|avec moi|je trouve|non|nan|ou quoi|toi))*$`,
  String.raw`(?:tu|t) (?:n )?${WRITES} (?:plus|pas) (?:vraiment )?(?:pareil|comme (?:avant|d habitude))\b`,
  String.raw`(?:tu|t) (?:me |m )?${WRITES} (?:differemment|bizarrement|autrement)\b`,
  String.raw`on dirait (?:que )?(?:c est )?(?:plus toi|pas toi|${OTHER})\b`,
  String.raw`${OTHER} qui (?:m |me |te )?${WRITES}\b`,
  String.raw`je parle (?:a|avec) ${OTHER}\b`,
  String.raw`\bis (?:this|it) (?:really |still )?you$`,
  String.raw`\byou re not the same\b`,
  String.raw`\bsomeone else (?:is )?(?:writing|answering|typing)\b`,
].map((pattern) => new RegExp(String.raw`(?:^| )${pattern}`, 'u'));
const WHO_ARE_YOU =
  /^(?:(?:mais|attends|euh|non) )*(?:t es qui|tu es qui|qui es tu|c est qui|je parle a qui)(?: (?:toi|la|en fait|au juste))*$/u;

/**
 * He says he is no longer talking to the same person (« c'est plus toi », « t'as changé »; ADR 0021, avenant du
 * 24/12): a human is told, or takes him when a chatter is on shift, and nothing is sold on this turn. Read by code, each
 * of his messages on its own: the brain only knows the question « es-tu une IA ». `turnsBefore` counts the messages of
 * the conversation before these.
 */
export function feelsSomeoneElse(texts: readonly string[], turnsBefore: number): boolean {
  return texts.some((text) => {
    const words = normaliseWords(text);
    return (
      SOMEONE_ELSE.some((pattern) => pattern.test(words)) ||
      (turnsBefore >= KNOWN_FROM_TURNS && WHO_ARE_YOU.test(words))
    );
  });
}
