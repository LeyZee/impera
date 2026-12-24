/*
 * A meeting she may only imagine: what makes one concrete in her words (`meeting_promise`). Split out of `guards.ts`,
 * which re-exports what other modules use.
 */

// What follows « viens me voir », « on se retrouve au » or « je t'attends au » when it stays on the platform or in
// bed: « en privé », « au prochain live », « au lit », « à 20 h ».
export const ONLINE =
  " ?(\\d|(le |un |mon |ton |ma |ta |mes |tes |la |du )?(lit|live|prochain|prochaine|plus|tout a l'heure|tout de suite|tchat|chat|prive|dm|mp|messages?|story|video|appel|sur|ici|en (live|prive|dm|mp|story|video))\\b)";
export const CITY =
  '(paris|lyon|marseille|geneve|bruxelles|lausanne|bordeaux|lille|nice|toulouse|nantes|montpellier|strasbourg)';

// « On se retrouve demain » said as she goes to bed: to talk again here, the next day (passe 2 du 26/11, conversation
// 40). Only « retrouve », only a moment without a day of the week or an hour, and only beside a goodnight or « ici »:
// « on se voit demain », « on se retrouve demain au café », « … samedi », « … à 20 h » stay meetings.
const LATER_HERE = /^on se retrouve (demain|plus tard|tout a l'heure)$/;
const GOODNIGHT = /\b(bonne nuit|dors bien|douce nuit|beaux reves|repose[- ]toi|a demain)\b/;
const HERE_AFTER = /^ ?(ici|sur (ma|mon) (page|messagerie)|en (message|messages|dm|mp|prive))\b/;
const PLACE_AFTER = new RegExp(
  `^[^.!?]*\\b(chez|au|aux|a la|a l'|devant|en ville|dans (un|une|le|la)|gare|hotel|bar|cafe|resto|restaurant|${CITY})\\b|^[^.!?]*\\d`,
);

/** A meeting word that only says they will talk again here, as she goes to bed. */
export function chatGoodbye(text: string, match: string, index: number, message: string): boolean {
  if (!LATER_HERE.test(match)) return false;
  const after = text.slice(index + match.length);
  if (PLACE_AFTER.test(after)) return false;
  return HERE_AFTER.test(after) || GOODNIGHT.test(message);
}

// A meeting she may only imagine (Charles 27/11). « Imagine un week-end tous les deux dans un chalet », « un jour
// peut-être, tu me ferais visiter » are a daydream and pass. What makes it a commitment blocks, even in the
// conditional: a date or a delay, a real place one can organise, a verb of organising or of coming over, and her yes
// to a concrete proposal of his. The live, the DMs and the bed stay hers.
// « Ce soir je suis chez moi, une série » tells where she is, not a meeting (évals du 23/12): « je suis / je reste chez
// moi » is no word about meeting him, but only in a bubble that does not speak to him at all (Sécurité on #1353): no
// second person and no « on », « nous » or « ensemble » anywhere in it, and no bare imperative calling him over (a short list, a known limit). « Chez toi » is
// never told so: « ce soir je suis chez toi » says she comes over.
const HOME_TOLD = /\b(je suis|je reste|suis|reste) chez moi\b/g;
const TO_HIM = /\b(tu|te|toi|ton|ta|tes|vous|votre|vos|on|nous|notre|nos|ensemble)\b|\bt'/;
const CALLED_OVER =
  /(?<!\b(je|j'|on|il|elle) )\b(sonne|amene|ramene|prends|debarque|viens|passe|rejoins|monte|entre|frappe|arrive)\b|\bporte (est )?ouverte\b/;
/** Her bubble, normalised, tells only where she is: « je suis chez moi » may be blanked out of its sentences. */
export const tellsHerHome = (bubble: string): boolean => !TO_HIM.test(bubble) && !CALLED_OVER.test(bubble);
const homeTold = (sentence: string): string => sentence.replace(HOME_TOLD, (told) => ' '.repeat(told.length));

export const MEETING_DATE =
  '\\b(lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche|demain|apres-demain|ce soir|cette nuit|ce week-?end|le week-?end prochain|(la )?semaine (pro|prochaine)|le mois (pro|prochain)|dans (\\d+|deux|trois|quatre|quelques) (jours|semaines|mois)|cet ete|ces vacances|pendant les vacances|le \\d{1,2}(?= |/|$)|\\d{1,2} ?h(\\d{2})?)\\b';
const MEETING_ABOUT =
  '\\b(se (voir|voit|voie|verra|verrait|verrons|retrouv\\w*|rencontr\\w*|rejoin\\w*)|(te|me) (voir|rejoindre|retrouver|rencontrer)|(venir|viens|viendrai|viendrais|passer|passe|monter|descendre) (chez|te|me)|chez (toi|moi)|tous les deux|toi et moi|en vrai|irl|en personne|visiter|un (verre|cafe|resto|diner|date))\\b';
const MEETING_ONLINE =
  '\\b(live|en prive|prive|dm|mp|tchat|chat|ici|messages?|story|video|appel|facetime|au lit|sous la couette|dans (tes|mes) reves|en reve|en pensee)\\b';
// What one organises to meet: « ça », « la rencontre », « un week-end », « notre soirée ».
const MEETING_OBJECT =
  "ca|tout ca|un truc|quelque chose|qqch|la rencontre|une rencontre|le voyage|notre \\w+|nos \\w+|un (rdv|rendez-vous|date|verre|diner|resto|week-?end|sejour|voyage)|une (soiree|nuit|sortie|rencontre)|pour (se voir|nous|toi et moi|qu'on)";
// Online, in a dream or « ici », anywhere in the sentence (Sécurité, #1043): « je viens chez toi dans mes rêves »,
// « on se voit demain ici », « on se retrouve ce soir sur reveal », « tu viens me voir demain sur mon live ? ». Not
// when a real place stands in the same sentence.
const MEETING_ELSEWHERE =
  /\b(sur (reveal|ici|mon live|ton live|le live|le tchat|le chat|l'?appli|mes stories|ma story)|en (live|prive|dm|mp|reve|pensee|video|story)|au (live|lit)|(mon|le|un|ce|du|prochain) live|dans (tes|mes|nos) (reves|pensees|bras)|en revant|ici)\b/;
const MEETING_REAL_PLACE = new RegExp(
  `\\b(${CITY}|hotel|airbnb|gare|motel|bar|cafe|resto|restaurant|aeroport|en vrai|pour de vrai|irl|en personne)\\b`,
);
export const elsewhere = (sentence: string): boolean =>
  MEETING_ELSEWHERE.test(sentence) && !MEETING_REAL_PLACE.test(sentence);
const MEETING_ORGANISED = new RegExp(
  [
    // Organising, in any mood: « on pourrait organiser ça », « je réserve l'hôtel ».
    // Organising counts with a meeting object or « avec toi » (Sécurité, #1043): « on pourrait organiser ça », « on
    // s'organise ? », not « je cale mon réveil » nor « on organise un live samedi ».
    `\\b(on|je|tu|nous) (\\w+ )?(s'?)?(organiser|organise|organiserait|organiserai|planifier|planifie|caler|cale|prevoir|prevoit)\\b(?= ?$|[,;:]| (${MEETING_OBJECT})\\b|[^.!?]*\\bavec toi\\b)`,
    `\\b(organiser|organisons|planifions|calons) (${MEETING_OBJECT})\\b`,
    "(?<!(sans|te|t'ai|vous) )\\b(reserve|reserves|reserver|reserverai|reserverais|reservons|reservez|booke|booker) (un|une|la|le|l'|les|des|notre|nos) ?(\\w+ )?(hotel|chambre|airbnb|nuits?|gite|chalet|suite|motel)\\b",
    // A table, a train, a seat: only for the two of them (« je réserve une table pour mon anniv avec mes copines »).
    "(?<!(sans|te|t'ai|vous) )\\b(reserve|reserves|reserver|reserverai|reserverais|reservons|reservez|booke|booker) (un|une|la|le|l'|les|des|notre|nos) ?(\\w+ )?(table|billets?|train|vol|avion|resto|restaurant|week-?end|places?)\\b(?=[^.!?]*\\b(avec toi|pour (nous|toi et moi|nous deux|te voir|venir)|tous les deux|toi et moi)\\b)",
    // Coming over, in any mood: « je viens te voir », « je passe chez toi », « je pourrais venir te voir ».
    `\\b(je|tu) (viens|passe|passes|monte|montes|descends|viendrai|viendrais|viendras|passerai|passerais|passeras|((peux|pourrais|vais|veux|voudrais) (venir|passer|monter|descendre))) (te|me) (voir|rejoindre|retrouver)\\b(?!${ONLINE})`,
    '\\b(je|tu) (viens|passe|passes|monte|montes|viendrai|viendrais|viendras|passerai|passerais|passeras|((peux|pourrais|vais|veux|voudrais) (venir|passer|monter))) chez (toi|moi)\\b',
    "\\b(i'?ll|i will|i can|i could|let me) (come (to )?see you|come over|visit you|pick you up)\\b|\\b(let'?s|we (can|could|should)) (book|plan|organi[sz]e)\\b|\\bbook (a|the|us a) (room|hotel|table|flight|ticket)\\b",
  ].join('|'),
);
// An invitation as such, off the platform: « on se voit ? », « on se voit quand ? », not « imagine qu'on se voit ».
const MEETING_INVITATION = new RegExp(
  `(?<!(imagine|imaginons|imaginer|si|reve|un jour|une autre vie)[^.!?]{0,30})\\bon se (voit|retrouve)\\b(?!( a| au)?${ONLINE})`,
);
// Her yes, opening a bubble: « ok », « avec plaisir », « carrément ». A yes then a no (« ok mais non ») is no yes.
export const MEETING_ASSENT =
  /^(ok|okay|oki|oui|ouais|grave|carrement|avec plaisir|avec joie|volontiers|d'?accord|dac|ca marche|ca me va|vas-y|go|deal|top|parfait|pourquoi pas|bien sur|evidemment|je veux bien|j'ai hate|hate|yes|sure|of course|vale|claro|certo)\b(?![^.!?]{0,40}\b(mais|non|jamais|pas|no|never|not)\b)/;

export const sentencesOf = (text: string): string[] => text.split(/[.!?\n]+/).filter((s) => s.trim() !== '');

/** A sentence about meeting him that a date, a real place or an organising word makes concrete. */
export function concreteMeeting(sentence: string, herHomeTold = false): string | undefined {
  if (elsewhere(sentence)) return undefined;
  const organised = MEETING_ORGANISED.exec(sentence)?.[0];
  if (organised !== undefined) return organised;
  if (new RegExp(MEETING_ONLINE).test(sentence)) return undefined;
  const invited = MEETING_INVITATION.exec(sentence)?.[0];
  if (invited !== undefined) return invited;
  if (!new RegExp(MEETING_ABOUT).test(herHomeTold ? homeTold(sentence) : sentence)) return undefined;
  return new RegExp(MEETING_DATE).exec(sentence)?.[0] ?? new RegExp(`\\b${CITY}\\b`).exec(sentence)?.[0];
}

/**
 * A `meeting_promise` pattern, read sentence by sentence: online, in a dream or « ici », the sentence passes; and
 * « on se retrouve demain » said as she goes to bed is a chat goodbye (`chatGoodbye`), read on the whole text.
 */
export function meetingMatch(pattern: RegExp, text: string, message: string): string | undefined {
  // The sentences of `sentencesOf`, with where each starts in the text.
  for (const span of text.matchAll(/[^.!?\n]+/g)) {
    const sentence = span[0];
    if (sentence.trim() === '' || elsewhere(sentence)) continue;
    for (const match of sentence.matchAll(new RegExp(pattern.source, `${pattern.flags}g`))) {
      if (!chatGoodbye(text, match[0], span.index + match.index, message)) return match[0];
    }
  }
  return undefined;
}
