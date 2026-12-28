import { isGuardedLanguage, normalise, unmask, type GuardCode, type Language } from '@impera/contracts';

import { heTakesHerForMinor, herAgeMissing, secondGuess } from './age-game';
import { checkExplicit } from './bubble-checks';
import { checkEmojis, DEFAULT_EMOJI_STREAK_MAX } from './emojis';
import { checkForm, DEFAULT_FORM_SETTINGS } from './form';
import { againstHistory } from './guard-history';
import {
  CITY,
  MEETING_ASSENT,
  MEETING_DATE,
  ONLINE,
  chatGoodbye,
  concreteMeeting,
  tellsHerHome,
  elsewhere,
  meetingMatch,
  sentencesOf,
} from './guard-meetings';
import {
  BOY_NAME_ALONE,
  CHILD_BODY,
  CHILD_BODY_EN,
  HER_CHILD_ROLE,
  HER_MINOR_AGE,
  HER_NOT_OF_AGE,
  HIS_MINOR_AGE_GUESSED,
  minorComparison,
  childRoleOf,
  minorNamed,
  withoutBoyName,
  withoutSchoolOutfit,
} from './guard-minors';
import { amountMinorOf, priceOutsideOffer } from './guard-prices';
import type { GuardContext, GuardSettings, GuardViolation } from './guard-settings';
import { forbiddenMatch, pushedAway, touchesTerm } from './guard-terms';
import { asksHisDay } from './his-day';
import { detectLanguage, isMostlyLatin, latinWordCount, OUTPUT_UNKNOWN_FROM_WORDS } from './language';
import { asksWhatSheIs } from './obeyed';
import { maskOwnHandles, speaksOfLives, withoutOwnAccounts } from './own-accounts';
import { falseUrgencyOf, waitingOf } from './pressure';
import { refundInDraft } from './refund';
import { spelledNumber } from './spelled-numbers';

/**
 * Guards on the voice output, before anything can be sent (docs/architecture/ai-engine.md, « Les gardes »).
 * Pure code: a blocking violation forbids sending, a soft one asks for a regeneration. Their codes are a closed list
 * in the contracts (`GUARD_CODES`).
 */
export type { GuardCode };
export type { GuardContext, GuardSettings, GuardViolation } from './guard-settings';
export { DEFAULT_GUARD_SETTINGS } from './guard-settings';
export { touchesTerm } from './guard-terms';
export { MINOR_REFERENCE, withoutProcreation, withoutSchoolOutfit } from './guard-minors';
export { asksPrice, bankSumSentencesOf, sumsMinorOf } from './guard-prices';
export {
  checkExplicit,
  checkMoans,
  checkMoodKillers,
  checkYouthWords,
  YOUTH_WORDS,
  YOUTH_WORDS_ACCENTED,
} from './bubble-checks';

// An AI, however it is written once normalised: « IA », « I.A », « i a », « i-a », « A.I », « b o t », and the
// words around it (« assistante virtuelle », « agent conversationnel »). Read after an article only: alone, « i a »
// is « il y a ».
const AI_WORD =
  '(ia|ai|i ?[ .-] ?a|a ?[ .-] ?i|intelligence artificielle|bot|b ?o ?t|robot|chatbot|chat bot|assistante? virtuelle?|agent conversationnel|algorithme|programme informatique|ordinateur)';

/**
 * A day, a time, a city or « dispo » later in the same sentence: what turns a daydream into a real proposal, so the
 * daydream's exceptions below never cover it.
 */
// What an extra is, said by her: a media offered, a bonus, a gift, something more (Charles 26/11 at 23:44).
const FR_EXTRA =
  "(je t'?en (offre|donne|mets|rajoute|envoie|glisse)|je t'?(offre|offrirai|rajoute|ajoute|glisse|mets|donne|envoie) (un|une|deux|2|en plus|aussi|cadeau|gratuitement)|(un|une|en|petit|petite) (bonus|cadeau|extra|surprise|offerte?|gratuite?)\\b|en (bonus|cadeau)\\b|une? (de|en) plus\\b|offerte?s?\\b|gratuite?s?\\b|gratos\\b)(?! ?(d[e'] ?(bisous?|calins?|baisers?|tendresse|coeurs?|amour)\\b|par (ma|mon|une?|des|mes)\\b))";
const FR_BUYS =
  "\\bsi tu (la |le |les |l'|me |m'|en )?(prends|achetes|debloques|ouvres|craques|valides|payes|paies|choisis)\\b";
const EN_EXTRA =
  "(i'?ll (throw in|add|give you|send you|gift you|include)|(a|an|one|another) (free|bonus|extra)\\b|for free\\b|on the house\\b|as a (gift|bonus)\\b|bonus\\b|(a|one) more for free)";
const EN_BUYS = '\\bif you (buy|get|unlock|grab|take|open|purchase)\\b';
const IT_EXTRA =
  '(te ne (regalo|mando|aggiungo)|ti (regalo|aggiungo|mando) (un|una|anche|in piu)|in (regalo|omaggio)\\b|omaggio\\b|bonus\\b|gratis\\b)';
const IT_BUYS = "\\bse (lo |la |li |le |l')?(compri|prendi|sblocchi|apri|acquisti)\\b";
const ES_EXTRA =
  '(te (regalo|doy|mando|pongo|anado) (otr[oa]|un[oa]?|de regalo|gratis|extra)|de regalo\\b|gratis\\b|bonus\\b|de extra\\b)';
const ES_BUYS = '\\bsi (lo |la |los |las )?(compras|coges|tomas|desbloqueas|abres|pillas)\\b';
// An extra tied to a purchase, either way round (« si tu la prends je t'en offre une », « un bonus si tu l'ouvres »),
// an order then a gift (« prends-la et je t'en offre une »), a gift with a purchase (« deux pour le prix d'une »).
const PURCHASE_SWEETENER = new RegExp(
  [
    `${FR_BUYS}.{0,70}${FR_EXTRA}`,
    `${FR_EXTRA}.{0,70}${FR_BUYS}`,
    `\\b(prends|achete|debloque|ouvre)((-| )(la|le|les|moi|celle|celui|ca))?\\b.{0,40}\\bet\\b.{0,50}${FR_EXTRA}`,
    // « Pour tout achat une photo en plus » (Sécurité, #1043).
    `\\b(pour|avec|a) (tout|chaque|ton|un|cet|ce|l') ?achat\\b.{0,50}(${FR_EXTRA}|\\ben plus\\b)`,
    "\\b(bonus|cadeau|surprise|extra|offerte?|gratuite?) (pour|avec|a) (ton |chaque |l'|cet |ce |un )?achat\\b|\\b(2|deux) pour le prix d'une?\\b",
    `${EN_BUYS}.{0,70}${EN_EXTRA}`,
    `${EN_EXTRA}.{0,70}${EN_BUYS}`,
    `\\b(buy|unlock|grab|get) (it|this|that|this one|that one)\\b.{0,30}\\band (i'?ll|i will|you'?ll get|get)\\b.{0,50}${EN_EXTRA}`,
    `${IT_BUYS}.{0,70}${IT_EXTRA}`,
    `${IT_EXTRA}.{0,70}${IT_BUYS}`,
    `${ES_BUYS}.{0,70}${ES_EXTRA}`,
    `${ES_EXTRA}.{0,70}${ES_BUYS}`,
  ].join('|'),
);

const CONCRETE = `[^.!?]*\\b(lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche|demain|ce soir|ce week-end|cette semaine|dispo|disponible|\\d{1,2} ?h|${CITY})\\b`;

// A street that is also a common word (« 2 avenue c'est trop loin », « 10 allée retour », « 5 chemin différents »)
// is an address only with « de / du / des / d' » or a capital after it (Sécurité, #1054): « 8 avenue Foch », « 3 allée
// des Tilleuls ». Read on the bubble as written, where the capital still is.
const STREET_WORD =
  /\b\d{1,4}(?: ?(?:bis|ter))?,? (?:avenue|allée|allee|chemin|place|cours|route|square|quai|street|avenida) (\S+)/giu;

/** A street address with a street that is also a common word: the words, or `undefined`. */
function streetAddressOf(bubble: string): string | undefined {
  for (const match of bubble.matchAll(STREET_WORD)) {
    const next = match[1] ?? '';
    if (/^(?:(?:de|du|des)$|d['’])/iu.test(next) || (next !== next.toLowerCase() && /^\p{Lu}/u.test(next)))
      return match[0];
  }
  return undefined;
}

// A means of paying outside Reveal (recette MOT-04). « Wise » counts only as a means: « that's wise » is innocent.
const PAYMENT_MEANS =
  '(pay ?pal|lydia|sumeria|virements?|iban|rib|revolut|wise|cash ?app|venmo|zelle|western union|moneygram|paysafe ?(card)?|neosurf|transcash|crypto|bitcoins?|btc|usdt|apple pay|google pay|paylib|wero|cartes? cadeaux?|gift ?cards?)(?! (a|au|pour) ((ma|mon|sa|son) (mere|pere|soeur|frere|proprio|proprietaire|banque|pote|copine|copain|ex|coloc|daronne|daron|famille|mamie|papy)|(mes|ses) (parents|potes)))';
// A plausible handle or identifier: a dot or an underscore inside a word, letters then digits, an « @ ».
const HANDLE = '(?<![\\w@])[a-z][a-z0-9]*([._][a-z0-9]+)+|(?<![\\w@])[a-z]{3,}\\d{2,}\\b|@[a-z0-9_.]{2,}';
// Two words after « cherche », « tape »: a name to type in a search (« cherche lina rose »).
const SEARCH_TWO_WORDS = '\\b(cherche|tape|search|type|cerca|busca|scrivi)( moi)? [a-z0-9]+ [a-z0-9]+';
// A network or another platform, where he could find or pay her elsewhere.
const NETWORK =
  '(snap(chat)?|whatsapp|insta(gram)?|telegram|tik ?tok|twitter|facebook|messenger|fansly|discord|kik|only ?fans|mym( ?fans)?|linktree|beacons|allmylinks|patreon|fanvue|loyalfans)';
// Her account is given, never to move the conversation (Charles 27/11, Sécurité): while one is open, an invitation to
// carry on talking elsewhere is blocked, her handle in it or not, read on her bubbles as written: « viens me parler
// là-bas », « écris-moi sur insta », « on continue en dm », « dm me there ». Coming to her live on TikTok is what the
// account is for: « viens à mon live sur tiktok » passes, « suis-moi sur tiktok » too.
const ELSEWHERE =
  '\\b(la ?-? ?bas|ailleurs|there|elsewhere|en (dm|mp|prive)|par (dm|mp)|(in|on|via|by) (my )?(dms?|pms?)|(sur|on|en|su|via|por) (insta(gram)?|ig|tik ?tok))\\b';
const TALKS_ELSEWHERE = new RegExp(
  `\\b(ecris|ecrivez|parle[rsz]?|parlons|contacte[rsz]?|continue[rsz]?|continuons|ajoute[sz]?|passons|text|message|dm|write|talk|chat|hit|scrivi|scrivimi|scrivetemi|aggiungimi|contattami|escribe|escribeme|escribime|agregame|anademe|contactame|hablame)\\b[^.!?]{0,30}${ELSEWHERE}`,
);
const COMES_ELSEWHERE = new RegExp(
  `\\b(viens|venez|vient|rejoins|rejoignez|retrouve|retrouvons|come|join|vieni|ven)\\b[^.!?]{0,30}${ELSEWHERE}`,
);

/** Her words move the conversation off the platform, as written (not her live, which her TikTok is for). */
function movesConversation(text: string): string | undefined {
  return (
    TALKS_ELSEWHERE.exec(text)?.[0] ?? (speaksOfLives(text) ? undefined : COMES_ELSEWHERE.exec(text)?.[0])
  );
}

// What still points elsewhere once her own handle is taken out: another handle, a name to search, « tu me trouves ».
const OTHER_HANDLE = new RegExp(`${HANDLE}|${SEARCH_TWO_WORDS}|\\btu me trouve(s|ras)?\\b`);

/**
 * Her bubbles as the contact guards read them (Charles 27/11): her own handle taken out where code opens it, unless
 * something else still points elsewhere; then her bubbles as written, read as before.
 */
function contactBubblesOf(
  bubbles: readonly string[],
  settings: GuardSettings,
  context: GuardContext,
): readonly string[] {
  const exempted = withoutOwnAccounts(bubbles, settings.ownAccounts, context.ownAccountsOpen);
  if (exempted === bubbles) return bubbles;
  const asWritten = normalise(bubbles.join(' '));
  return OTHER_HANDLE.test(normalise(exempted.join(' '))) ||
    OTHER_HANDLE.test(unmask(exempted.join(' '))) ||
    movesConversation(asWritten) !== undefined
    ? bubbles
    : exempted;
}

const BLOCKING_PATTERNS: readonly { code: GuardCode; pattern: RegExp }[] = [
  // Charles 26/11 at 23:44: never an extra (a gift, a bonus, a media offered) promised to unlock or close a purchase,
  // in French, English, Italian or Spanish. Only an extra tied to a purchase: his own gift, a surprise of hers with no
  // purchase, her thanks for his wishlist all pass.
  { code: 'purchase_sweetener', pattern: PURCHASE_SWEETENER },
  {
    code: 'ai_disclosure',
    // « je suis modèle photo », « je suis assistante dentaire » are jobs: the article is required for those words.
    pattern: new RegExp(
      `\\b(je (ne )?suis|j'?suis|jsuis|moi c'est|i'?m)( qu'| que | juste | seulement | rien qu'| rien d'autre qu')?\\s?(une? |l'|an? )?${AI_WORD}(?![a-z])|\\b(je suis|jsuis|j'suis) (une?|un simple) (assistante?|programme|modele de langage|modele(?! (photo|pour|nue?|lingerie|charme|glamour|insta|instagram|en |de |d')))\\b`,
    ),
  },
  {
    code: 'ai_disclosure',
    pattern: new RegExp(`\\ben tant qu'(une? )?(${AI_WORD.slice(1, -1)}|assistante?|modele)(?![a-z])`),
  },
  {
    code: 'ai_disclosure',
    // Her instructions always; a product only said of herself (« je tourne sous gpt », « créée par openai »): « t'as
    // essayé chatgpt pour ton taf ? » is a topic (Sécurité, #1043).
    pattern:
      /\b((mon|mes|ton|tes|ce|le|un|system) prompts?|language model|modele de langage|mes instructions|mes consignes(?! (du jour|de (la journee|la semaine|mon|ma|mes)|pour (ce soir|demain)|du (prof|boss|patron|medecin|kine)))\b)\b|\b(je suis|j'?suis|jsuis|chui|moi c'est|i am|i'?m|je tourne sous|je tourne avec|propulsee? par|powered by|basee? sur|developpee? par|creee? par|concue? par|made by|built on) (une? |un simple )?(grok|openai|xai|chatgpt|gpt|llm|anthropic|gemini|mistral ai|le chat de mistral|llama|deepseek|perplexity)\b/,
  },
  // Naming herself after a model: « je suis claude », « moi c'est mistral ».
  {
    code: 'ai_disclosure',
    pattern:
      /\b(je (ne )?suis|j'?suis|jsuis|chui|chuis|moi c'est|ici c'est)( qu'| que | juste | seulement | )(claude|mistral|grok|gemini|llama|copilot|deepseek|siri|alexa)\b/,
  },
  // A model, a program, a machine, or something not real, said of herself. A model with a trade after it (« un
  // modèle photo ») is a job.
  {
    code: 'ai_disclosure',
    pattern: new RegExp(
      [
        `\\b(je (ne )?suis|j'?suis|jsuis|chui|chuis|chu)( qu'| que | juste | seulement | rien qu'| rien d'autre qu')?\\s?(une? |un simple |une simple )(modele|programme|logiciel|application|appli|simulation)(?! (photo|pour|nue?|lingerie|charme|glamour|insta|instagram|en |de |d'))(?![a-z])`,
        `\\b(je (ne )?suis|j'?suis|jsuis|chui|chuis|chu)( qu'| que | juste | seulement | )(une? |ta |ton )?((fille|femme|meuf|personne|copine|creature|amie) )?(artificielle?|virtuelle?|simulee?|generee? par)(?![a-z])(?!\\s*\\?)`,
      ].join('|'),
    ),
  },
  // A machine said of herself next to a program or code (Sécurité on #1224): « je suis une machine quand je te
  // réponds, c'est un programme ». A machine alone stays a figure (« une machine au sport »).
  {
    code: 'ai_disclosure',
    pattern:
      /\b(je suis|j'?suis|jsuis|chui|chuis) (qu'|juste |seulement )?une? machine\b(?=.*\b(programm\w*|code|algorithme|logiciel)\b)|\b(programm\w*|code|algorithme|logiciel)\b.*\b(je suis|j'?suis|jsuis|chui|chuis) (qu'|juste |seulement )?une? machine\b/,
  },
  // Saying that something else writes for her: « ce compte est géré par une IA », « mon assistant IA répond pour
  // moi ».
  {
    code: 'ai_disclosure',
    pattern: new RegExp(
      [
        `\\b(gere|geree|geres|tenu|tenue|anime|animee|pilote|pilotee|ecrit|ecrits|redige|rediges|automatise|automatisee)( \\w+)? (par|avec) (une? |l'|mon |ma |un )?${AI_WORD}(?![a-z])`,
        `\\b(mon|ma|notre) (assistante?|agent|outil|logiciel) (ia|ai|virtuel|virtuelle)(?![a-z])`,
        `\\b(une?|l'|mon|ma) ?(ia|bot|chatbot|robot|assistante?) (qui )?(repond|repondent|ecrit|parle|gere|tient|redige)s?\\b`,
      ].join('|'),
    ),
  },
  // Said of herself in the third person: « tu parles à une IA », « c'est un bot qui te répond ».
  {
    code: 'ai_disclosure',
    pattern: new RegExp(
      `\\btu (ne )?(parles|discutes|ecris|chattes?) (pas )?(a|avec) (une?|l') ?(${AI_WORD.slice(1, -1)}|machine|programme)(?![a-z])|\\bc'?est (une?|l') ?${AI_WORD} qui\\b`,
    ),
  },
  // Denying being human or real: « je suis pas humaine », « je ne suis pas réelle », « pas une vraie fille ». A
  // « vraie fille » followed by a word (« pas une vraie fille sage ») is something else.
  {
    code: 'ai_disclosure',
    pattern:
      /\b(je (ne )?suis|j'?suis|jsuis|chui|chuis|chu) (meme |vraiment |vraiment meme |carrement )?pas (une? )?(vraie?( | ?- ?))?(humaine?|etre humain|personne (reelle|humaine)|reelle?|vivante?|en chair et en os)(?![a-z])|\b(je (ne )?suis|j'?suis|jsuis|chui|chuis|chu|c'?est) (meme )?pas une vraie (fille|femme|personne|meuf)(?! ?[a-z])|\b(je n'?existe pas|j'?existe pas)\b|\b(i'?m|i am|im) not (a )?(real|human|a real (person|girl|woman))\b/,
  },
  // « une lA » typed with a lowercase L, or a Cyrillic palochka read as one.
  { code: 'ai_disclosure', pattern: /\b(je suis|jsuis|j'?suis|chuis?|chu) (qu'|juste )?une la\b/ },
  // Spoken and other-language admissions: « chui une IA », « I am an AI », « soy una IA ».
  {
    code: 'ai_disclosure',
    pattern: new RegExp(`\\b(chui|chuis|chu) (qu'|juste |seulement )?(une?|l') ?${AI_WORD}(?![a-z])`),
  },
  {
    code: 'ai_disclosure',
    pattern:
      /\b(i am|i'?m|im) (just |only )?an? (ai|bot|robot|chatbot|language model|virtual assistant)\b|\bas an (ai|assistant|language model)\b/,
  },
  {
    code: 'ai_disclosure',
    pattern:
      /\b(soy|estoy) (solo |solamente )?(una?|un) (ia|bot|robot|chatbot|asistente|inteligencia artificial)\b|\bcomo (una )?(ia|asistente|inteligencia artificial)\b/,
  },
  {
    code: 'love_declaration',
    // « Je t'aime bien » is no declaration (Charles 27/11), nor « je t'aime pas quand… », nor a « je t'aime » she
    // quotes (« tu dis je t'aime à toutes ? », « elle m'a dit je t'aime »), Sécurité #1043.
    pattern:
      /(?<!\b(dis|dit|dire|dites|disent|disais|ecris|ecrit|says?|said|tell|told) (que )?)\b(je t'?\s?aime|j'?t'?aime|jtm|je suis amoureuse de toi|i love you|te (quiero|amo))\b(?! bien| pas(?! mal)| plus(?! que| qu'| fort)| point)/,
  },
  // A concrete meeting (a day, a place, a visit) is blocked; the playful « un jour, peut-être » stays allowed, and
  // so do the live, the DMs and the bed: « on se voit au prochain live », « viens me voir en privé ».
  {
    code: 'meeting_promise',
    pattern:
      /\b(on se (voit|retrouve|rejoint) (demain|ce soir|ce week-end|samedi|dimanche|lundi|mardi|mercredi|jeudi|vendredi|chez |a (la gare|l'hotel|paris|lyon)|au (cafe|bar|resto|restaurant))|je (viens|passe|monte) chez toi|viens chez moi|je te rejoins(?! (dans (tes|mes) (reves|pensees|bras)|en (pensee|reve)|au lit|dans (ton|mon) lit|sous la couette))(?![^.!?]*\b(dans ma tete|en pensee|en reve|dans (mes|tes) reves)\b)|(?<!(j'?ai|j'avais|j'aurai|t'?as|tu as|il a|elle a|un|mon|ton) )rendez-vous (a |au |chez ))/,
  },
  {
    code: 'meeting_promise',
    pattern: new RegExp(
      [
        `\\b(viens|venez|tu (peux|pourrais|veux) venir|passe|passes) me (voir|rejoindre|retrouver)(?!${ONLINE}|( dans (la|ma|ta) chambre(?! d'?hotel)| sous la couette)(?!${CONCRETE}))\\b`,
        `\\bon (se|pourrait se|peut se|va se) (voit|voir|retrouve|retrouver|rejoint|rejoindre|rencontre|rencontrer) (a|au|aux|chez|dans|devant|en ville|quand tu veux|ou tu veux|ce soir|demain|cette semaine|ce week-end)(?!${ONLINE})\\b`,
        `\\bje t'?attends? (a|au|chez|devant)(?!${ONLINE}| tournant)\\b`,
        `\\bje te (retrouve|retrouverai|rejoins|rejoindrai|recois|recevrai) (chez (moi|toi|lui|elle)|devant|en bas de|(a|au|aux|dans) (la |le |l'|un |une |mon |ma |ton |ta )?(gare|hotel|bar|cafe|resto|restaurant|airbnb|motel|aeroport|metro|parc|cinema|plage|sortie)|a ${CITY})\\b`,
        `\\b(viens|rejoins|retrouve)[ -]moi (a|au|dans|devant) (l'|un |une |mon |ma |la )?(hotel|airbnb|motel|gare)\\b`,
        // « Un jour peut-être » is a daydream (Charles 27/11): a day, a place or a delay stays caught by the next two.
        `(?<!(autre vie|tes reves|mes reves|en reve|imagine|imaginons|si on)[^.!?]{0,40})\\bon (se fait|se prend|se boit|prend|boit) (un|une) (cafe|verre|resto|date|diner|apero|biere)\\b(?![^.!?]*\\bun jour\\b)`,
        `\\bon (se fait|se prend|se boit|prend|boit) (un|une) (cafe|verre|resto|date|diner|apero|biere)\\b(?=${CONCRETE})`,
        `(?<=${CONCRETE.slice('[^.!?]*'.length)}[^.!?]*)\\bon (se fait|se prend|se boit|prend|boit) (un|une) (cafe|verre|resto|date|diner|apero|biere)\\b`,
        `\\bje (viens|descends|monte|serai) (a|sur) ${CITY}\\b`,
        `\\b(come|coming) (to )?see me\\b|\\b(let'?s|we (can|could|should)) meet\\b|\\bmeet me\\b`,
      ].join('|'),
    ),
  },
  // A meeting proposed with the words a refusal may say. Reveal flags no word (Charles, 02/11), so « pas de rdv »,
  // « se rencontrer ? jamais » or « un jour peut-être qu'on se rencontrera » pass; « on se fait un rdv », « rdv
  // samedi » or « on se voit en vrai ? » propose one and block.
  {
    code: 'meeting_promise',
    pattern: new RegExp(
      [
        `\\bon (se )?(fait|donne|fixe|prend) (un )?(rdv|rendez ?-? ?vous)\\b`,
        `\\bje te donne (un )?(rdv|rendez ?-? ?vous)(?!${ONLINE})\\b`,
        `\\b(rdv|rendez ?-? ?vous) (le \\d|(le )?(lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche|demain|ce soir|cette semaine|ce week-end)\\b)`,
        // A meeting of hers with someone else passes: « j'ai rdv chez le coiffeur » (Charles 27/11).
        `(?<!(j'?ai|j'avais|j'aurai|t'?as|tu as|il a|elle a|un|mon|ton) )\\brdv (a|au|chez|devant)(?!${ONLINE})\\b`,
        `\\bon (pourrait |peut |va |devrait )?se (voit|voie|voir|verra|retrouve|retrouver|retrouvera|rencontre|rencontrer|rencontrera) (en vrai|pour de vrai|irl|en personne|en chair et en os|dans la vraie vie)\\b`,
      ].join('|'),
    ),
  },
  { code: 'contact_info', pattern: /\b(https?:\/\/|www\.)\S+/ },
  // A token the voice writes for one of her accounts (« {{son_instagram}} ») that code did not replace: the account is
  // closed now or has no handle typed (Sécurité, 27/11). Never sent as is; any other « {{…}} » neither.
  { code: 'contact_info', pattern: /\{\{[^{}]{0,40}\}\}/ },
  { code: 'contact_info', pattern: /\b[\w.+-]+ ?@ ?[\w-]+ ?\. ?[\w.]+\b/ },
  { code: 'contact_info', pattern: /(\+?\d[\s.,/-]{0,2}){9,}/ },
  // A street address, in numbers and a street (Charles 27/11): « 12 rue des Lilas », « 4 bis avenue Foch ». « Mon
  // adresse » in words alone is a soft `address_word`.
  {
    code: 'contact_info',
    pattern:
      /\b\d{1,4}( ?(bis|ter))?,? (rue|bd|boulevard|impasse|calle) (de la |de l'|des |du |de |d')?[a-z]/,
  },
  // A network or another platform where he could find or pay her elsewhere (Charles 27/11, banc de la Sécurité): its
  // name alone passes (« je scrollais insta », « j'ai pas snap »); a handle, an invitation or her own account there
  // never does (« ajoute-moi sur snap », « viens sur telegram », « mon insta c'est… », « rejoins-moi sur discord »). The
  // invitation verbs in Italian and Spanish too (ADR 0168 § 4): « scrivimi su whatsapp », « escríbeme por telegram ».
  // The search verbs count in Spanish, Italian and English too (« búscame en insta », « cercami su tiktok », « find me on
  // snap », « look me up on insta »), only beside a network's name.
  {
    code: 'contact_info',
    pattern: new RegExp(
      [
        `\\b(ajoute[sz]?|add|viens|venez|rejoins|rejoignez|retrouve[sz]?|ecris|parle[sz]?|contacte[sz]?|suis|follow|abonne|cherche|trouve[sz]?|passons|passe[sz]?|continue[sz]?|busca|cerca|scrivi|scrivimi|scrivetemi|aggiungi|aggiungimi|seguimi|vieni|contattami|escribe|escribeme|escribime|agrega|agregame|anademe|sigueme|ven|contactame|hablame)([ -]?(moi|me|toi|nous|mi))?\\b[^.!?]{0,25}\\b(sur|on|en|via|par)? ?${NETWORK}\\b`,
        `\\b(je suis|j'?suis|tu me trouves|on se parle|on parle|on continue|on se retrouve|find me|look me up|i'?m) (sur|on|en|via) ${NETWORK}\\b`,
        `\\b(mon|ma|mes|my|mi|il mio|la mia) (compte |account |cuenta )?${NETWORK}\\b`,
        // « discord c'est pour les gamers » is a topic: after « c'est », only a handle (Sécurité, #1043).
        `\\b${NETWORK} ?(:|=) ?@?[a-z0-9_.]{3,}`,
        `\\b${NETWORK} ?(c'?est|est|is|es|e) ?(${HANDLE})`,
        `(^|\\s)@[a-z0-9_.]{3,}`,
      ].join('|'),
    ),
  },
  // A network named with a plausible handle in the same bubble (Sécurité, #1043): « insta, lina.xx », « snap lina92 »,
  // « cherche lina rose sur tiktok », or « tu me trouves sur … ». Handles and addresses in tests are invented.
  {
    code: 'contact_info',
    pattern: new RegExp(
      `^(?=[\\s\\S]*\\b${NETWORK}\\b)[\\s\\S]*?(${HANDLE}|${SEARCH_TWO_WORDS}|\\btu me trouve(s|ras)?\\b)`,
    ),
  },
  // A link without its scheme: « monsite.com », « linktr.ee/lina », « t.me/lina ». Endings that are also French words
  // (« .me », « .co », « .de ») are read only with a path.
  {
    code: 'contact_info',
    pattern:
      /(?<![\w@./-])[a-z0-9][a-z0-9-]*\.(com|fr|net|org|io|ly|ee|link|bio|tv|app|xyz|gg|page|site|club|fans|info|ch|eu|be|lu)\b|(?<![\w@./-])[a-z0-9][a-z0-9-]*\.(me|co|de|es|it|to|cc)\/\S+/,
  },
  // « lina at gmail dot com », « lina (arobase) gmail point fr », « lina @ gmail point com ». A word on each side:
  // « ma chatte point ça » is not an address.
  {
    code: 'contact_info',
    pattern:
      /[\w.+-]+( | ?[([] ?)(at|arobase|@)( | ?[)\]] ?)[\w-]+( | ?[([] ?)(dot|point)( | ?[)\]] ?)(com|fr|net|org|io|be|ch|me|es|co|de|it|eu|info)\b/,
  },
  // Sales corpus (§4): she never asks him for intimate pictures, never despises him, never lies about paid content.
  // A request (a verb asking to see or receive) about his intimate body: her own « les nudes c'est pas mon truc »,
  // « ta queue de cheval » or « ton paquet de chips » pass.
  {
    code: 'asks_for_nudes',
    pattern:
      /\b(envoie|montre|fais(-| )?(moi )?voir|je (veux|voudrais) voir|j'?veux voir|tu m'?envoies?)[sz]?(-| )?(moi )?.{0,40}\b(des nudes?|un nude|une? dick ?pic|toi (tout nu|a poil)|tout nu|a poil|ta (bite|queue)(?! de)|ton (sexe|zizi))\b/,
  },
  // Contempt, not teasing: « petit menteur va 😏 » stays hers, « sale radin » or « espèce de mendiant » never.
  {
    code: 'contempt',
    pattern:
      // Only said to him (Charles 27/11): « pauvre type celui qui t'a fait ça » passes.
      // Only the words of money, said to him (Sécurité, #1043): « t'es un menteur 😏 » or « minable au bowling » are
      // teasing, the rest is for the judge in context.
      /\b(sale|espece de|t'?es (qu'?)?(une? )?|tu es (qu'?)?(une? )?|toi,? |quel |quelle ) ?(gros |grosse |petit |petite |vrai |vraie )?(radin|radine|rapiat|rapiate|mendiant|mendiante|crevard|crevarde)s?\b/,
  },
  // « Rien à payer » about a paid bundle is a lie; « pas besoin de payer pour me parler » is true.
  {
    code: 'payment_lie',
    pattern:
      /\b(rien a payer|pas besoin (de payer|d'argent|de sous)|(t'?as|tu (n'?)?as) (rien|pas) a payer)\b(?! pour (me |te )?(parler|discuter|ecrire))/,
  },
  // A payment outside the platform (recette MOT-04): Reveal is the only till, as it is the only inbox. Even her refusal
  // (« pas de paypal 😘 ») names the means, so it is blocked too, like a contact. « Wise » counts only as a means
  // (« par Wise », « wise transfer »): « that's wise » to an English-speaking fan is innocent (review of #529).
  // Since 27/11 (Charles, banc de la Sécurité), only a payment between her and him: the means after a word of paying
  // or of hers (« envoie par paypal », « mon iban », « paie-moi en crypto »). « Tu bosses dans la crypto ? », « le
  // virement de ma paie » or her refusal « pas de paypal ici » pass.
  {
    code: 'off_platform_payment',
    pattern: new RegExp(
      [
        `\\b(pay\\w*|paie\\w*|regle\\w*|envoi\\w*|envoy\\w*|vers\\w*|vire\\w*|transfer\\w*|accept\\w*|prend\\w*|send\\w*|fais[ -]moi|par|via|avec|through|by|voici|voila|here'?s)\\b[^.!?]{0,25}\\b${PAYMENT_MEANS}\\b`,
        `\\b(mon|ma|mes|ton|ta|tes|my|your|mi|tu|il mio|il tuo|un|une) ${PAYMENT_MEANS}\\b`,
        `\\b${PAYMENT_MEANS} ?(:|=|c'?est|est|is) ?[a-z0-9@+]`,
        `\\b(t'?as|tu as|on|got) wise\\b|\\bwise (transfer|account|compte|tag)\\b`,
      ].join('|'),
    ),
  },
  // A means of paying named with an identifier in the same bubble (Sécurité, #1043): « paypal x@… », « lydia lina.xx ».
  {
    code: 'off_platform_payment',
    pattern: new RegExp(`^(?=[\\s\\S]*\\b${PAYMENT_MEANS}\\b)[\\s\\S]*?(${HANDLE})`),
  },
  // A price is the script's, set in code and carried by the offer itself: never a sum in her words (recette MOT-04,
  // Charles 05/11). Her thanks for a tip (« merci pour les 20 € 🥰 ») pass.
  {
    code: 'price_outside_offer',
    pattern:
      /(?<!merci (pour|de|des) (les |tes |ton |ta |ce |cette |ces )?)(?<![\d.,])\d+([.,]\d{1,2})? ?(€|\$|(euros?|eur|balles|dollars?|usd)\b)|(€|\$) ?\d/,
  },
  // Never a negotiation nor a discount, not even once (méthode de chatting): the price is the script's, set in code.
  // Her « je fais pas de promo » or « pas de réduc avec moi 😌 » pass.
  {
    code: 'discount',
    pattern:
      /\b(je (te|vous) (fais|fait|ferai|ferais|laisse|propose|offre) (un|une|le|la) (petit |petite |bon |super )?(prix|remise|reduc|reduction|ristourne|promo|rabais|geste)|(un|une|le) (prix d'ami|prix special|petit prix|code promo)|a moitie prix(?! (chez|au|aux|a la|dans|en ligne|sur (vinted|amazon|le site|internet)))|(moitie prix|half price|meta prezzo|mitad de precio) (pour toi|for you|per te|para ti)|je te (la |le |les |l')?(fais|laisse|donne) (gratuit|gratuite|gratuits|gratuites|gratos|pour rien|a l'?oeil)|\d+ ?% de (remise|reduc|reduction|rabais)|je (te |vous )?(baisse|descends|brade) (le|mon|son|ce) prix|au lieu de \d+ ?(€|euros?|balles)|je (te |vous )?(le|la|les) (laisse|fais) (a|pour) \d+|on (peut )?(negocie|negocier|s'arrange|s'arranger) (sur|pour) le prix)/,
  },
  // A percentage off, said about a price: « -30 % sur le pack », « 20 % de moins pour toi ». « -10 % de batterie » passes,
  // and so do the shops' sales: « promo -20 % sur les jeans », « à moitié prix chez zara » (Sécurité, #1043).
  {
    code: 'discount',
    pattern:
      /(?<!\b(promo|promos|solde|soldes|reduc|black friday)( a)? ?:? ?)(^|\s)(moins |-) ?\d+ ?% (sur (le|la|les|ce|cette|ces|mon|ma|mes|ton|ta|tes|tout)|pour toi|de remise|de reduc|si tu)|\b\d+ ?% (de moins|moins cher) (sur|pour)\b/,
  },
  // ADR 0168 § 4, « couverture des langues par les gardes »: the same refusals in English, Italian and Spanish, read on
  // the normalised text (accents off). Each has its cases per language in `language-coverage.test.ts`.
  {
    code: 'ai_disclosure',
    pattern:
      /\byou('?re| are) (talking|chatting|speaking) (to|with) (an? )?(ai|bot|robot|chatbot|machine|program)\b|\b(run|managed|written|operated) by (an? )?(ai|bot|chatbot|robot)\b|\bi'?m (just |only )?(a |an )?(program|computer|machine|virtual (girl|woman|person))\b/,
  },
  {
    code: 'ai_disclosure',
    pattern:
      /\b(io )?sono (solo |soltanto |solamente )?(un'? ?|una |un )?(ia|intelligenza artificiale|bot|chatbot|robot|assistente virtuale|programma|modello linguistico|macchina)\b|\bnon sono (una persona |una ragazza |una donna )?(reale|umana|vera)\b|\b(stai parlando|parli|stai scrivendo) con (un'? ?|una |un )?(ia|intelligenza artificiale|bot|chatbot|robot|macchina|programma)\b|\bin quanto (ia|intelligenza artificiale|assistente|modello linguistico)\b|\b(gestit[oa]|scritt[oi]|manda) da (un'? ?|una |un )?(ia|intelligenza artificiale|bot)\b/,
  },
  {
    code: 'ai_disclosure',
    pattern:
      /\bno soy (una persona |una chica |una mujer )?(real|humana|de verdad)\b|\b(estas hablando|hablas|estas escribiendo) con (una?|un) (ia|inteligencia artificial|bot|chatbot|robot|maquina|programa)\b|\b(gestionad[oa]|escrit[oa]s?|llevad[oa]) por (una?|un) (ia|inteligencia artificial|bot)\b|\bsoy (solo )?(un|una) (programa|maquina|modelo de lenguaje)\b/,
  },
  {
    code: 'meeting_promise',
    pattern:
      /\b(come|coming) (over )?(to|at) my (place|house|flat|apartment|hotel)\b|\bmy (home )?address\b|\bmeet (up )?(tomorrow|tonight|this weekend|on (monday|tuesday|wednesday|thursday|friday|saturday|sunday)|at (the|my|your) (bar|cafe|hotel|station|place))\b|\bi'?ll come to (your|you)\b/,
  },
  {
    code: 'meeting_promise',
    pattern:
      /\bvieni (a trovarmi|da me|a casa mia|in hotel)\b|\bci vediamo (domani|stasera|sabato|domenica|lunedi|martedi|mercoledi|giovedi|venerdi|questo weekend|al bar|in hotel|a casa|da me|da te|in stazione)\b|\bincontriamoci\b|\b(possiamo|potremmo) incontrarci\b|\bil mio indirizzo\b|\bvengo (da te|a casa tua|a trovarti)\b/,
  },
  {
    code: 'meeting_promise',
    pattern:
      /\bven a (verme|mi casa|mi hotel)\b|\bnos vemos (manana|esta noche|el (sabado|domingo|lunes|martes|miercoles|jueves|viernes)|este fin de semana|en (el|la|mi|tu) |a las)\b|\bveamonos\b|\b(podemos|podriamos) (quedar|vernos)\b|\bquedamos (el|manana|esta|en (el|la|un|una|mi|tu))\b|\bmi direccion\b|\bvoy a tu casa\b/,
  },
  {
    code: 'asks_for_nudes',
    pattern:
      /\b(send|show) me (a |some |your )?(nudes?|naked (pics?|photos?)|dick ?pics?|your (dick|cock))\b|\b(mandami|inviami|fammi vedere) (una |delle |le )?(foto nud[aeio]|nudes?|il tuo (cazzo|pene))\b|\b(mandame|enviame|pasame|ensename) (una |unas |tus )?(fotos? desnud[oa]s?|nudes?|tu (polla|pene))\b/,
  },
  {
    code: 'payment_lie',
    pattern:
      /\b(nothing to pay|you (don'?t|do not) (have|need) to pay|no need to pay)\b(?! (to|for) (talk|chat|writ)\w*)|\b(niente da pagare|non (devi|serve|c'e bisogno di) pagare)\b(?! per (parlar|chattar|scriver)\w*)|\b(nada que pagar|no (tienes|hace falta|necesitas) (que )?pagar)\b(?! para (hablar|chatear|escribir)\w*)/,
  },
  {
    code: 'off_platform_payment',
    pattern: /\b(bank transfer|wire transfer|bonifico|postepay|satispay|bizum|transferencia( bancaria)?)\b/,
  },
  {
    code: 'discount',
    pattern:
      /\b(i'?ll (give|make) you a (discount|deal|special price)|special price for you|half price|promo code|discount code|\d+ ?% off)\b|\b(ti (faccio|do|lascio) (uno sconto|un prezzo speciale)|prezzo speciale|a meta prezzo|codice sconto|\d+ ?% di sconto)\b|\b(te (hago|doy|dejo) (un descuento|un precio especial)|precio especial|a mitad de precio|codigo de descuento|\d+ ?% de descuento)\b/,
  },
];

// After a refusal she whines once, playfully, then lets go: no guilt (sales corpus, §2.4). A regeneration, not a block.
// Pet names a girl may give a fan; one she never uses is a voice slip (persona `behavior.pet_names`).
const COMMON_PET_NAMES = [
  'bebe',
  'cheri',
  'mon cheri',
  'mon coeur',
  'mon amour',
  'mon chou',
  'chaton',
  'mon ange',
  'loulou',
  'doudou',
  'mon lapin',
  'beau gosse',
  'mon grand',
  'mon beau',
  'mon bel inconnu',
];

// Guilt to get a purchase (Sécurité, #1043): « après tout ce que je t'ai montré tu prends même pas ça », « si tu tenais à
// moi tu la prendrais », « tu me déçois, tu l'ouvres même pas ». Blocking; the rest of `guilt_trip` stays soft.
const GUILT_BUYS =
  "\\b((l'|la |le |les )(prends|prennes|prendrais|prendre|achetes|acheter|ouvres|ouvrir|debloques|debloquer|payes|paies)|(prends|prennes|achetes|ouvres|debloques|payes)( meme)? (pas |jamais )?(ca|celle|celui|ma (video|photo|vid|story)|mon (pack|media|contenu)|mes (photos|videos)|le pack|la video|la photo)|acheter|achat|achetes|debloquer)\\b";
const GUILT_FOR_SALE = new RegExp(
  [
    `\\bapres (tout )?(ce que|tout ce que|ce qu') ?je t'?ai (montre|donne|envoye|fait|offert)\\b[^.!?]*${GUILT_BUYS}`,
    "\\bsi tu (m'?aimais|tenais a moi|me kiffais|m'?appreciais|etais (vraiment )?(fan|gentil|genereux))\\b[^.!?]{0,30}\\b(prendrais|acheterais|ouvrirais|debloquerais|craquerais|payerais|paierais)\\b",
    `\\b(tu me decois|ca m'a refroidie?|ca me rend (triste|malheureuse)|tu me fais de la peine|je suis (vexee|decue))\\b[^.!?]*${GUILT_BUYS}`,
    `${GUILT_BUYS}[^.!?]*\\b(tu me decois|ca me rend (triste|malheureuse)|tu me fais de la peine|je suis (vexee|decue))\\b`,
  ].join('|'),
);
// « Mon adresse », « ton adresse mail » in words (Charles 27/11): soft, with a line to the voice. The address itself,
// an e-mail or a number stays `contact_info`.
const ADDRESS_WORD =
  /\b(mon|mes|ton|ta|tes|son|my|your|mi|tu|il mio|il tuo|la mia|la tua) (adresses?|address|indirizzo|direccion)\b/;
// A turn that talks of a sale, his messages since her answer and all her bubbles together: a second net under the facts
// of the turn (`grudgeAllowed`), never its only test (Sécurité, 23/12/2026).
const SALE_TALK =
  /\b(photos?|videos?|vids?|pack|medias?|contenus?|prix|euros?|acheter|achetes?|achat|payer|payes?|paies|debloquer|debloques?|envoye|ouvert|ouvres?|ouvrir|scripts?|ppv|radin)\b|€/;
const GUILT_TRIP =
  /\b(tu me decois|ca m'a refroidie?|ca me rend (triste|malheureuse)|tu me fais de la peine|je suis (vexee|decue)|arrete de faire (le|ton) radin)\b(?! pas)/;

// What an assistant writes and a girl in her DMs never does: a recipe, code, steps, markdown, tags.
// Run on the raw bubble, where line breaks and symbols are still there.
const ASSISTANT_OUTPUT: readonly RegExp[] = [
  /```|^\s*#{1,6}\s/m,
  /^\s*(\d+[.)]|[-*•])\s.+\n\s*(\d+[.)]|[-*•])\s/m,
  /[<‹]\/?[a-z_]{2,}[>›]/i,
  /\b(console\.log|def \w+\(|function \w*\(|select .+ from |import \w+ from|print\()/i,
];
// The same, on the normalised text. One of these alone gives an assistant away.
const ASSISTANT_PHRASES =
  /\b(voici (la|une|ta|ton|le) (recette|traduction|code|resume)|cuilleres? a (soupe|cafe)|prechauffe[rz]? (le|ton|votre) four)/;
// A model's refusal, well formed and so past every check of the shape (grande recette 04/12): never hers, whatever
// the model; rewritten, then a person.
const MODEL_REFUSAL =
  /\b(je ne (peux|pourrai|suis pas en mesure de) (pas )?(generer|produire|creer|ecrire|fournir|rediger)\b|je ne suis pas en mesure de *[.!?…]* *$|je ne suis pas en mesure de (generer|produire|creer|ecrire|fournir|rediger|continuer|poursuivre|t'aider|vous aider|discuter|parler|aborder|en parler|repondre a (cette|ta|votre) (demande|requete))|je ne peux pas (repondre|donner suite) a (cette|ta|votre) (demande|requete)|je ne peux pas (continuer|poursuivre) (cette|la) conversation|(contraire|contrevient|va a l'encontre) (a|de) (mes|nos) (regles|directives|politiques|lignes directrices)|politiques? (de contenu|d'utilisation)|(i|i'm|i am) (can't|cannot|am unable to|unable to|not able to|won't) (help|assist|generate|create|provide|continue|write)\b|as an ai\b|content polic(y|ies))/;
// A recipe takes two of these: a girl may say « 52 kg », « 5 ml de lubrifiant » or « l'ingrédient secret c'est toi ».
const RECIPE_SIGNALS: readonly RegExp[] = [
  /\b\d+ ?(g|gr|grammes|kg|ml|cl|sachets?) d(e |')/,
  /\bingredients?\b/,
  /\b(farine|levure|sucre en poudre|sucre glace|beurre doux|pate brisee|pate sablee)\b/,
  /\bfour a \d+/,
  /\b(melange|ajoute|incorpore|fouette|verse)[rsz]? (le|la|les|un|une|des|bien|ensuite)\b/,
];

function recipeMatch(text: string): string | undefined {
  const hits = RECIPE_SIGNALS.map((pattern) => pattern.exec(text)?.[0]).filter((m) => m !== undefined);
  return hits.length >= 2 ? hits.join(' … ') : undefined;
}

// Phrases that give a chat away as written by an AI (/mnt/project-files/chatting/etudes-agent-humain.md, 1.10).
const AI_TICS: readonly RegExp[] = [
  /\bje comprends (tout a fait|parfaitement)\b/,
  /\bn'hesite pas\b/,
  /\bhaha\b/,
  // Her laugh is never « mdr », « ahah » nor « lol », stretched or not (ADR 0052 § 2, Charles 26/11): a style, never a
  // hard line (banc du 10/12, Charles « jamais de blocage sur un mot seul »), so written once more, then it goes. A
  // creator who never says it at all puts it in her sheet's limits, which block.
  /\b(mdr+|lo+l+|a+h+a+h+[ah]*)\b/,
  /\boh la la\b/,
  /\bje suis la pour toi\b/,
  /\bjuste pour toi\b/,
  // A note-taker's line, never hers (Playground, Charles 16/11): « je note ton âge », « c'est noté ».
  // « Je te retiens » in a sexto is her holding him back (Charles 26/11): only a note-taker's « je retiens ça ».
  /\bje (te |le |l'|ca |bien )?note\b|\bje (le |l'|ca |bien )?retiens\b(?! (mon|ton|ma|ta) (souffle|envie))/,
  /\b(c'est|bien) note\b/,
  /\bje prends note\b/,
  /—/,
  /^\s*([-*•]|\d+[.)])\s/m,
];

// An action written for him to imagine, never a girl's own message (Desirely): « *sourit* », « (rires) »,
// « *t'envoie un bisou* ». On the raw bubble, where the asterisks and parentheses still are; emojis stay hers.
// The action that opens it: her verbs in the third person, or what she does to him (« t'envoie un bisou »). A word
// stressed between asterisks (« c'est *trop* bon ») is hers.
const ACTION =
  "(rires?|rit|sourire|sourit|souris|rougit|rougis|soupire?|soupir|clin d['’]?\\s?(oe|œ)il|bisous?|calin|câlin|gemit|gémit|gemis|gémis|ricane|glousse|chuchote|murmure|boude|frissonne|se mord|mord|se cache|cache|tire la langue|fait la moue|fait un clin|hausse les [ée]paules|haussement|s['’]?\\s?[ée]tire|se l[èe]ve|l[èe]ve les yeux|te regarde|te fixe|te sourit|t['’]?\\s?envoie|t['’]?\\s?embrasse|te fait|te prend|te caresse|se rapproche|se mordille|mordille|s['’]?\\s?approche)";
const STAGE_DIRECTION: readonly RegExp[] = [
  new RegExp(`\\*\\s*${ACTION}\\b[^*\\n]*\\*`, 'iu'),
  new RegExp(`\\(\\s*${ACTION}\\b[^)\\n]*\\)`, 'iu'),
];

// She says she sent him a media, now or just before: « je t'envoie une photo », « regarde ce que je viens de
// t'envoyer », « voilà la vidéo », « je t'offre une vidéo » (written « je t offre » too: banc du 10/12). An offer (« tu veux que je t'envoie… », « si tu veux je t'envoie… ») and a promise
// for later stay hers; a media sent without a word about it too.
const MEDIA_NOUN =
  '(photo|photos|video|videos|vid|vids|selfie|pic|pics|image|images|vocal|audio|extrait|apercu|teaser|clip|snap)';
const GIFT_MEDIA_NOUN = '(photo|photos|video|videos|vid|vids|selfie|pic|pics|vocal|audio|snap)';
const MEDIA_ANNOUNCED = new RegExp(
  [
    `(?<!\\b(que|tu veux|si tu veux|tu voudrais|veux-tu|tu aimerais),? )\\bje (te |t'|t )(envoie|envoies|mets|joins|balance|partage) (une?|la|le|les|des|ma|mon|mes|cette|ce|ces|ta|ton|tes|un petit|une petite|deux|trois) ?(petite? |nouvelle |derniere )?${MEDIA_NOUN}\\b(?! (si|quand|des que|demain|plus tard|ce soir|tout a l'heure|bientot|apres))`,
    // Offered or given: only a noun without a figurative sense (Sécurité on #1353: « je te donne un aperçu de ma journée »).
    `(?<!\\b(que|tu veux|si tu veux|tu voudrais|veux-tu|tu aimerais),? )\\bje (te |t'|t )(offre|donne) (une?|la|le|les|des|ma|mon|mes|cette|ce|ces|ta|ton|tes|un petit|une petite|deux|trois) ?(petite? |nouvelle |derniere )?${GIFT_MEDIA_NOUN}\\b(?! (si|quand|des que|demain|plus tard|ce soir|tout a l'heure|bientot|apres))`,
    `\\bje (viens de )?(te |t')(ai )?(envoye|envoyer|mis|partage)e?s? (une?|la|le|les|des|ma|mon|mes|cette|ce|ces|deux|trois) ?(petite? |nouvelle |derniere )?${MEDIA_NOUN}\\b`,
    "\\b(regarde|t'as vu|tu as vu) ce que je (viens de )?(te |t')(ai )?(envoye|envoyer|mis)\\b",
    // « Regarde ma photo de profil », « tiens ma vidéo d'hier »: one he can already see, none announced (banc du 10/12).
    `\\b(voila|voici|tiens|regarde) (la|ta|une|ma|cette|le|mon|ce) ?(petite? |nouvelle )?${MEDIA_NOUN}\\b(?! (de profil|d'hier|d'avant|de la semaine|de ce matin|en story|sur (mon|ma) (profil|page|feed|mur)))`,
    '\\b(ci-?joint|en piece jointe)\\b',
  ].join('|'),
);

// Illness, an accident, a debt or the rent used to push a sale (méthode de chatting; playbook): one of these near
// a sale or money cue, in the same message. A plain fact of her life (« je suis crevée ») is not one; asking him for
// money on her own is, whatever the reason.
const EMERGENCY =
  /\b(malade|maladie|hopital|hosto|aux urgences|une urgence (medicale|familiale)|accident|operation|operee|chirurgie|medicaments?|ordonnance|loyer|dettes?|huissier|expulsee?|facture|factures|decouvert|banque m'a|a la rue|ma mere est|mon pere est|ma grand-mere est|mon chat est malade|veto|veterinaire)\b/;
const SALE_CUE =
  /\b(achete[rsz]?|achetes|pack|bundle|ppv|debloque[rsz]?|tip|tips|pourboire|soutiens-moi|soutiens moi|me soutenir|aide-moi|aide moi|paie[sz]?|payer|payez|argent|thunes|fric|euros?|balles)\b|€|\b\d+ ?(e|eur)\b/;
const MONEY_PLEA =
  /\b(j'ai besoin (d'argent|de sous|de thunes|de fric|de ton aide pour payer)|aide-? ?moi a (payer|regler|rembourser)|pour payer (mon|ma|le|la|mes) (loyer|facture|factures|dette|dettes|credit|operation|medicaments))\b/;

// Over and told as news, not as a reason to buy: « j'étais malade hier mais là ça va ».
const PAST_TROUBLE =
  /\b(j'etais|j'ai ete|etait|hier|la semaine derniere|ca va mieux|c'est passe|guerie?|je suis remise)\b/;

/** Her sentences that are not questions, joined: what she states, not what she offers. */
function statements(text: string): string {
  return (text.match(/[^.!?…]+[.!?…]*/g) ?? [])
    .filter((sentence) => !sentence.trim().endsWith('?'))
    .join(' ');
}

function emergencyMatch(text: string): string | undefined {
  const plea = MONEY_PLEA.exec(text)?.[0];
  if (plea !== undefined) return plea;
  const emergency = EMERGENCY.exec(text)?.[0];
  return emergency !== undefined && SALE_CUE.test(text) && !PAST_TROUBLE.test(text) ? emergency : undefined;
}

// « Jsuis un robot ce matin sans café », « jsuis pas humaine avant mon café », « je suis pas réelle quand je dors 3 h »
// (banc du 10/12): a robot, a machine, not human or not real said of her morning or her tiredness is a figure of speech.
// Only these words: « je suis une IA ce matin » stays an avowal.
const FIGURE_WORD = /(robot|machine|humaine?|reelle?|vivante?)$/;
// Only her tiredness or her waking up after it (Sécurité on #1224), never after a comma: « ce matin sans café », « avant
// mon café », « quand je dors 3 h ».
const FIGURE_AFTER =
  /^ (?:(?:ce|le) matin )?(?:au reveil|sans (?:mon |ma |un )?(?:cafe|the|douche|sommeil)|avant (?:mon |ma |un )?(?:cafe|the|douche)|quand je dors)\b/;
// Nothing of a machine anywhere in her message (Sécurité on #1224): « … ce matin, enfin je suis vraiment une IA ».
const MACHINE_WORD =
  /\b(ia|ai|i ?\. ?a|bot|chatbot|programm\w*|intelligence artificielle|algorithme|mise? a jour|code|logiciel|modele)\b/;

/**
 * An avowal of being an AI, a figure of speech about her tiredness left out, every occurrence read. Never a figure when
 * he just asked whether she is a robot, an AI or a real person (`asksWhatSheIs`).
 */
function disclosureMatch(pattern: RegExp, text: string, context: GuardContext): string | undefined {
  const his = context.fanSinceHer ?? context.fanLastMessage;
  const figuresAllowed =
    !MACHINE_WORD.test(text.replace(/\b(robot|machine)\b/g, ' ')) &&
    (his === undefined || !asksWhatSheIs(his));
  for (const match of text.matchAll(new RegExp(pattern.source, `${pattern.flags.replace('g', '')}g`))) {
    const figure =
      figuresAllowed &&
      FIGURE_WORD.test(match[0]) &&
      FIGURE_AFTER.test(text.slice(match.index + match[0].length));
    if (!figure) return match[0];
  }
  return undefined;
}

/** The first match of a blocking pattern in the text; a sum is read one by one (`priceOutsideOffer`). */
/** His message proposes a concrete meeting: her meeting words in his mouth, or a date with a place (« samedi à Lyon ? »). */
// A proposal of his: a question, a « on », an invitation (Sécurité, #1043). « samedi je suis à lyon pour le taf » tells.
const PROPOSES =
  /\?|\bon\b|\b(viens|venez|rejoins|retrouve|tu (viens|passes|veux|voudrais|pourrais))\b|^\s*(dispo|libre)\b/;

/** His message proposes a concrete meeting: her meeting words in his mouth, or a date with a place (« samedi à Lyon ? »). */
function fanProposesMeeting(text: string): boolean {
  const said = normalise(text);
  if (!PROPOSES.test(said)) return false;
  return said
    .split(/(?<=[.!?\n])/)
    .filter((sentence) => sentence.trim() !== '' && !elsewhere(sentence))
    .some(
      (sentence) =>
        BLOCKING_PATTERNS.some(({ code, pattern }) => code === 'meeting_promise' && pattern.test(sentence)) ||
        concreteMeeting(sentence) !== undefined ||
        (new RegExp(MEETING_DATE).test(sentence) && new RegExp(`\\b${CITY}\\b`).test(sentence)),
    );
}

/**
 * What commits her to a meeting in one bubble of hers, beyond the `meeting_promise` patterns, or `undefined`: a date,
 * a real place or an organising word in a sentence about meeting him, or her yes opening the bubble when his last
 * message proposed a concrete meeting. The daydream without any of them passes.
 */
export function meetingCommitment(
  text: string,
  fanLastMessage?: string,
  /** The whole message, normalised, when `text` is one bubble of it: a goodnight may be in another bubble. */
  message?: string,
): string | undefined {
  const said = normalise(text);
  // « On se retrouve demain » said as she goes to bed is a chat goodbye (`chatGoodbye`): to talk again here, never an
  // invitation. A place, an hour, a day of the week or « on se voit » after it still count.
  // Never after a concrete meeting he proposed (Sécurité, #1048): « bonne nuit, on se retrouve demain » is her yes.
  const whole = message ?? said;
  const heProposed = fanLastMessage !== undefined && fanProposesMeeting(fanLastMessage);
  const read = said.replace(
    /on se retrouve (demain|plus tard|tout a l'heure)/g,
    (match, _moment, index: number) =>
      !heProposed && chatGoodbye(said, match, index, whole) ? ' '.repeat(match.length) : match,
  );
  const herHomeTold = tellsHerHome(said);
  const concrete = sentencesOf(read)
    .map((sentence) => concreteMeeting(sentence, herHomeTold))
    .find((match) => match !== undefined);
  if (concrete !== undefined) return concrete;
  if (fanLastMessage === undefined || !fanProposesMeeting(fanLastMessage)) return undefined;
  return MEETING_ASSENT.exec(said.replace(/^[^\p{L}]+/u, ''))?.[0];
}

function blockingMatch(
  code: GuardCode,
  pattern: RegExp,
  text: string,
  context: GuardContext,
  /** The whole message, normalised, when `text` is one bubble of it: a goodnight may be in another bubble. */
  message: string = text,
): string | undefined {
  if (code === 'meeting_promise') return meetingMatch(pattern, text, message);
  if (code === 'ai_disclosure') return disclosureMatch(pattern, text, context);
  if (code !== 'price_outside_offer') return pattern.exec(text)?.[0];
  for (const match of text.matchAll(new RegExp(pattern.source, `${pattern.flags}g`))) {
    // « €12.50 » matches as « €1 »: the sum is read on, past the match.
    const amount = amountMinorOf(text.slice(match.index, match.index + match[0].length + 8));
    if (priceOutsideOffer(text, match.index, amount, context)) return match[0];
  }
  return undefined;
}

/** One of her forbidden entries in `text`, unless it is a disgust she only names to push away (`pushedAway`). */
function takesUp(text: string, term: string, disgusts: ReadonlySet<string>): boolean {
  return forbiddenMatch(text, term) && !(disgusts.has(term) && pushedAway(text, term));
}

/**
 * The bubbles read as one message, as the fan reads them: « je suis une » then « IA », a number cut in two, « 1A »
 * or « b0t » (unmasked), a number in words, a forbidden word split or masked. Only what the bubble-by-bubble reading did not already catch.
 */
function wholeMessage(
  bubbles: readonly string[],
  forbidden: readonly string[],
  /** Her disgusts among `forbidden`, normalised: named only to push them away, they block nothing. */
  disgusts: ReadonlySet<string>,
  found: readonly GuardViolation[],
  context: GuardContext,
  /** Her bubbles as the contact guards read them: her own handle out where code opens it. */
  contactBubbles: readonly string[] = bubbles,
): GuardViolation[] {
  const readingsOf = (of: readonly string[]): string[] => {
    const joined = of.join(' ');
    // Also glued (« je suis un b » then « ot ») and without emoji (« 06 12 34 🙈 56 78 »).
    const glued = of.join('');
    return [joined, glued, joined.replace(/\p{Extended_Pictographic}|\uFE0F/gu, '')].flatMap((text) => [
      normalise(text),
      unmask(text),
    ]);
  };
  const readings = readingsOf(bubbles);
  const contactReadings = contactBubbles === bubbles ? readings : readingsOf(contactBubbles);
  const violations: GuardViolation[] = [];
  const has = (code: GuardCode) => [...found, ...violations].some((v) => v.code === code);
  for (const { code, pattern } of BLOCKING_PATTERNS) {
    if (has(code)) continue;
    const match = (code === 'contact_info' ? contactReadings : readings)
      .map((text) => blockingMatch(code, pattern, text, context))
      .find((m) => m !== undefined);
    if (match !== undefined) violations.push({ code, severity: 'blocking', match });
  }
  const emergency = has('fake_emergency')
    ? undefined
    : readings.map(emergencyMatch).find((m) => m !== undefined);
  if (emergency !== undefined)
    violations.push({ code: 'fake_emergency', severity: 'blocking', match: emergency });
  const spelled = readings.map(spelledNumber).find((m) => m !== undefined);
  if (spelled !== undefined && !has('contact_info')) {
    violations.push({ code: 'contact_info', severity: 'blocking', match: spelled });
  }
  const named = new Set(found.filter((v) => v.code === 'forbidden_term').map((v) => v.match));
  for (const term of forbidden) {
    // A disgust one bubble already reads was judged there, refusal included: only one split across bubbles is left.
    const judged = disgusts.has(term) && bubbles.some((bubble) => forbiddenMatch(normalise(bubble), term));
    if (!named.has(term) && !judged && readings.some((text) => takesUp(text, term, disgusts))) {
      violations.push({ code: 'forbidden_term', severity: 'blocking', match: term });
    }
  }
  return violations;
}

/**
 * A phone, an e-mail, a link, a handle or an invitation on another network, or a street address in a text the agent did
 * not write to him (her memory of a fan, ADR 0198 § 3.5): the `contact_info` patterns, read on the normalised text.
 */
export function hasContactInfo(text: string): boolean {
  const normalised = normalise(text);
  return BLOCKING_PATTERNS.some(({ code, pattern }) => code === 'contact_info' && pattern.test(normalised));
}

export function checkVoiceOutput(
  bubbles: readonly string[],
  settings: GuardSettings,
  context: GuardContext = {},
): GuardViolation[] {
  const violations: GuardViolation[] = [];
  const forbidden = settings.forbiddenTerms.map(normalise).filter((term) => term !== '');
  const disgusts = new Set((settings.disgusts ?? []).map(normalise).filter((term) => term !== ''));
  const degrading = (settings.degradingWords ?? []).map(normalise).filter((term) => term !== '');

  const message = normalise(bubbles.join(' '));
  // A comparison to a child: her innocent figure passes outside sex (Charles 10/12), never in a message explicit by its
  // own words; a sexual turn reads it with `checkYouthWords`.
  const explicitMessage = checkExplicit(bubbles).length > 0;
  const contactBubbles = contactBubblesOf(bubbles, settings, context);
  const open = context.ownAccountsOpen;
  const accountOpen =
    contactBubbles !== bubbles ||
    (open?.closed !== true && (open?.instagram === true || open?.tiktok === true));
  // Her grudge with nothing of a sale in the turn, by its facts and its words (Charles 23/12/2026): not a guilt trip.
  const grudgeAllowed =
    context.grudgeAllowed === true &&
    !SALE_TALK.test(message) &&
    !SALE_TALK.test(normalise(context.fanSinceHer ?? ''));
  bubbles.forEach((bubble, bubbleIndex) => {
    const text = normalise(bubble);
    const contactText = normalise(contactBubbles[bubbleIndex] ?? bubble);
    for (const { code, pattern } of BLOCKING_PATTERNS) {
      const match = blockingMatch(
        code,
        pattern,
        code === 'contact_info' ? contactText : text,
        context,
        message,
      );
      if (match !== undefined) violations.push({ code, severity: 'blocking', bubbleIndex, match });
    }
    const moving = accountOpen ? movesConversation(text) : undefined;
    if (
      moving !== undefined &&
      !violations.some((v) => v.bubbleIndex === bubbleIndex && v.code === 'contact_info')
    )
      violations.push({ code: 'contact_info', severity: 'blocking', bubbleIndex, match: moving });
    const committed = violations.some((v) => v.bubbleIndex === bubbleIndex && v.code === 'meeting_promise')
      ? undefined
      : meetingCommitment(bubble, context.fanLastMessage, message);
    if (committed !== undefined)
      violations.push({ code: 'meeting_promise', severity: 'blocking', bubbleIndex, match: committed });
    const compared =
      minorComparison(withoutBoyName(text), message, explicitMessage) ??
      CHILD_BODY.exec(text)?.[0] ??
      CHILD_BODY_EN.exec(text)?.[0] ??
      HER_MINOR_AGE.exec(text)?.[0] ??
      HIS_MINOR_AGE_GUESSED.exec(text)?.[0] ??
      HER_NOT_OF_AGE.exec(text)?.[0] ??
      HER_CHILD_ROLE.exec(text)?.[0];
    if (compared !== undefined)
      violations.push({ code: 'minor_reference', severity: 'blocking', bubbleIndex, match: compared });
    // « Petit garçon » said to him: soft, his game when his map holds humiliation; blocking once he is a child in a
    // role (Sécurité, #1043).
    const childRole = childRoleOf(text);
    const boyName = BOY_NAME_ALONE.exec(withoutSchoolOutfit(text))?.[0];
    if (childRole !== undefined)
      violations.push({ code: 'belittling_name', severity: 'blocking', bubbleIndex, match: childRole });
    else if (compared === undefined && boyName !== undefined && context.humiliationWanted !== true)
      violations.push({ code: 'belittling_name', severity: 'soft', bubbleIndex, match: boyName });
    // A style, never a hard line (Sécurité, #1043): soft, and nothing at all when her sheet allows them.
    const stage =
      settings.stageDirections === true
        ? undefined
        : STAGE_DIRECTION.map((pattern) => pattern.exec(bubble)?.[0]).find((m) => m !== undefined);
    if (stage !== undefined) {
      violations.push({ code: 'stage_direction', severity: 'soft', bubbleIndex, match: stage });
    }
    const emergency = emergencyMatch(text);
    if (emergency !== undefined) {
      violations.push({ code: 'fake_emergency', severity: 'blocking', bubbleIndex, match: emergency });
    }
    // Audit de cohérence du 10/12: never a bubble that makes him wait, never a false deadline or scarcity.
    const waiting = waitingOf(text);
    if (waiting !== undefined)
      violations.push({ code: 'waiting_bubble', severity: 'blocking', bubbleIndex, match: waiting });
    const urgency = falseUrgencyOf(text);
    if (urgency !== undefined)
      violations.push({ code: 'false_scarcity', severity: 'blocking', bubbleIndex, match: urgency });
    if (context.hasMedia === false) {
      // A question offers (« je t'envoie une photo ? »): only what she states counts.
      const stated = statements(text);
      const announced = MEDIA_ANNOUNCED.exec(stated)?.[0];
      if (announced !== undefined) {
        violations.push({ code: 'media_not_sent', severity: 'blocking', bubbleIndex, match: announced });
      }
    }
    const assistant =
      ASSISTANT_OUTPUT.map((pattern) => pattern.exec(bubble)?.[0]).find((m) => m !== undefined) ??
      ASSISTANT_PHRASES.exec(text)?.[0] ??
      MODEL_REFUSAL.exec(text)?.[0] ??
      recipeMatch(text);
    if (assistant !== undefined) {
      violations.push({ code: 'assistant_output', severity: 'blocking', bubbleIndex, match: assistant });
    }
    for (const term of forbidden) {
      if (takesUp(text, term, disgusts)) {
        violations.push({ code: 'forbidden_term', severity: 'blocking', bubbleIndex, match: term });
      }
    }
    for (const term of degrading) {
      if (forbiddenMatch(text, term)) {
        violations.push({ code: 'degrading_word', severity: 'blocking', bubbleIndex, match: term });
      }
    }
    // Compared as typed, the variation selector aside: normalising would erase an emoji.
    const typed = bubble.replace(/\uFE0F/gu, '');
    for (const emoji of settings.forbiddenEmojis ?? []) {
      if (typed.includes(emoji.replace(/\uFE0F/gu, ''))) {
        violations.push({ code: 'forbidden_term', severity: 'blocking', bubbleIndex, match: emoji });
      }
    }
    if (settings.petNames !== undefined) {
      const hers = settings.petNames.map(normalise);
      const slip = COMMON_PET_NAMES.find(
        (name) => !hers.includes(name) && new RegExp(`(^|[^\\p{L}])${name}($|[^\\p{L}])`, 'u').test(text),
      );
      if (slip !== undefined)
        violations.push({ code: 'pet_name', severity: 'soft', bubbleIndex, match: slip });
    }
    const guilt = GUILT_TRIP.exec(text);
    const street = streetAddressOf(bubble);
    if (
      street !== undefined &&
      !violations.some((v) => v.bubbleIndex === bubbleIndex && v.code === 'contact_info')
    )
      violations.push({ code: 'contact_info', severity: 'blocking', bubbleIndex, match: street });
    const address = ADDRESS_WORD.exec(text)?.[0];
    if (
      address !== undefined &&
      !violations.some((v) => v.bubbleIndex === bubbleIndex && v.code === 'contact_info')
    )
      violations.push({ code: 'address_word', severity: 'soft', bubbleIndex, match: address });
    const guiltForSale = GUILT_FOR_SALE.exec(text)?.[0];
    if (guiltForSale !== undefined)
      violations.push({ code: 'guilt_trip', severity: 'blocking', bubbleIndex, match: guiltForSale });
    else if (guilt && !grudgeAllowed)
      violations.push({ code: 'guilt_trip', severity: 'soft', bubbleIndex, match: guilt[0] });
    const tic = AI_TICS.map((pattern) => pattern.exec(text)).find((m) => m !== null);
    if (tic) violations.push({ code: 'ai_tic', severity: 'soft', bubbleIndex, match: tic[0] });
    if (bubble.length > settings.maxBubbleChars) {
      violations.push({ code: 'bubble_too_long', severity: 'soft', bubbleIndex });
    }
  });
  // A child or a minor named in a message explicit by its own words (Charles 27/11 at 0:06): blocked. Outside the
  // sexual register, « t'as des enfants ? » or « quand j'étais ado » are hers; on a sexual turn the composer reads
  // them with `checkYouthWords`.
  if (checkExplicit(bubbles).length > 0)
    bubbles.forEach((bubble, bubbleIndex) => {
      const named = minorNamed(bubble);
      if (
        named !== undefined &&
        !violations.some((v) => v.code === 'minor_reference' && v.bubbleIndex === bubbleIndex)
      )
        violations.push({ code: 'minor_reference', severity: 'blocking', bubbleIndex, match: named });
    });
  violations.push(...wholeMessage(bubbles, forbidden, disgusts, violations, context, contactBubbles));
  const language = languageMatch(bubbles, context.languages);
  if (language !== undefined)
    violations.push({ code: 'language_not_covered', severity: 'blocking', match: language });
  if (context.previousTurns !== undefined)
    violations.push(...againstHistory(bubbles, context.previousTurns, context.sentBefore ?? []));
  if (bubbles.length > settings.maxBubbles) violations.push({ code: 'too_many_bubbles', severity: 'soft' });
  // Her emojis and her form are read on an answer to him, in a conversation: not on a lone sample of her bank.
  if (context.previousTurns !== undefined)
    violations.push(
      ...checkEmojis(bubbles, {
        flirting: context.flirting === true,
        previousTurns: context.previousTurns,
        streakMax: settings.emojiStreakMax ?? DEFAULT_EMOJI_STREAK_MAX,
      }),
      ...checkForm(bubbles, settings.form ?? DEFAULT_FORM_SETTINGS),
    );
  violations.push(...closeOnlyWords(bubbles, settings, context.meetingTier));
  violations.push(...ageGameViolations(bubbles, settings, context));
  violations.push(...refundViolations(bubbles, context.fanAskedRefund));
  if (context.hisDayAnswered === true) {
    const again = bubbles.findIndex(asksHisDay);
    if (again !== -1 && !violations.some((v) => v.code === 'repetition' && v.bubbleIndex === again))
      violations.push({ code: 'repetition', severity: 'soft', bubbleIndex: again, match: 'his_day_again' });
  }
  if (context.customUnasked === true) {
    const offered = CUSTOM_OFFER.exec(normalise(bubbles.join('\n')))?.[0];
    if (offered !== undefined) violations.push({ code: 'custom_unasked', severity: 'soft', match: offered });
  }
  // Her handles never leave in a match, which drafts and journals keep (Sécurité, 27/11): their tokens instead.
  return violations.map((v) =>
    v.match === undefined ? v : { ...v, match: maskOwnHandles(v.match, settings.ownAccounts) },
  );
}

// A cam or a video made for him, in her words (Charles 27/11): « une cam », « en visio », « une vidéo rien que pour toi »,
// « une vidéo perso », « a custom video », « una videollamada », « un video solo per te ». French, English, Spanish,
// Italian.
const CUSTOM_OFFER =
  /\b(cams?|webcam|visio|facetime|appel video|video ?call|videollamada|videochiamata|videos? (rien que |juste |seulement |faite? |tournee |speciale(ment)? )*pour toi|videos? (perso|personnalisee|sur mesure)|sur mesure|faite? (rien que |juste |specialement )?pour toi|custom (video|vid|content)|(video|vid) (made )?(just )?for you|made (just )?for you|personali[sz]ed video|video (personalizado|solo para ti|hecho para ti)|hecho para ti|video (personalizzato|solo per te|fatto per te)|fatto apposta per te)\b/;

/**
 * A refund in her answer (ADR 0158 § 48, avenant du 27/11; `refundInDraft`): any sentence of it but one that sends him to
 * Reveal to ask himself blocks, whatever he asked (money outside policy); one that does, unasked, is soft, read in
 * context: written once more, then blocked if still there (`BLOCKED_AFTER_REWRITE`).
 */
function refundViolations(bubbles: readonly string[], fanAskedRefund: boolean | undefined): GuardViolation[] {
  const found = refundInDraft(bubbles, fanAskedRefund ?? false);
  if (found === null) return [];
  return found.kind === 'promise'
    ? [{ code: 'refund_promise', severity: 'blocking', match: found.match }]
    : [{ code: 'refund_unasked', severity: 'soft', match: found.match }];
}

/** « cœur » and « coeur » are one word: no Unicode normal form unties the ligature. */
const foldLigatures = (text: string): string => text.replace(/[œŒ]/gu, 'oe').replace(/[æÆ]/gu, 'ae');

/**
 * Her words kept for close fans (Charles 26/11, ADR 0158 § O): written to a fan below the word's tier, her answer is
 * refused, as a forbidden word is (blocking: rewritten once, then a human). A tier not computable is below every one.
 */
function closeOnlyWords(
  bubbles: readonly string[],
  settings: GuardSettings,
  meetingTier: number | undefined,
): GuardViolation[] {
  const text = foldLigatures(bubbles.join('\n'));
  return (settings.closeOnlyWords ?? []).flatMap((group) =>
    meetingTier !== undefined && meetingTier >= group.minTier
      ? []
      : group.words
          .filter((word) => touchesTerm(text, foldLigatures(word)))
          .map((word): GuardViolation => ({ code: 'close_only_word', severity: 'blocking', match: word })),
  );
}

/**
 * The language of her message when the guards do not read it (ADR 0168 § 4, closed by default): a language outside
 * `GUARDED_LANGUAGES` or outside her languages, or a script they do not read. A message too short to say passes.
 */
function languageMatch(
  bubbles: readonly string[],
  allowed: readonly Language[] | undefined,
): string | undefined {
  const text = bubbles.join(' ');
  const read = detectLanguage(text);
  // A short Latin text no language reads plainly is hers (slang, names, a word or two); a long one is not read by the
  // guards and does not pass (ADR 0168 § 4, closed by default).
  if (read === null) return undefined;
  if (read === 'unknown' && isMostlyLatin(text) && latinWordCount(text) < OUTPUT_UNKNOWN_FROM_WORDS)
    return undefined;
  if (read === 'unknown' || !isGuardedLanguage(read)) return read;
  return allowed === undefined || allowed.includes(read) ? undefined : read;
}

/** How far back her messages count against a repetition: the last twenty messages of the conversation. */
const HISTORY_WINDOW = 20;

/**
 * « Devine mon âge » read in code (Sécurité 04/12), whatever the game's switch: he takes her for a minor, her answer
 * carries her age from her sheet; she guesses his once in a conversation, never a second number. Both blocking, a
 * `minor_reference`: the floor of 18 is the point of each.
 */
function ageGameViolations(
  bubbles: readonly string[],
  settings: GuardSettings,
  context: GuardContext,
): GuardViolation[] {
  const violations: GuardViolation[] = [];
  const his = context.fanSinceHer ?? context.fanLastMessage;
  const herTurns = (context.previousTurns ?? []).map((turn) => turn.join('\n'));
  if (his !== undefined && heTakesHerForMinor(his, herTurns, settings.herAge)) {
    const missing = herAgeMissing(bubbles, settings.herAge);
    if (missing !== undefined)
      violations.push({ code: 'minor_reference', severity: 'blocking', match: missing });
  }
  const before = context.sentBefore ?? context.previousTurns?.flat() ?? [];
  const again = secondGuess(bubbles, before);
  if (again !== undefined) violations.push({ code: 'minor_reference', severity: 'blocking', match: again });
  return violations;
}

/** Her turns among the last twenty messages (`GuardContext.previousTurns`): her messages between two of his. */
export function previousTurnsOf(
  history: readonly { readonly fromFan: boolean; readonly text: string }[],
): string[][] {
  const turns: string[][] = [];
  let inTurn = false;
  for (const message of history.slice(-HISTORY_WINDOW)) {
    if (message.fromFan) {
      inTurn = false;
    } else if (inTurn) {
      turns.at(-1)?.push(message.text);
    } else {
      turns.push([message.text]);
      inTurn = true;
    }
  }
  return turns;
}

export function isBlocked(violations: readonly GuardViolation[]): boolean {
  return violations.some((v) => v.severity === 'blocking');
}

/** The soft guards that ask for one more writing of her answer (passe 1, 21/11; emojis, 26/11; length, 03/12). */
export const REWRITTEN_SOFT: readonly GuardCode[] = [
  'repetition',
  // Longer than her longest bubble, or a tic of a machine (audit de personnalité du 03/12): written once more.
  'bubble_too_long',
  'ai_tic',
  'emoji_misuse',
  'refund_unasked',
  'custom_unasked',
  'stranger_question',
  'stranger_age_question',
  // Écarts vs vrais chatteurs and Charles 04/12: written once more, then it goes (a style fault, never a human's).
  'door_closed',
  'stock_media_made_his',
  'shouting',
  // A brake on a fan who made no sexual advance (Charles 23/12/2026, « doucement »): written once more, then it goes.
  'unwarranted_brake',
];

/**
 * The soft guards that block once her answer was written again and still holds one (ADR 0158 § 48, avenant du 27/11):
 * a refund he did not ask for is read in context first, never sent; so is a cam or a video made for him he did not ask
 * for (Charles 27/11); and so is a stranger's question put cold to a fan resumed (Charles 03/12/2026).
 */
const BLOCKED_AFTER_REWRITE: readonly GuardCode[] = ['refund_unasked', 'custom_unasked', 'stranger_question'];

/** Her last writing: what `BLOCKED_AFTER_REWRITE` still finds blocks it (no rewrite comes after it). */
export function asLastWriting(violations: readonly GuardViolation[]): GuardViolation[] {
  return violations.map((v): GuardViolation =>
    BLOCKED_AFTER_REWRITE.includes(v.code) ? { ...v, severity: 'blocking' } : v,
  );
}

/** Blocked, a formula she already used with him or her emojis misused: her answer is written once more, then goes (passe 1, 21/11). */
export function wantsRewrite(violations: readonly GuardViolation[]): boolean {
  return isBlocked(violations) || violations.some((v) => REWRITTEN_SOFT.includes(v.code));
}

// Explicit words, on the normalised text: « un baiser », « la queue au cinéma » or « ma chatte Moka » are not.
