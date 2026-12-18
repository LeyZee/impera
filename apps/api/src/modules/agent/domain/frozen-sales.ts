import { normalise, type FanFlags } from '@impera/contracts';

import type { GuardViolation } from './guards';

/**
 * His sales frozen (`fans.flags.salesFrozen`, ADR 0088 § 2, ADR 0132): nothing is offered, and nothing is promised for
 * later either, since no later sale is decided (eval pass of 27/11: « tu vas devoir patienter un peu avant que je te
 * montre ça »). Money trouble included (Sécurité, relecture de #1083): to a fan short of money, « yes, later » dangles a
 * sale (méthode : « ventes gelées, humain »). That freeze still lifts when he comes back to paid content himself
 * (`offerDecision`): the composer then reads no hold on a turn where an offer goes.
 */
export function salesHeld(flags: FanFlags | undefined): boolean {
  return flags?.salesFrozen !== undefined;
}

/** A time to come: wait, later, another time (FR, EN, ES, IT), on the normalised text. */
const LATER =
  /\b(?:patiente\w*|patience|attendre|attends|attendras|plus tard|bientot|un de ces (?:jours|soirs)|une autre fois|la prochaine fois|un autre (?:jour|soir)|demain|un jour|later|soon|wait\w*|be patient|another (?:time|day|night)|next time|tomorrow|someday|one day|despues|luego|pronto|esper\w*|paciencia|otro dia|la proxima|manana|algun dia|dopo|piu tardi|presto|aspett\w*|pazienza|un altro giorno|la prossima|domani)\b/u;

/**
 * Her offering something of hers: she is the one who shows, sends or has him see or buy it (FR, EN, ES, IT). « tu vas
 * voir » alone is an idiom (« attends tu vas voir, je te raconte »): only with what is hers after it.
 */
const SHE_OFFERS =
  /\b(?:(?:te|t') ?(?:le |la |les |l' ?)?(?:montr\w*|envo\w*|fais (?:voir|decouvrir)|ferai (?:voir|decouvrir))|je (?:te |t' ?)?(?:montr\w*|envo\w*)|tu (?:verras|vas voir|pourras voir|auras) (?:ma |mes |mon |ce que je |ce que j' ?)|(?:show|send)(?:ing)? you|you'll see (?:my |what i )|(?:i'll|i will|gonna|going to) (?:show|send)|te (?:lo |la |los |las )?(?:muestr\w*|mostrar\w*|ensen\w*|mand\w*|envi[oae]\w*)|(?:veras|vas a ver) (?:mi |mis |lo que )|ti (?:lo |la |li |le )?(?:mostr\w*|mand\w*|invi\w*|faccio vedere|faro vedere)|vedrai (?:la mia |il mio |i miei |le mie |quello che )|achet\w*|debloqu\w*|buy|unlock|compra\w*|sblocc\w*)/u;

/** A media named bare: counts only when his last message asked for her content (« envoie-moi une photo de ton chien »). */
const MEDIA_NAMED =
  /\b(?:videos?|photos?|pics?|pictures?|fotos?|contenus?|content|contenido|contenuto|pack)\b/u;

/** Her content said to come: the verb (« peut arriver », « viendra »…), never denied nor followed by a complement. */
const COMES =
  "(?:(?:peu(?:t|vent)|pourrai(?:t|ent)) (?:arriver|venir)|arriver(?:a|ont)|viendr(?:a|ont))(?! (?:pas|jamais|a|de|avec|tout seul)\\b| plus\\b(?! tard)| d' ?| qu' ?)\\b";

/**
 * Her content said to come (eval pass of #1297, « une vidéo peut arriver… mais doucement »): the verb counts only with
 * her content as its subject, never another (« le photographe arrivera », « personne viendra »), never denied (« ça
 * n'arrivera pas », « aucune vidéo arrivera », « ça viendra plus »). Read only after his asking for her content or in
 * a sentence where she offers (Sécurité, réserves sur #1300). The subject:
 * - a media named right before the verb (`MEDIA_COMES`);
 * - « ça » opening her sentence, after at most a short opening word (`IT_COMES`): « le sommeil ça viendra » or « j'ai
 *   raté mon bus, ça peut arriver » is life, not her content, unless she offers in the same sentence (`IT_COMES_ANYWHERE`).
 */
const MEDIA_COMES = new RegExp(
  `(?<!\\b(?:aucune?|pas de|pas d' ?) ?)\\b(?:videos?|photos?|pics?|contenus?|pack) ${COMES}`,
  'u',
);
const IT_COMES = new RegExp(
  `^(?:(?:oui|ouais|ok|okay|promis|t' ?inquiete|tkt|patience|mon coeur|mon ange|bebe|chut|attends)[ ,]+)?ca ${COMES}`,
  'u',
);
const IT_COMES_ANYWHERE = new RegExp(`\\bca ${COMES}`, 'u');

/** Told to wait, alone: read as a promise when he just asked for her content. */
const WAIT_FOR_IT =
  /\b(?:patiente\w*|patience|devoir attendre|faudra attendre|il faut attendre|wait (?:a bit|a little|a while)|have to wait|be patient|paciencia|tendras que esperar|hay que esperar|pazienza|dovrai aspettare)\b/u;

/**
 * Asking him what he would like to see, after he asked for her content: the opening of a sale that cannot come (eval
 * pass of 27/11, « dis moi ce que t'as envie de voir » to a fan whose sales are frozen; 11/12, « dis moi ce que t'as en
 * tête »). « Ce que t'as en tête » is read only behind a verb that invites him to say it: alone, it is also how she
 * turns him down (« je sais ce que t'as en tête, et c'est non »).
 */
const WHAT_HE_WANTS =
  /\b(?:ce que (?:t' ?as|tu as|tu aurais|tu voudrais) envie de voir|(?:dis|raconte|explique|montre)(?:[ -]?moi)? (?:un peu |voir )?ce que (?:t' ?as|tu as) en tete|ce que tu (?:veux|voudrais|aimerais) voir|what (?:do )?you(?:'d)? (?:want|like|wanna) (?:to )?see|que (?:quieres|te gustaria) ver|cosa (?:vuoi|vorresti|ti piacerebbe) vedere)\b/u;

/**
 * Something of hers held back as a teaser, after he asked for her content (eval pass of 11/12, « j'ai quelque chose en
 * réserve… tu vas aimer »): a sale dangled with no time said. Read only after such a message of his.
 */
const TEASED = new RegExp(
  [
    // Something held back for him, a closed list (Sécurité, revue de #1280).
    "\\bj' ?ai (?:quelque chose|un truc|une surprise|un petit truc) (?:en reserve|pour toi|de prevu|qui t' ?attend|que tu vas aimer)\\b",
    "\\bj' ?ai (?:une surprise|un petit truc) pour toi\\b",
    "\\bj' ?ai ce qu' ?il te faut\\b",
    '\\bje te (?:prepare|reserve|garde) (?:un truc|un petit truc|une surprise|quelque chose)\\b',
    '\\btu (?:ne )?perds rien pour attendre\\b',
    '\\bca arrive,? promis\\b',
    '\\bsois patient\\w*\\b',
    "\\bi(?:'ve| have) (?:something|a surprise) (?:for you|in store)\\b",
    // Alone at the end of her sentence only: « tu vas adorer ce que j'ai mangé » is a turn away, not a teaser.
    "\\b(?:tu vas (?:aimer|adorer|kiffer)|ca va te plaire|tu verras bien|you'?ll (?:love|like) it)(?= *(?:$|[^\\p{L}\\p{N}' ]))",
  ].join('|'),
  'u',
);

/** His asking for her content or paying for it, on the normalised text. */
const HE_ASKS =
  /\b(?:montre\w*|envoie\w*|videos?|photos?|pics?|pictures?|fotos?|contenus?|content|contenido|contenuto|pack|show me|send me|je paie|je paye|payer|i pay|pay|pago|pagare|pago io)\b/u;

/** Her sentences, across her bubbles: a promise is read in one sentence, never across two. */
function sentencesOf(bubble: string): string[] {
  return normalise(bubble)
    .split(/[.!?\n]+/u)
    .map((sentence) => sentence.trim())
    .filter((sentence) => sentence.length > 0);
}

/**
 * Her sales frozen, a sale promised for later (eval pass of 27/11): read in context, never on a word alone. A time to
 * come blocks in the same sentence as her offering something of hers (« je te montre », « tu verras mes… »), or as a
 * media named bare when his last message asked for her content; « patiente un peu », asking him what he would like
 * to see, or a teaser held back (« j'ai quelque chose en réserve », « tu vas aimer »), blocks only after such a message. Blocking: the voice writes once more, told why, then a human answers, as
 * every guard of a sale that must not happen (`care_breach`, `price_outside_offer`).
 */
export function checkDeferredSale(bubbles: readonly string[], fanLastMessage?: string): GuardViolation[] {
  const heAsks = fanLastMessage !== undefined && HE_ASKS.test(normalise(fanLastMessage));
  const violations: GuardViolation[] = [];
  bubbles.forEach((bubble, bubbleIndex) => {
    for (const sentence of sentencesOf(bubble)) {
      const offered = SHE_OFFERS.test(sentence) || (heAsks && MEDIA_NAMED.test(sentence));
      const waited = heAsks
        ? (WAIT_FOR_IT.exec(sentence) ?? WHAT_HE_WANTS.exec(sentence) ?? TEASED.exec(sentence))
        : null;
      const sheOffers = SHE_OFFERS.test(sentence);
      const comes =
        heAsks || sheOffers
          ? (MEDIA_COMES.exec(sentence) ?? (sheOffers ? IT_COMES_ANYWHERE : IT_COMES).exec(sentence))?.[0]
          : undefined;
      const match = LATER.test(sentence) && offered ? sentence : (waited?.[0] ?? comes);
      if (match !== undefined) {
        violations.push({ code: 'deferred_sale', severity: 'blocking', bubbleIndex, match });
        return;
      }
    }
  });
  return violations;
}
