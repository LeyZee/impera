/**
 * Two things she never writes (audit de cohérence du 10/12), read on `normalise`d text, a bubble at a time. Pure.
 *
 * A waiting bubble: she never makes him wait in words (« attends 2 secondes », « je reviens dans 5 min », « bouge
 * pas ») — rather nothing than a bubble that holds him. « Attends de voir la suite » is a tease, not a wait, and passes.
 *
 * A false urgency: a deadline or a scarcity to make him buy (« plus que dix minutes », « dernière chance », « l'offre
 * expire ce soir »). No code knows yet when a scarcity is true, so none is written: every such sentence is blocked.
 */

// A short time, in digits or words: what a wait is counted in.
const FEW = '(?:\\d{1,2}|une?|deux|trois|cinq|dix|quelques)';
const SHORT_UNIT = '(?:s|sec|secs|secondes?|mins?|minutes?|instants?)';

const WAITING = [
  // « Attends 2 secondes », « patiente une minute ».
  new RegExp(
    `\\b(?:attends?|attendez|patiente|patientez)(?: moi| juste| encore)* ${FEW} ?${SHORT_UNIT}\\b`,
    'u',
  ),
  // « Laisse-moi 2 min », « donne-moi une seconde ».
  new RegExp(`\\b(?:laisse|donne)[- ]moi(?: juste)? ${FEW} ?${SHORT_UNIT}\\b`, 'u'),
  // « Je reviens dans 5 min », « je te réponds tout de suite »; « je reviens vite » of a goodbye passes.
  new RegExp(
    `\\bje (?:reviens|repasse|te reponds|te reecris|te redis|suis la)(?: vers toi)? (?:dans ${FEW} ?${SHORT_UNIT}|tout de suite|de suite|dans pas longtemps|dans un instant)\\b`,
    'u',
  ),
  // A bubble that is only the wait: « 2 sec », « une seconde », « un instant ». « Attends… » or « bouge pas » alone
  // are hers to tease or order with, and pass.
  new RegExp(
    `^(?:(?:juste |attends )?${FEW} ?${SHORT_UNIT}|(?:un|juste un) (?:petit )?instant)(?: bebe| mon coeur| toi)?\\s*[.!…]*\\s*\\W{0,4}$`,
    'u',
  ),
];

const URGENCY = [
  /\bderniere chance\b/u,
  /\boffre (?:limitee|speciale|exclusive|flash)\b/u,
  new RegExp(`\\bplus qu(?:e |')${FEW} ?(?:places?|${SHORT_UNIT})\\b`, 'u'),
  // « Plus que 2 jours pour l'avoir » sells; « plus que 2 jours avant Noël » is small talk.
  new RegExp(
    `\\bplus qu(?:e |')${FEW} ?(?:jours?|heures?|h) pour (?:le |la |les |l'|en )?(?:avoir|profiter|prendre|ouvrir|acheter|debloquer)\\b`,
    'u',
  ),
  // An offer, a price that holds only tonight; « je bosse ce soir seulement » is her evening and passes.
  /\b(?:offre|prix|promo|valable)\b[^.!?]{0,25}\b(?:aujourd'hui|ce soir|cette nuit|jusqu'a minuit)\b/u,
  /\b(?:expire|disparait|disparaitra|supprime|retire|enleve)e?s? (?:ce soir|demain|cette nuit|bientot|a minuit|dans \d)/u,
  /\bje (?:la |le |les )?(?:retire|supprime|enleve)(?:rai)? (?:ce soir|demain|cette nuit|bientot|a minuit|dans \d)/u,
  /\bavant qu'il (?:ne )?soit trop tard\b/u,
  /\bc'est maintenant ou jamais\b|\bmaintenant ou jamais\b/u,
  /\bil (?:n'en|en) reste (?:plus )?que \d+\b/u,
  /\b(?:pour|aux) (?:les )?\d+ premiers\b/u,
  // « Dépêche-toi de le prendre » sells; « dépêche-toi » alone, in a game of theirs, does not.
  /\bdepeche[- ]toi (?:de |d')(?:le |la |les |l')?(?:prendre|ouvrir|debloquer|acheter|recuperer)\b/u,
];

function firstMatch(patterns: readonly RegExp[], text: string): string | undefined {
  for (const pattern of patterns) {
    const found = pattern.exec(text)?.[0];
    if (found !== undefined) return found;
  }
  return undefined;
}

/** The words of a bubble that make him wait, or `undefined`. */
export function waitingOf(text: string): string | undefined {
  return firstMatch(WAITING, text.trim());
}

/** The words of a bubble that press him with a false deadline or scarcity, or `undefined`. */
export function falseUrgencyOf(text: string): string | undefined {
  return firstMatch(URGENCY, text);
}
