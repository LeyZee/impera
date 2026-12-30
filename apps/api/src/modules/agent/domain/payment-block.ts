import { normalise } from '@impera/contracts';

import type { SaleTroubleSeen } from './sale-trouble';
import { earlierFanTexts, type HistoryTurn } from './turn-history';

/**
 * « Ma carte ne passe pas » from a fan who never bought (Charles 24/12/2026: « c'est l'excuse facile »; paying on
 * Reveal is simple). She helps him once, shortly, and never says she doubts him; the same words again, still vague, are
 * a no to her step: no second help, no human called, nothing free. One who really wants to pay tries and tells what he
 * sees: he, like a fan who already paid, keeps the benefit of the doubt (`saleTroubleOutcome`). French, English,
 * Spanish and Italian.
 */
export type PaymentBlock = 'first' | 'excuse';

const BLOCKED = [
  // « ma carte passe pas », « le paiement est refusé », « la banque bloque ».
  /\b(?:carte|cb|paiement|banque|transaction)\b[^.!?]{0,30}\b(?:(?:passe|marche|fonctionne|veut|va) (?:toujours |vraiment |meme |encore )?(?:pas|plus)|refus\w*|bloqu\w*|rejet\w*|expire\w*|echou\w*)/,
  /\b(?:refus\w*|bloqu\w*|rejet\w*)\b[^.!?]{0,20}\b(?:carte|cb|paiement)\b/,
  // « j'arrive pas à payer », « je peux pas le débloquer ».
  /\b(?:arrive|reussis|parviens|peux) (?:toujours |meme )?(?:pas|plus) (?:a )?(?:la |le |les |l'|l )?(?:payer|debloquer|ouvrir|acheter|regler)\b/,
  // « ça marche pas », « ça s'ouvre pas », « ça bug ».
  /\b(?:ca|rien) (?:ne )?(?:(?:marche|passe|fonctionne|s'ouvre|se debloque|veut) (?:toujours |vraiment |meme |encore )?pas|bug\w*|plante)\b/,
  /\b(?:card|payment|bank)\b[^.!?]{0,30}\b(?:declin\w*|refus\w*|reject\w*|fail\w*|block\w*|(?:not|n't|won't) (?:work\w*|go\w*))/,
  /\b(?:it (?:doesn't|won't|isn't) (?:work\w*|open\w*)|(?:can't|cannot) (?:pay|unlock|open|buy))\b/,
  /\b(?:tarjeta|pago)\b[^.!?]{0,30}\b(?:no (?:pasa|funciona|va)|rechaz\w*|bloque\w*)|\bno (?:me funciona|puedo (?:pagar|abrir\w*|desbloquear\w*))\b/,
  /\b(?:carta|pagamento)\b[^.!?]{0,30}\b(?:non (?:passa|funziona|va)|rifiutat\w*|bloccat\w*)|\bnon (?:riesco a|posso) (?:pagare|aprir\w*|sbloccar\w*)\b/,
] as const;

/** His message says the payment itself fails, beyond asking how it works. Read only on a message about paying. */
export function saysPaymentBlocked(fanText: string): boolean {
  const text = normalise(fanText);
  return BLOCKED.some((pattern) => pattern.test(text));
}

// « ça me met … », « ça affiche … », « il y a écrit … », « un message d'erreur », « it says … ».
const TELLS_WHAT_HE_SEES =
  /\b(?:(?:ca|il|on) (?:me |m')?(?:met|affiche|marque|dit|demande)|(?:c'est|il y a|y a) (?:ecrit|marque)|(?:message|code) d'erreur|it (?:says|shows|asks)|error (?:message|code)|(?:me )?(?:sale|pone|dice) (?:que|un|error)|(?:mi )?(?:dice|esce|appare) (?:che|un|errore))\b/;

/** He tells what shows on his side: he tried, he does not only say it fails. */
export function tellsWhatHeSees(fanText: string): boolean {
  return TELLS_WHAT_HE_SEES.test(normalise(fanText));
}

/**
 * What code makes of a payment he says is blocked; `null` when it is none, or he already bought. It is the excuse
 * again once she helped him pay and he had said it before: in the messages read, or on a day too old to be read. Not
 * when he now tells what he sees: `null`, his trouble goes on as anyone's.
 */
export function paymentBlockOf(facts: {
  readonly intent: string | undefined;
  readonly fanText: string;
  readonly history: readonly HistoryTurn[];
  readonly saleTrouble: { readonly seen: SaleTroubleSeen; readonly hasBought: boolean } | undefined;
}): PaymentBlock | null {
  const { history, saleTrouble } = facts;
  if (facts.intent !== 'payment_help' || saleTrouble?.hasBought !== false) return null;
  if (!saysPaymentBlocked(facts.fanText)) return null;
  const helpedAt = saleTrouble.seen.paymentHelpAt;
  if (helpedAt === null) return 'first';
  const oldest = history[0]?.at;
  const outOfSight = oldest !== undefined && helpedAt < oldest;
  if (!outOfSight && !earlierFanTexts(history).some(saysPaymentBlocked)) return 'first';
  return tellsWhatHeSees(facts.fanText) ? null : 'excuse';
}
