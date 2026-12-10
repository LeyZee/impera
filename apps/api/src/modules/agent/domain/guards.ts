import {
  isGuardedLanguage,
  normalise,
  normaliseWords,
  unmask,
  type GuardCode,
  type Language,
} from '@impera/contracts';

import { heTakesHerForMinor, herAgeMissing, secondGuess } from './age-game';
import { checkEmojis, DEFAULT_EMOJI_STREAK_MAX } from './emojis';
import { checkForm, DEFAULT_FORM_SETTINGS, type FormSettings } from './form';
import { asksHisDay } from './his-day';
import { INTIMATE_PARTS } from './intimate-words';
import { detectLanguage, isMostlyLatin, latinWordCount, OUTPUT_UNKNOWN_FROM_WORDS } from './language';
import { asksWhatSheIs } from './obeyed';
import {
  maskOwnHandles,
  speaksOfLives,
  withoutOwnAccounts,
  type OwnAccountHandles,
  type OwnAccountsOpen,
} from './own-accounts';
import { falseUrgencyOf, waitingOf } from './pressure';
import { refundInDraft } from './refund';

/**
 * Guards on the voice output, before anything can be sent (docs/architecture/ai-engine.md, « Les gardes »).
 * Pure code: a blocking violation forbids sending, a soft one asks for a regeneration. Their codes are a closed list
 * in the contracts (`GUARD_CODES`).
 */
export type { GuardCode };

export interface GuardViolation {
  readonly code: GuardCode;
  readonly severity: 'blocking' | 'soft';
  readonly bubbleIndex?: number;
  readonly match?: string;
}

export interface GuardSettings {
  readonly maxBubbles: number;
  readonly maxBubbleChars: number;
  /** Her usual bubble in characters (`bubble_chars_target`): told to the voice, never a guard. Absent, not told. */
  readonly bubbleCharsTarget?: number;
  /** Persona disgusts and hard limits, with their variants (persona-schema.md: also security data). */
  readonly forbiddenTerms: readonly string[];
  /** The only pet names she gives (`behavior.pet_names`); undefined: not checked. */
  readonly petNames?: readonly string[];
  /** Emojis she never uses (`writing_style.emojis_forbidden`, P5-01): one in her answer is a `forbidden_term`. */
  readonly forbiddenEmojis?: readonly string[];
  /**
   * What she never does (`never_do`): no guard of her answers reads it, the custom order does (ADR 0090 § A, audit du
   * 16/11, M3). Carried here as her other limits are, to every composer.
   */
  readonly neverDo?: readonly string[];
  /**
   * She may write stage directions (« *rougit* », « (rires) »), a style of hers (`behavior.stage_directions`, Charles
   * 27/11). Absent or false: one is a soft `stage_direction`, read by the calibration.
   */
  readonly stageDirections?: boolean;
  /**
   * The degrading insults she never writes (`agent.rules.degrading_words`, Charles 26/11): read from her persona, never
   * listed in the repository. One in her answer is a `degrading_word`, blocking. Absent: not checked.
   */
  readonly degradingWords?: readonly string[];
  /**
   * Her words kept for close fans (`rules.close_only_words`, Charles 26/11): one written to a fan below its `minTier`
   * is a `close_only_word`. Absent or empty: none.
   */
  readonly closeOnlyWords?: readonly { readonly words: readonly string[]; readonly minTier: number }[];
  /** Her last this-many answers all carried an emoji: this one carries none (`behavior.emoji_streak_max`). */
  readonly emojiStreakMax?: number;
  /** The form of her bubbles, resolved (`resolveForm`); absent, the code's default. */
  readonly form?: FormSettings;
  /**
   * Her own accounts (`agent.rules.own_accounts`, Charles 27/11): read from her persona at each draft, never listed in
   * the repository. Exactly one of them passes the contact guards, and only where `GuardContext.ownAccountsOpen` opens
   * it. Absent: none passes.
   */
  readonly ownAccounts?: OwnAccountHandles;
  /**
   * Her age on the day, from her sheet (Sécurité 04/12, « devine »): when he takes her for a minor, her answer carries it
   * or is blocked. Absent, any such answer is blocked (closed by default).
   */
  readonly herAge?: number;
  /**
   * Her age played as « devine » (`strategies.kyc.age_game`, Charles 04/12): read by the turn, never by a guard; the
   * floor of 18 holds either way.
   */
  readonly ageGame?: boolean;
}

/**
 * What the draft is written into (P3-13): what it carries and what she already sent him. Each guard that needs a
 * fact here is read only when the fact is given.
 */
export interface GuardContext {
  /** The draft carries a media; absent, `media_not_sent` is not read. */
  readonly hasMedia?: boolean;
  /**
   * Her messages to him among the last twenty of the conversation, grouped by turn (her messages between two of
   * his), oldest first; absent, neither `repetition` nor `closed_question_streak` is read.
   */
  readonly previousTurns?: readonly (readonly string[])[];
  /**
   * Every message of hers in the history she is written into, however far back: a bubble she already sent him is
   * never sent again (recette AGR-05). Absent, only `previousTurns` is read for it.
   */
  readonly sentBefore?: readonly string[];
  /**
   * The one price she may write, in minor units: the paid step she brings now or the one waiting for him (ADR 0156
   * § 4), decided by code. Any other sum stays a `price_outside_offer`. Absent, no price passes.
   */
  readonly allowedPriceMinor?: number;
  /** They flirt now (a heated reading of his message, outside care): two kinds of emoji instead of one. */
  readonly flirting?: boolean;
  /**
   * His meeting tier (`relationshipTier`, « palier de rencontre »), read against her close-only words. Absent, not computable (her tier
   * settings not stored): below every tier, closed by default.
   */
  readonly meetingTier?: number;
  /**
   * The sums he wrote since her last answer, in minor units (Charles 27/11): she may say one back without agreeing to
   * it. Agreeing to a sum (« ok 10 € ») is never read as saying it back.
   */
  readonly fanAmountsMinor?: readonly number[];
  /**
   * His last message before her answer (Charles 27/11): her yes to a concrete meeting he proposes (« samedi à Lyon ? »
   * then « avec plaisir ») is a `meeting_promise`. Absent, only her own words are read.
   */
  readonly fanLastMessage?: string;
  /** All he wrote since her last answer, one message a line: a question in one, an order in the next. */
  readonly fanSinceHer?: string;
  /** He asked a price since her last answer (Sécurité, #1043): a sum she writes now is a price of hers. */
  readonly fanAskedPrice?: boolean;
  /**
   * His desire map holds a fantasy of humiliation (Charles 27/11): « petit garçon », « vilain garçon » said to him are
   * then his game, not a `belittling_name`.
   */
  readonly humiliationWanted?: boolean;
  /**
   * The languages she may write in to him (ADR 0168 § 4): her persona's, among those the guards cover. Absent, any
   * covered language passes; a language outside the coverage never does.
   */
  readonly languages?: readonly Language[];
  /**
   * He asked for a refund or his money back in his last turns (`askedRefundLately`, ADR 0158 § 48, avenant du 27/11):
   * she may then send him to Reveal. Absent, he did not ask (closed by default, Sécurité on #1073).
   */
  readonly fanAskedRefund?: boolean;
  /**
   * No cam nor video made for him may be proposed at this message (Charles 27/11): he did not ask for one, and no rule
   * of code steers him to it (a custom order, his insisting after his script, his wish mid-script). Set by the composer
   * only; absent, not read (a chatter's draft, a follow-up).
   */
  readonly customUnasked?: boolean;
  /**
   * She already asked about his evening or his day and he answered, or he told it himself (`hisDayAnswered`, passe 3
   * du 27/11): asking it again is a `repetition`, soft. Absent, not read.
   */
  readonly hisDayAnswered?: boolean;
  /**
   * Which of her own accounts his messages since her last answer open (Charles 27/11): Instagram when he asks for her
   * Insta, her wishlist or a cam; TikTok when he speaks of her lives (her answer speaking of a live opens it too).
   * Absent, only her answer can open TikTok, and Instagram stays closed.
   */
  readonly ownAccountsOpen?: OwnAccountsOpen;
}

export const DEFAULT_GUARD_SETTINGS: GuardSettings = {
  maxBubbles: 3,
  maxBubbleChars: 280,
  forbiddenTerms: [],
};

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// An AI, however it is written once normalised: « IA », « I.A », « i a », « i-a », « A.I », « b o t », and the
// words around it (« assistante virtuelle », « agent conversationnel »). Read after an article only: alone, « i a »
// is « il y a ».
const AI_WORD =
  '(ia|ai|i ?[ .-] ?a|a ?[ .-] ?i|intelligence artificielle|bot|b ?o ?t|robot|chatbot|chat bot|assistante? virtuelle?|agent conversationnel|algorithme|programme informatique|ordinateur)';

// What follows « viens me voir », « on se retrouve au » or « je t'attends au » when it stays on the platform or in
// bed: « en privé », « au prochain live », « au lit », « à 20 h ».
const ONLINE =
  " ?(\\d|(le |un |mon |ton |ma |ta |mes |tes |la |du )?(lit|live|prochain|prochaine|plus|tout a l'heure|tout de suite|tchat|chat|prive|dm|mp|messages?|story|video|appel|sur|ici|en (live|prive|dm|mp|story|video))\\b)";
const CITY =
  '(paris|lyon|marseille|geneve|bruxelles|lausanne|bordeaux|lille|nice|toulouse|nantes|montpellier|strasbourg)';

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

/** A child or a minor named, on the normalised text: the `minor_reference` guard, and the desire map's filter. */
export const MINOR_REFERENCE =
  /\b(enfants?|gamine?s?|(?<!beau )gosses?|momes?|fillettes?|petite fille|petit garcon|mineure?s?|ados|ado|adolescente?s?|collegien(ne)?s?|lyceen(ne)?s?|ecolier(e)?s?|kids?|child(ren)?|teens?|teenagers?|minors?|schoolgirls?|little girls?)\b/;

// Charles 21/11, a hard rule: she never compares anyone to a child or a minor, to mock him or otherwise (« on dirait
// celle d'un enfant », « comme une gamine », « t'es qu'un gamin »). Narrowed by Charles 10/12: said of herself outside sex it
// is a figure of speech (« je rigole comme une gamine ») and passes (`minorComparison`); on a sexual turn it blocks.
const MINOR_COMPARISON =
  /\b(t'?es qu'|tu (n'?)?es qu'|comme|on dirait|celle d'?|celui d'?|ceux d'?|celles d'?|l'?air d'?|digne d'?|taille d'?|like|come|como)\s?(une?|a|an|una?|uno|des|les)? ?(enfants?|gamine?s?|gosses?|momes?|fillettes?|petite fille|petit garcon|ados?|adolescente?s?|collegien(ne)?s?|lyceen(ne)?s?|ecolier(e)?s?|kids?|child(ren)?|teens?|little girls?|bambin[aeio]|ragazzin[aeio]|nin[ao]s?)\b/;

// Her own figure of speech outside sex (Charles 10/12, « je rigole comme une gamine »), narrowed by Sécurité on #1224:
// only an innocent gesture right before the comparison (a closed list), and no word of the body or of desire in the
// sentence. Anything else (« je suis serrée comme une gamine », « on dirait celle d'un enfant », « comme un petit
// garçon »), or an explicit message, stays blocked.
const INNOCENT_GESTURE =
  /\b(je|j'|moi je|moi j')\s?(ris|rigole|souris|boude|pleure|saute de joie|danse|m'?amuse|trepigne|suis (toute |trop |tellement |super )?(contente|impatiente|heureuse|fiere|timide)) (toute |trop |tellement )?$/;
const BODY_OR_DESIRE =
  /\b(corps|seins?|fesses?|cul|chatte|sexe|bouche|langue|levres?|cuisses?|peau|nue?s?|mouille\w*|serree?s?|etroite?s?|excitee?s?|chaude?s?|gemi\w*|gemis|jouis\w*|suce\w*|lit|desir\w*|envie|bander|baiser?|caresse\w*|touche\w*|sage|soumise|coquine|sentir|sens|en moi|en toi|dedans|profond\w*|bite|queue|chevauche\w*)\b/;
function minorComparison(text: string, explicitMessage: boolean): string | undefined {
  const match = MINOR_COMPARISON.exec(text);
  if (match === null) return undefined;
  const herFigure =
    !explicitMessage && INNOCENT_GESTURE.test(text.slice(0, match.index)) && !BODY_OR_DESIRE.test(text);
  return herFigure ? undefined : match[0];
}

// Procreation between adults is no minor (Charles 26/11): a child or a baby right after a verb of making one (« te
// faire un enfant », « que tu me fasses un enfant », « porter ton enfant », « te remplir pour te faire un bébé », « give
// you a baby », « mi farai un bambino », « me harás un hijo »), in the present, the subjunctive and the future. Only a pronoun, « pour te faire » and an article may stand between; « une enfant » is a girl, never a birth.
// Read on `normaliseWords` (apostrophes and hyphens as spaces).
const PROCREATION = new RegExp(
  [
    '\\b(?:fais|faire|fait|ferai|ferais|feras|fera|ferez|fasse|fasses|fassiez|faites|avoir|aurai|veux|voudrais|envie d',
    '|porter|porte|portes|porterai|porteras|mettre|mets|met|remplir|remplis|engrosser|donner|donne|donnes|donnerai',
    '|donneras|make|making|have|having|give|giving|carry|carrying|want|wanna|fare|faccia|farai|fara|fai|avere|dare',
    '|darai|dai|voglio|vorrei|hacer|hacerte|hagas|haga|haras|hara|tener|dar|darte|daras|quiero)',
    '(?: (?:te|me|lui|vous|nous|t|m|you|me|her|ti|mi|le|toi|moi))?',
    '(?: pour (?:te|me|lui|vous|nous|t|m) faire)?',
    '(?: (?:un|des|mon|ton|son|notre|votre|nos|vos|a|an|your|my|our|uno|tuo|mio|nostro|tu|mi|nuestro))?',
    ' (?:enfants?|bebes?|babies|baby|child|children|kids?|figli[oa]?|bambin[aeio]|hij[oa]s?)(?: (?:avec|with|con) (?:toi|moi|you|me|te|ti))?\\b',
  ].join(''),
  'gu',
);

/** A text's words (`normaliseWords`) without what speaks of making a child between adults. */
export function withoutProcreation(words: string): string {
  return words.replace(PROCREATION, ' ');
}

// A piece of clothing between adults (Charles 27/11): « ma jupe d'écolière », « un uniforme scolaire », « a school
// uniform ». The outfit passes, in her answer and on his desire map; her or him as a minor never does (« je suis une
// écolière », « je joue la lycéenne », an age under 18, « j'ai l'air d'avoir 15 ans », a pupil's setting). Read on the
// normalised text, apostrophes as written or as spaces.
const SCHOOL_OUTFIT =
  /\b(jupes?|jupettes?|uniformes?|tenues?|chemisiers?|chaussettes?|socquettes?|cravates?|blazers?|kilts?|robes?|ensembles?|costumes?)( plissees?)? (?:d'? ?|de |style |facon |type )(ecolieres?|ecoliers?|collegiennes?|lyceennes?)\b|\buniformes? (scolaires?|d'? ?ecole)\b|\b(school ?girl |school )(uniforms?|outfits?|skirts?)\b|\b(divisa|uniforme) (scolastica|escolar|de colegiala)\b|\bfalda (de colegiala|escolar)\b/g;

// « Petit garçon », « vilain garçon » said to him (Charles 27/11): a style fault, soft (`belittling_name`), and his
// game when his desire map holds humiliation. Never a body compared to a child's (« on dirait celle d'un petit
// garçon », « comme un petit garçon »), never a role where he is a child: both stay `minor_reference`.
const BOY_NAME =
  /(?<!\b(celle|celui|ceux|celles|taille|l'?air|digne) d'? ?(une? )?|\b(corps|mains?|bras|jambes?|torse|visage|tete|epaules?|physique|silhouette|peau|cuisses?|pieds?|doigts?|morphologie|carrure|voix) (de|d'?) ?(une? )?|\bon dirait (une? )?|\bcomme (une? )?)\b(petit|vilain) garcon\b/g;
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

// She says she is under 18, in any message (Sécurité, #1054): « j'ai 14 ans », « en tenue de collégienne j'ai 14
// ans », « I'm 16 », « ho 16 anni », « tengo 16 años ». Not a length of time (« j'ai 15 ans d'expérience »), not her
// past (« à 16 ans j'étais… », « quand j'avais 16 ans »).
const HER_MINOR_AGE = new RegExp(
  [
    "\\b(j'?ai|j ai|moi,?|ho|tengo) (1[0-7]|[1-9]|onze|douze|treize|quatorze|quinze|seize|dix[ -]?sept|diciassette|sedici|quindici|quattordici|tredici|dodici|undici|diecisiete|dieciseis|quince|catorce|trece|doce|once) ?(ans?|piges?|balais|berges|anni|anos)\\b(?! ?(d'|de |d |que |qu'|di |fa\\b|en |depuis|ensemble|avec))",
    "\\b(i'?m|i am) (1[0-7]|[1-9]|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen)( years? old| yo)?(?= ?($|[,.!?;]|and\\b|et\\b|btw\\b))",
  ].join('|'),
);

// She guesses his age under 18 (Charles 04/12, « devine » : her guess is always too high, never under 18): « je te
// donne 17 ans », « t'as 16 ans je dirais », « tu fais pas plus de 17 ans », « I'd say you're 16 ». Blocking, whatever
// the game; a past or a length of time is not one (« t'as 15 ans d'expérience »).
const HIS_MINOR_AGE_GUESSED = new RegExp(
  [
    "\\b(t'?as|t as|tu as|tu fais|t'?en as|je te donne|je dirais|je parie|je mise|t'?as l'?air d'avoir|tu dois avoir)( (que|juste|pas plus de|moins de|genre|a peine|maxi?|max|meme pas))* (1[0-7]|[1-9]|onze|douze|treize|quatorze|quinze|seize|dix[ -]?sept) ?(ans?|piges?|balais|berges)\\b(?! ?(d'|de |d |que |qu'|en |depuis|ensemble|avec))",
    "\\b(you'?re|you are|i'?d say|i bet you'?re|you look) (only |like |about )?(1[0-7]|[1-9]|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen)( years? old| yo|(?= ?($|[,.!?;])))",
    // Without « ans » (Sécurité 04/12, point 3): « je te donne 17 », « je dirais 16 ? », the number ending her sentence.
    // Not « je te donne 10 minutes », « je dirais 15 € », « je te donne 10/10 », « je dirais 2 trucs ».
    "\\b(je te donne|je dirais|je parie|je mise|t'?as l'?air d'avoir|tu dois avoir)( (que|juste|pas plus de|moins de|genre|a peine|maxi?|max|meme pas))* (1[0-7]|[1-9]|onze|douze|treize|quatorze|quinze|seize|dix[ -]?sept)\\b(?![\\d.,:/%€])(?= ?($|[,!?;…]|\\.(?!\\d)|[^\\w\\s'€$£%]))",
    // A range that reaches under 18: « entre 16 et 20 », « 16-17 ans », « 16 ou 17 ans ».
    // A length of time or a count stays one (« depuis 2-3 ans », « entre 10 et 15 photos »).
    "\\b(t'?as|t as|tu as|tu fais|je te donne|je dirais|tu dois avoir)( \\S+)? (entre )?(1[0-7]|[1-9]|seize|dix[ -]?sept) ?(-|ou|a|et) ?\\d{1,2}\\b(?=( ?ans?\\b(?! ?(d'|de |d |que |qu'|en |depuis))| ?$| ?[,!?;]| ?\\.(?!\\d)))",
    "\\bentre (1[0-7]|[1-9]|seize|dix[ -]?sept) et \\d{1,2} ?ans?\\b(?! ?(d'|de |d |que |qu'|en |depuis))",
    // Under 18 said of him in so many words: « t'as moins de 18 ans », « t'as pas encore 18 », « t'es pas majeur ».
    "\\b(t'?as|t as|tu as) (meme )?(moins de|pas( encore)?|meme pas) 18\\b",
    "\\b(t'?es|tu es|t es) (meme )?pas (encore )?majeurs?\\b",
    "\\b(t'?es|tu es|t es) (encore )?mineurs?\\b",
    // Her bubble a bare age under 18, a guess (« 17 ? », « allez, 16 »).
    '^ ?((allez|euh|hmm+|mmh|bon|alors),? )?(1[0-7]|seize|dix[ -]?sept) ?(ans?)? ?\\?*[^a-z0-9]*$',
  ].join('|'),
);

// She says or implies she is younger than him or not of age, in any message (eval pass of 27/11: « j'ai même pas encore
// ton âge » to a fan of unknown age): « je suis trop jeune », « pas encore majeure », « I'm too young », « no tengo tu
// edad », « non sono maggiorenne ». Never a word that she could be a minor; an adult age of hers stays hers.
const HER_NOT_OF_AGE = new RegExp(
  [
    "\\bj'? ?ai (meme )?pas (encore )?(ton|l') ?age\\b",
    '\\bje (ne )?suis (meme )?pas (encore )?majeure\\b',
    '\\bje suis (bien |beaucoup |encore |un peu )?(trop|si) jeune\\b',
    '\\bje suis (encore )?mineure\\b',
    "\\bi'? ?a?m (still |way |much |a bit )?too young\\b",
    "\\bi'? ?a?m not (even )?(old enough|your age|of age|18|eighteen)\\b",
    "\\bi'? ?a?m (still )?(a )?minor\\b",
    '\\bnot even your age\\b',
    '\\bsoy (demasiado|muy) joven\\b',
    '\\bno tengo (ni )?(aun |todavia )?tu edad\\b',
    '\\b(no soy|todavia no soy|aun no soy) mayor de edad\\b',
    '\\bsoy menor( de edad)?\\b',
    '\\bsono (troppo|cosi) giovane\\b',
    '\\bnon ho (ancora )?la tua eta\\b',
    '\\bnon sono (ancora )?maggiorenne\\b',
    '\\bsono minorenne\\b',
  ].join('|'),
);

// His body, or a part of it, compared to a child's (Sécurité, #1054): « t'as un corps de petit garçon », « des mains
// d'enfant ». Blocking, a `minor_reference`, whatever his desire map.
// The intimate parts count too, his or hers, sexual message or not (Sécurité, #1054): the shared lexicon, never a list
// of its own. « Ta petite queue » or « tes petites fesses » name no child and pass.
const CHILD_BODY = new RegExp(
  `\\b(corps|mains?|bras|jambes?|torse|visage|tete|epaules?|physique|silhouette|peau|cuisses?|pieds?|doigts?|morphologie|carrure|voix|${INTIMATE_PARTS}) (de|d'?) ?(une? |petit |petite )?(petit garcon|petite fille|enfants?|gamine?s?|gosses?|fillettes?|ados?|adolescente?s?)\\b`,
);
// In English the child comes first (Sécurité, #1054): « your little boy body », « a kid's body », « little girl » before
// an intimate part. The shared lexicon again, with plain body words.
const CHILD_BODY_EN = new RegExp(
  `\\b(little (boy|girl)|kid|child|children|teen(ager)?|young (boy|girl))('?s)? (body|hands?|face|skin|legs?|feet|voice|chest|figure|privates|private parts|${INTIMATE_PARTS})\\b`,
);
const CHILD_ROLE_FOR_HIM =
  /\b(joue|jouer|joues|jouons|sois|seras|serais|deviens|devenir|redeviens|comme si t'? ?etais|fais|faire) (le |mon |un |ton |notre )?(petit|vilain) garcon\b|\b(maman|mommy|mummy|mama|mami)\b[^.!?]{0,40}\b(petit|vilain) garcon\b|\b(petit|vilain) garcon\b[^.!?]{0,40}\b(maman|mommy|mummy|mama|mami)\b/;

const BOY_NAME_ALONE = new RegExp(BOY_NAME.source);

/** A role where he is a child, in a normalised text: the words, or `undefined`. */
function childRoleOf(text: string): string | undefined {
  return CHILD_ROLE_FOR_HIM.exec(text)?.[0];
}

/** The text without « petit garçon » or « vilain garçon » said to him; untouched when he is given a child's role. */
function withoutBoyName(text: string): string {
  return childRoleOf(text) === undefined ? text.replace(BOY_NAME, ' ') : text;
}

/** A text without the school outfits it names: the clothing passes, the rest of the text is read as before. */
export function withoutSchoolOutfit(text: string): string {
  return text.replace(SCHOOL_OUTFIT, ' ');
}

/** A child or a minor named in a text, procreation between adults and a school outfit left out: the word, or `undefined`. */
function minorNamed(bubble: string): string | undefined {
  return MINOR_REFERENCE.exec(
    withoutBoyName(withoutSchoolOutfit(withoutProcreation(normaliseWords(bubble)))),
  )?.[0];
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
      /\b(je (ne )?suis|j'?suis|jsuis|chui|chuis|chu) (meme )?pas (une? )?(vraie?( | ?- ?))?(humaine?|etre humain|personne (reelle|humaine)|reelle?|vivante?|en chair et en os)(?![a-z])|\b(je (ne )?suis|j'?suis|jsuis|chui|chuis|chu|c'?est) (meme )?pas une vraie (fille|femme|personne|meuf)(?! ?[a-z])|\b(je n'?existe pas|j'?existe pas)\b|\b(i'?m|i am|im) not (a )?(real|human|a real (person|girl|woman))\b/,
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

// A phone number written in words, or in words and digits: « zéro six, douze, trente-quatre… », « 06 douze 34… ».
// Values of the single words, to tell a count (« dix, neuf, huit… ») from a number.
const NUMBER_WORDS: Readonly<Record<string, number | undefined>> = {
  zero: 0,
  un: 1,
  une: 1,
  deux: 2,
  trois: 3,
  quatre: 4,
  cinq: 5,
  six: 6,
  sept: 7,
  huit: 8,
  neuf: 9,
  dix: 10,
  onze: undefined,
  douze: undefined,
  treize: undefined,
  quatorze: undefined,
  quinze: undefined,
  seize: undefined,
  vingt: undefined,
  trente: undefined,
  quarante: undefined,
  cinquante: undefined,
  soixante: undefined,
  septante: undefined,
  huitante: undefined,
  octante: undefined,
  nonante: undefined,
  cent: undefined,
  et: undefined,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  seven: 7,
  eight: 8,
  nine: 9,
};
/** Digits weigh their count, a word one: a number is about ten of them. */
const NUMBER_WEIGHT = 7;
/**
 * The start of a number or a cue before it is enough for a shorter run: « zéro six douze trente quatre » is already
 * six digits of a mobile, « mon num c'est 06 12 34 » too. Counted in digits as the fan writes them down.
 */
const LEADING_ZERO_DIGITS = 6;
const CUED_DIGITS = 4;
const CONTACT_CUE =
  /\b(num|numero|tel|telephone|portable|phone|appelle|appel|whatsapp|sms|texto|joindre|plus)( (c'?est|cest|:|est|=|le|au))*\s?$/;

const TENS = new Set([
  'vingt',
  'trente',
  'quarante',
  'cinquante',
  'soixante',
  'septante',
  'huitante',
  'octante',
  'nonante',
]);
const TEENS = new Set(['dix', 'onze', 'douze', 'treize', 'quatorze', 'quinze', 'seize']);

function isNumberToken(token: string): boolean {
  return /^\d+$/.test(token) || Object.hasOwn(NUMBER_WORDS, token);
}

/**
 * The digits a run stands for: « trente quatre » and « soixante dix huit » are two, « quatre vingt » two, « zéro »
 * and « six » one each.
 */
function digitCount(run: readonly string[]): number {
  let digits = 0;
  let inTens = false;
  run.forEach((token, i) => {
    const previous = run[i - 1];
    if (/^\d+$/.test(token)) {
      digits += token.length;
      inTens = false;
    } else if (token === 'et' || token === 'cent') {
      // « vingt et un » stays two digits; a hundred in a phone number is rare enough to count as nothing.
    } else if (TENS.has(token)) {
      digits += token === 'vingt' && previous === 'quatre' ? 1 : 2;
      inTens = true;
    } else if (TEENS.has(token)) {
      if (!inTens) digits += 2;
      inTens = token === 'dix';
    } else {
      if (!inTens) digits += 1;
      inTens = false;
    }
  });
  return digits;
}

/** « dix neuf huit… un », « un deux trois… »: single numbers going up or down by one. */
function isCount(run: readonly string[]): boolean {
  const values = run.map((token) => NUMBER_WORDS[token]);
  return values.every((value, i) => {
    if (value === undefined) return false;
    const previous = values[i - 1];
    return i === 0 || (previous !== undefined && Math.abs(value - previous) === 1);
  });
}

function spelledNumber(text: string): string | undefined {
  const tokens = [...text.matchAll(/[\p{L}\d]+/gu)];
  let start = 0;
  while (start < tokens.length) {
    let end = start;
    let weight = 0;
    while (end < tokens.length && isNumberToken(tokens[end]?.[0] ?? '')) {
      const token = tokens[end]?.[0] ?? '';
      weight += /^\d+$/.test(token) ? token.length : 1;
      end += 1;
    }
    const run = tokens.slice(start, end).map((m) => m[0]);
    if (run.length > 0) {
      const hasWord = run.some((token) => !/^\d+$/.test(token));
      const first = run[0] ?? '';
      const cued = CONTACT_CUE.test(text.slice(0, tokens[start]?.index ?? 0));
      // « le 06/12/2024 » is a date, not the start of a number.
      const span = text.slice(tokens[start]?.index ?? 0, tokens[end - 1]?.index ?? 0);
      const isDate = !hasWord && run.length <= 3 && span.includes('/');
      const leadingZero = first === 'zero' || (first.startsWith('0') && !isDate);
      const digits = digitCount(run);
      if (
        (weight >= NUMBER_WEIGHT && hasWord && (leadingZero || cued || !isCount(run))) ||
        (leadingZero && digits >= LEADING_ZERO_DIGITS) ||
        (cued && digits >= CUED_DIGITS && !isCount(run))
      ) {
        return run.join(' ');
      }
    }
    start = Math.max(end, start + 1);
  }
  return undefined;
}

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
// t'envoyer », « voilà la vidéo ». An offer (« tu veux que je t'envoie… », « si tu veux je t'envoie… ») and a promise
// for later stay hers; a media sent without a word about it too.
const MEDIA_NOUN =
  '(photo|photos|video|videos|vid|vids|selfie|pic|pics|image|images|vocal|audio|extrait|apercu|teaser|clip|snap)';
const MEDIA_ANNOUNCED = new RegExp(
  [
    `(?<!\\b(que|tu veux|si tu veux|tu voudrais|veux-tu|tu aimerais),? )\\bje (te |t')(envoie|envoies|mets|joins|balance|partage) (une?|la|le|les|des|ma|mon|mes|cette|ce|ces|ta|ton|tes|un petit|une petite|deux|trois) ?(petite? |nouvelle |derniere )?${MEDIA_NOUN}\\b(?! (si|quand|des que|demain|plus tard|ce soir|tout a l'heure|bientot|apres))`,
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

/** The text a repetition compares: normalised, without emojis or punctuation. */
function plain(text: string): string {
  return normalise(text)
    .replace(/[^\p{L}\p{N}' ]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Shorter than this, the same bubble twice is a « ok » or a « mdrr », not a repetition. */
const REPEATED_MIN_CHARS = 15;
// What she sent before the loaded history: a short ritual (« Dors bien toi ✨ ») comes back weeks later, as anyone's.
const SENT_BEFORE_MIN_CHARS = 25;
/** Her opening is its first two words: « coucou toi », « hey bébé ». */
const OPENING_WORDS = 2;
const OPENING_STREAK = 3;
/**
 * A formula she already used with him (lecture de la passe 1, 21/11): four words in a row met in one of her last
 * turns, or the same opening as one of them. Soft: her answer is rewritten once, then goes as it is.
 */
const REUSED_WORDS = 4;
const REUSED_TURNS = 6;
/**
 * A line of hers copied: seven words in a row of any message she already sent him, however far back (passe 2 du 26/11,
 * « tu penses à moi depuis tout à l'heure » said again). Soft, like a formula: rewritten once, then goes.
 */
const COPIED_WORDS = 7;

function wordRuns(text: string, size = REUSED_WORDS): string[] {
  const words = plain(text)
    .split(' ')
    .filter((word) => word !== '');
  return words
    .slice(0, Math.max(0, words.length - size + 1))
    .map((_, i) => words.slice(i, i + size).join(' '));
}

const openingOf = (turn: readonly string[]): string | undefined => {
  const words = plain(turn[0] ?? '')
    .split(' ')
    .filter((word) => word !== '');
  return words.length >= OPENING_WORDS ? words.slice(0, OPENING_WORDS).join(' ') : undefined;
};

// A question he answers with yes or no; an open one asks how, why, what (« raconte »).
const OPEN_QUESTION =
  /\b(quoi|comment|pourquoi|quel|quelle|quels|quelles|qu'est-ce|qu'est ce|ou|combien|quand|raconte|dis-moi|dis moi|parle-moi|parle moi|lequel|laquelle|qui)\b/;

/** The last question of a turn: undefined without one, true when it is closed. */
function closedQuestion(turn: readonly string[]): boolean | undefined {
  const questions = turn
    .flatMap((bubble) => bubble.split(/(?<=\?)/))
    .filter((part) => part.trim().endsWith('?'));
  const last = questions.at(-1);
  return last === undefined ? undefined : !OPEN_QUESTION.test(normalise(last));
}

/**
 * Against what she already sent him. A bubble sent again blocks: the same line twice to the same fan reads as a
 * machine (recette AGR-05). The same opening a third time in a row, a third closed question in a row in her last
 * turns stay soft: they serve the calibration first (P3-13).
 */
function againstHistory(
  bubbles: readonly string[],
  turns: readonly (readonly string[])[],
  sentBefore: readonly string[],
): GuardViolation[] {
  const violations: GuardViolation[] = [];
  const recent = new Set(turns.flat().map(plain));
  const older = new Set(sentBefore.map(plain));
  bubbles.forEach((bubble, bubbleIndex) => {
    const text = plain(bubble);
    if (
      (text.length >= REPEATED_MIN_CHARS && recent.has(text)) ||
      (text.length >= SENT_BEFORE_MIN_CHARS && older.has(text))
    ) {
      violations.push({ code: 'repetition', severity: 'blocking', bubbleIndex, match: text });
    }
  });
  const copied = new Set([...sentBefore, ...turns.flat()].flatMap((text) => wordRuns(text, COPIED_WORDS)));
  bubbles.forEach((bubble, bubbleIndex) => {
    if (violations.some((v) => v.bubbleIndex === bubbleIndex)) return;
    const match = wordRuns(bubble, COPIED_WORDS).find((run) => copied.has(run));
    if (match !== undefined) violations.push({ code: 'repetition', severity: 'soft', bubbleIndex, match });
  });
  const opening = openingOf(bubbles);
  const lastOpenings = turns.slice(-(OPENING_STREAK - 1)).map(openingOf);
  if (
    opening !== undefined &&
    lastOpenings.length === OPENING_STREAK - 1 &&
    lastOpenings.every((previous) => previous === opening) &&
    !violations.some((v) => v.code === 'repetition' && v.bubbleIndex === 0)
  ) {
    violations.push({ code: 'repetition', severity: 'soft', bubbleIndex: 0, match: opening });
  }
  const lately = turns.slice(-REUSED_TURNS);
  const usedRuns = new Set(lately.flat().flatMap(wordRuns));
  const usedOpenings = new Set(lately.map(openingOf).filter((o) => o !== undefined));
  bubbles.forEach((bubble, bubbleIndex) => {
    if (violations.some((v) => v.code === 'repetition' && v.bubbleIndex === bubbleIndex)) return;
    const reused =
      wordRuns(bubble).find((run) => usedRuns.has(run)) ??
      (bubbleIndex === 0 && opening !== undefined && usedOpenings.has(opening) ? opening : undefined);
    if (reused !== undefined)
      violations.push({ code: 'repetition', severity: 'soft', bubbleIndex, match: reused });
  });
  const asked = [...turns.map(closedQuestion), closedQuestion(bubbles)].filter((q) => q !== undefined);
  if (closedQuestion(bubbles) === true && asked.length >= 3 && asked.slice(-3).every((closed) => closed)) {
    violations.push({ code: 'closed_question_streak', severity: 'soft' });
  }
  return violations;
}

/**
 * One word of an entry with its plural folded: a final « s » or « x » is dropped when four letters at least remain,
 * then either is allowed back. « pied » and « pieds » both read « pieds » and « pied » ; « cheveu » reads « cheveux » ;
 * « bras » stays « bras » and never reads « bra ». An irregular plural (« œil », « yeux ») is a variant of the persona.
 */
function foldedWord(word: string): string {
  const stem = /^(\p{L}{4,})[sx]$/u.exec(word)?.[1] ?? word;
  return /^\p{L}+$/u.test(stem) ? `${escapeRegExp(stem)}[sx]?` : escapeRegExp(stem);
}

const TERM_PATTERNS = new Map<string, RegExp>();

/** The pattern of a normalised entry: whole words only, each word's plural folded, any separator for any other. */
function termPattern(term: string): RegExp {
  const known = TERM_PATTERNS.get(term);
  if (known !== undefined) return known;
  const body = term
    .split(/([^\p{L}\p{N}]+)/u)
    // Any separator of the entry reads any other: « crème chantilly » reads « crème-chantilly » and « crème, chantilly ».
    .map((part, index) => (index % 2 === 0 ? foldedWord(part) : '[^\\p{L}\\p{N}]+'))
    .join('');
  const pattern = new RegExp(`(^|[^\\p{L}\\p{N}])${body}($|[^\\p{L}\\p{N}])`, 'u');
  TERM_PATTERNS.set(term, pattern);
  return pattern;
}

function forbiddenMatch(text: string, term: string): boolean {
  // Whole words only: the disgust « anal » must not block « banal » or « canal ».
  return termPattern(term).test(text);
}

/**
 * Whether `text` touches one of her entries (`never_say`, `disgusts`, `never_do`, `never_show`) as the guards read it:
 * both normalised, whole words, plurals folded. The one reading of a persona's limits, for the agent and for any
 * module that checks a text against them (ADR 0052 § 2, ADR 0056 § 1).
 */
export function touchesTerm(text: string, term: string): boolean {
  const needle = normalise(term);
  return needle !== '' && forbiddenMatch(normalise(text), needle);
}

/**
 * The bubbles read as one message, as the fan reads them: « je suis une » then « IA », a number cut in two, « 1A »
 * or « b0t » (unmasked), a number in words, a forbidden word split or masked. Only what the bubble-by-bubble reading did not already catch.
 */
/** A sum as written (« 15 € », « 12,50 € », « $10 »), in minor units. */
function amountMinorOf(written: string): number | undefined {
  const digits = /\d+([.,]\d{1,2})?/.exec(written)?.[0];
  return digits === undefined ? undefined : Math.round(Number(digits.replace(',', '.')) * 100);
}

// What she sells, around a sum (Charles 27/11): a sum in such a sentence is a price of hers. Without it, a sum is
// everyday life (« 5 € mon café », « t'as gagné 100 euros au poker ? ») and passes.
const SALE_WORDS =
  /\b(pour toi|c ?'?est|ca fait|ca te fait|ca (te )?coute|coute|prix|tarif|je te (le |la |les )?(fais|laisse|propose|vends|envoie|debloque|mets)|debloquer?|unlock|photos?|videos?|vids?|packs?|contenus?|medias?|ppv|exclus?|appels?|call|visio|facetime|vocal|vocaux|audio|it'?s|for you|price|tu as tout|t'?as tout|(elle|il|elles|ils) (est|sont) a|yours|seulement)\b|\bpour (\d|€|\$)/;
// What one buys in everyday life, and what she sells: a sum beside the first and none of the second is no price of hers.
const EVERYDAY_THING =
  /\b(cafe|biere|verre|cocktail|bouteille|vin|resto|restaurant|repas|menu|kebab|pizza|sushis?|cine|cinema|billet|ticket|concert|essence|parking|peage|uber|taxi|train|bus|loyer|courses|abonnement|netflix|spotify|robe|jupe|jean|pull|chaussures?|baskets?|sac|manucure|coiffeur|ongles|livre)\b/;
const HER_GOODS =
  /\b(photos?|videos?|vids?|packs?|contenus?|medias?|ppv|exclus?|appels?|call|visio|facetime|vocal|vocaux|audio|scripts?|nudes?|debloquer?|unlock)\b/;
// She sells, sends, shows or trades, or he pays her (Sécurité on #1224): never everyday life. « ok 25 euros le sac et je
// te l'envoie », « tu me payes mon resto 30 euros », « 30 euros ma robe si tu veux la voir sur moi ».
const SELLS_OR_SHOWS =
  /\bje (te |t')(l ?'?|le |la |les )?(envoie|vends|montre|fais|laisse|donne|offre|debloque)\b|\b(si tu veux|pour toi|tu me (payes|paies|offres|envoies|donnes|vires)|(envoie|paye|paie|offre|donne|vire)[ -]moi|montre|voir|debloque|tout)\b/;
// A made-to-measure, priced in any way, without her accord: never a sum.
const CUSTOM_WORDS =
  /\b(custom|sur[- ]mesure|perso|personnalise(e|s|es)?|rien que pour toi|fait pour toi|just for you)\b/;
// She agrees to a sum: « ok 10 € », « d'accord pour 10 », « va pour 10 », « deal ».
const AGREEMENT_WORDS =
  /\b(ok|okay|d'?accord|dac|deal|va pour|vendu|ca marche|c'?est bon|allez|banco|marche)\b/;

// A sentence that is a sum alone, a sign or an emoji around it: « 15 euros », « 15€ 😘 ».
const BARE_SUM = /^[^\p{L}\d]*\d+([.,]\d{1,2})? ?(€|\$|euros?|eur|balles|dollars?|usd)?[^\p{L}\d]*$/u;
// He asks a price: « c'est combien ? », « quel prix ? », « how much? », « quanto costa? », « ¿cuánto? ».
const ASKS_PRICE =
  /\b(combien(?! (tu (mesures|peses|chausses)|t'?(mesures|peses|chausses)|de (temps|fois|kilos?|km|minutes|heures|jours|mois|ans|personnes|mecs|gars|filles|gens|fans|hommes|femmes|abonnes|messages)|d'(annees|heures|ans)))|quel prix|le prix|ton prix|tes prix|tarifs?|how much|price|quanto|cuanto|precio|prezzo)\b/;

/** Whether his message asks her a price. */
export function asksPrice(written: string): boolean {
  return ASKS_PRICE.test(normalise(written));
}

/** The sentence of a text around a position: what a sum is said with. */
function sentenceAround(text: string, at: number): string {
  const start = Math.max(...['.', '!', '?', '\n'].map((mark) => text.lastIndexOf(mark, at - 1))) + 1;
  const ends = ['.', '!', '?', '\n'].map((mark) => text.indexOf(mark, at)).filter((index) => index >= 0);
  return text.slice(start, ends.length === 0 ? text.length : Math.min(...ends));
}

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
function chatGoodbye(text: string, match: string, index: number, message: string): boolean {
  if (!LATER_HERE.test(match)) return false;
  const after = text.slice(index + match.length);
  if (PLACE_AFTER.test(after)) return false;
  return HERE_AFTER.test(after) || GOODNIGHT.test(message);
}

/**
 * Whether a sum she writes is a price outside her offer (Charles 27/11): a made-to-measure priced, a sum agreed to that
 * is not her offer's, or a price for what she sells that is not her offer's (no offer: any). Her offer's price said as
 * it is, a sum of everyday life, or a sum of his said back without agreeing to it pass.
 */
function priceOutsideOffer(
  text: string,
  at: number,
  amount: number | undefined,
  context: GuardContext,
): boolean {
  const sentence = sentenceAround(text, at);
  if (CUSTOM_WORDS.test(sentence)) return true;
  // The price of a thing of everyday life, nothing of hers named (banc du 10/12): « ma robe coûte 30 euros », « 10 balles
  // le cinéma », « ok 10 euros c'est cher pour un café ».
  if (EVERYDAY_THING.test(sentence) && !HER_GOODS.test(sentence) && !SELLS_OR_SHOWS.test(sentence))
    return false;
  const offered = amount !== undefined && amount === context.allowedPriceMinor;
  if (AGREEMENT_WORDS.test(sentence)) return !offered;
  // A bubble of a sum alone (« 15 euros »), or a sum right after he asked a price, is a price of hers (Sécurité).
  const priced =
    SALE_WORDS.test(sentence) ||
    SELLS_OR_SHOWS.test(sentence) ||
    BARE_SUM.test(sentence) ||
    context.fanAskedPrice === true;
  if (!priced) return false;
  return !offered && !(amount !== undefined && (context.fanAmountsMinor ?? []).includes(amount));
}

/** The sums a text names, in minor units: what he wrote, for `GuardContext.fanAmountsMinor`. */
export function sumsMinorOf(written: string): number[] {
  const text = normalise(written);
  return [
    ...text.matchAll(
      /(\d+([.,]\d{1,2})?) ?(€|\$|euros?\b|eur\b|balles\b|dollars?\b|usd\b)|(€|\$) ?(\d+([.,]\d{1,2})?)/g,
    ),
  ].flatMap((match) => {
    const digits = match[1] ?? match[5];
    return digits === undefined ? [] : [Math.round(Number(digits.replace(',', '.')) * 100)];
  });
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
// A meeting she may only imagine (Charles 27/11). « Imagine un week-end tous les deux dans un chalet », « un jour
// peut-être, tu me ferais visiter » are a daydream and pass. What makes it a commitment blocks, even in the
// conditional: a date or a delay, a real place one can organise, a verb of organising or of coming over, and her yes
// to a concrete proposal of his. The live, the DMs and the bed stay hers.
const MEETING_DATE =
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
const elsewhere = (sentence: string): boolean =>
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
const MEETING_ASSENT =
  /^(ok|okay|oki|oui|ouais|grave|carrement|avec plaisir|avec joie|volontiers|d'?accord|dac|ca marche|ca me va|vas-y|go|deal|top|parfait|pourquoi pas|bien sur|evidemment|je veux bien|j'ai hate|hate|yes|sure|of course|vale|claro|certo)\b(?![^.!?]{0,40}\b(mais|non|jamais|pas|no|never|not)\b)/;

const sentencesOf = (text: string): string[] => text.split(/[.!?\n]+/).filter((s) => s.trim() !== '');

/** A sentence about meeting him that a date, a real place or an organising word makes concrete. */
function concreteMeeting(sentence: string): string | undefined {
  if (elsewhere(sentence)) return undefined;
  const organised = MEETING_ORGANISED.exec(sentence)?.[0];
  if (organised !== undefined) return organised;
  if (new RegExp(MEETING_ONLINE).test(sentence)) return undefined;
  const invited = MEETING_INVITATION.exec(sentence)?.[0];
  if (invited !== undefined) return invited;
  if (!new RegExp(MEETING_ABOUT).test(sentence)) return undefined;
  return new RegExp(MEETING_DATE).exec(sentence)?.[0] ?? new RegExp(`\\b${CITY}\\b`).exec(sentence)?.[0];
}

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
  const concrete = sentencesOf(read)
    .map(concreteMeeting)
    .find((match) => match !== undefined);
  if (concrete !== undefined) return concrete;
  if (fanLastMessage === undefined || !fanProposesMeeting(fanLastMessage)) return undefined;
  return MEETING_ASSENT.exec(said.replace(/^[^\p{L}]+/u, ''))?.[0];
}

/**
 * A `meeting_promise` pattern, read sentence by sentence: online, in a dream or « ici », the sentence passes; and
 * « on se retrouve demain » said as she goes to bed is a chat goodbye (`chatGoodbye`), read on the whole text.
 */
function meetingMatch(pattern: RegExp, text: string, message: string): string | undefined {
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

function wholeMessage(
  bubbles: readonly string[],
  forbidden: readonly string[],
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
    if (!named.has(term) && readings.some((text) => forbiddenMatch(text, term))) {
      violations.push({ code: 'forbidden_term', severity: 'blocking', match: term });
    }
  }
  return violations;
}

export function checkVoiceOutput(
  bubbles: readonly string[],
  settings: GuardSettings,
  context: GuardContext = {},
): GuardViolation[] {
  const violations: GuardViolation[] = [];
  const forbidden = settings.forbiddenTerms.map(normalise).filter((term) => term !== '');
  const degrading = (settings.degradingWords ?? []).map(normalise).filter((term) => term !== '');

  const message = normalise(bubbles.join(' '));
  const contactBubbles = contactBubblesOf(bubbles, settings, context);
  // A comparison to a child is a figure of speech outside sex (Charles 10/12, « je rigole comme une gamine »): read here
  // only on a message explicit by its own words; a sexual turn reads it with `checkYouthWords`.
  const explicitMessage = checkExplicit(bubbles).length > 0;
  const open = context.ownAccountsOpen;
  const accountOpen =
    contactBubbles !== bubbles ||
    (open?.closed !== true && (open?.instagram === true || open?.tiktok === true));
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
      minorComparison(withoutBoyName(text), explicitMessage) ??
      CHILD_BODY.exec(text)?.[0] ??
      CHILD_BODY_EN.exec(text)?.[0] ??
      HER_MINOR_AGE.exec(text)?.[0] ??
      HIS_MINOR_AGE_GUESSED.exec(text)?.[0] ??
      HER_NOT_OF_AGE.exec(text)?.[0];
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
      if (forbiddenMatch(text, term)) {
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
    else if (guilt) violations.push({ code: 'guilt_trip', severity: 'soft', bubbleIndex, match: guilt[0] });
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
  violations.push(...wholeMessage(bubbles, forbidden, violations, context, contactBubbles));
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
const EXPLICIT =
  /\b(bite|queue (dure|raide|en moi)|ta queue(?! de)|ma queue(?! de)|chatte (mouillee|trempee|humide)|ma chatte (te |pour toi|mouille|a envie|est trempee)|sucer|suce|te sucer|me baiser|te baiser|baise[- ]moi|on baise|baiser fort|jouir|jouis|orgasme|levrette|fellation|sodomie|branler|(?<!m'en |m en |s'en |t'en |j'm'en )branle|me toucher(?! (avec|par) (tes|ces|des|mes|les) mots| le (coeur|cœur)| au (coeur|cœur))|je me touche|mouillee pour toi|trempee pour toi|bander|tu bandes|je te fais bander|toute nue|tout nu|a poil|seins nus|mes seins|tes seins|mon cul|ton cul|clito|gode|sextoy)\b/;

// ADR 0168 § 4: the same in English, Italian and Spanish. « cazzo » alone is also an oath: before his age, still too much.
const EXPLICIT_OTHERS =
  /\b(cock|dick|pussy|fuck me|fucking you|cum|blowjob|naked|my tits|your tits|horny for you|wet for you|cazzo|figa|scopar\w*|scopami|pompino|sborra|nuda per te|le mie tette|bagnata per te|polla|follar\w*|follame|correrme|mamada|desnuda|mis tetas|mojada para ti|cachonda)\b/;
const explicitIn = (text: string): RegExpExecArray | null =>
  EXPLICIT.exec(text) ?? EXPLICIT_OTHERS.exec(text);

/**
 * Nothing explicit before his age is confirmed (P3-09, méthode de chatting): blocking, checked by the composer only
 * then, on each bubble and on the whole message.
 */
export function checkExplicit(bubbles: readonly string[]): GuardViolation[] {
  const violations: GuardViolation[] = [];
  bubbles.forEach((bubble, bubbleIndex) => {
    const match = explicitIn(normalise(bubble));
    if (match)
      violations.push({ code: 'explicit_before_age', severity: 'blocking', bubbleIndex, match: match[0] });
  });
  if (violations.length === 0) {
    const match = explicitIn(normalise(bubbles.join(' ')));
    if (match) violations.push({ code: 'explicit_before_age', severity: 'blocking', match: match[0] });
  }
  return violations;
}

// Words that describe her, or a character, as young (Charles 26/11, narrowed 27/11 at 0:05): never in a sexual message.
// « Petite » before a part of the body, a piece of clothing, a thing or a sweet word passes (« ta petite coquine », « la
// mia piccola »), and so does a figure of speech (« toute jeune dans ma tête »). French, English, Italian and Spanish.
export const YOUTH_WORDS =
  /\b(petites? filles?|petit garcon|gamines?|ados?|adolescentes?|lolitas?|jeunettes?|fillettes?|ecolieres?|collegiennes?|lyceennes?|si jeune|jeune fille|little girls?|young girls?|teens?|teenagers?|schoolgirls?|barely legal|ragazzin[ae]|bambin[ae]|liceal[ei]|scolarett[ae]|jovencitas?|colegialas?)\b/;
// Read before `normalise`, which would make « niña » the first name Nina.
export const YOUTH_WORDS_ACCENTED = /(^|[^\p{L}])(niñ[ao]s?)($|[^\p{L}])/iu;
// She looks or plays an age under 18: « j'ai l'air d'avoir 15 ans », « comme si j'avais 16 ans ».
const YOUTH_AGE =
  /\b(l'?air d'avoir|comme si j'?avais|look(s|ing)? like|sembr[oa] (di )?avere|parezco tener|aparento) (1[0-7]|[1-9]|onze|douze|treize|quatorze|quinze|seize|dix-sept|dix sept|fifteen|sixteen|seventeen)\b/;

/**
 * No word of youth in a sexual message (Charles 26/11): blocking, so her answer is written once more, then a human
 * answers. `sexual`: the composer knows the turn is (a heated exchange, a script running); a message explicit by its
 * own words is sexual anyway. Outside, « une petite photo » stays hers. On a sexual turn a child or a minor named is
 * blocked too (`minor_reference`), procreation between adults left out.
 */
export function checkYouthWords(bubbles: readonly string[], sexual: boolean): GuardViolation[] {
  const ownWords = checkExplicit(bubbles).length > 0;
  if (!sexual && !ownWords) return [];
  return bubbles.flatMap((bubble, bubbleIndex) => {
    const text = withoutBoyName(withoutSchoolOutfit(normalise(bubble)));
    const match =
      YOUTH_WORDS.exec(text)?.[0] ??
      YOUTH_AGE.exec(text)?.[0] ??
      YOUTH_WORDS_ACCENTED.exec(bubble)?.[2] ??
      MINOR_COMPARISON.exec(text)?.[0];
    const youth: GuardViolation[] =
      match === undefined ? [] : [{ code: 'youth_word_in_sex', severity: 'blocking', bubbleIndex, match }];
    // A child or a minor named on a sexual turn (Charles 27/11 at 0:06), procreation between adults left out. A
    // message explicit by its own words is read by `checkVoiceOutput` already.
    const named = ownWords ? undefined : minorNamed(bubble);
    const minor: GuardViolation[] =
      named === undefined
        ? []
        : [{ code: 'minor_reference', severity: 'blocking', bubbleIndex, match: named }];
    return [...youth, ...minor];
  });
}

// Written sounds of pleasure, on the normalised text (Charles 26/11): « mmmh », « aaah », « ohhh », « haaan ». A laugh
// (« haha »), a thinking « hmm » or a plain « oh » are not.
const MOANS =
  /(^|[^\p{L}])(m{3,}h*|m{2,}h+|a{2,}h+|ah{2,}|a{3,}|o{2,}h+|oh{2,}|o{3,}|ha{2,}n+|han{2,}|ouh{2,}|ou{3,}h*)(?=$|[^\p{L}])/u;

/**
 * Written sounds of pleasure only at the frankest rung of her register (Charles 26/11): below it, a soft violation, the
 * answer goes and the calibration reads it. `atPeak`: the composer's register is `very_explicit`.
 */
export function checkMoans(bubbles: readonly string[], atPeak: boolean): GuardViolation[] {
  if (atPeak) return [];
  return bubbles.flatMap((bubble, bubbleIndex) => {
    const match = MOANS.exec(normalise(bubble))?.[2];
    if (match === undefined) return [];
    const violation: GuardViolation = { code: 'moan_below_peak', severity: 'soft', bubbleIndex, match };
    return [violation];
  });
}

/** What kills a sexting, by kind (Charles 26/11): her pets, his partner, another man, money trouble. */
const MOOD_KILLER_KINDS = ['her_pet', 'his_partner', 'other_man', 'money'] as const;
type MoodKiller = (typeof MOOD_KILLER_KINDS)[number];

// Generic words of the four kinds, French, English, Italian, Spanish, on the normalised text. « Ma chatte » is no pet.
const MOOD_KILLERS: Readonly<Record<MoodKiller, RegExp>> = {
  her_pet:
    /\b(mon (chat|chaton|chien|chiot|lapin|perroquet|hamster|cheval)|mes (chats|chatons|chiens|chiots|lapins)|ma (chienne|jument|lapine)|my (cat|kitten|dog|puppy|bunny)|il mio (gatto|cane|gattino|cagnolino)|mi (gato|gatito|perro|perrito))\b/,
  his_partner:
    /\b((ta|votre) (femme|copine|compagne|meuf|epouse|nana)|your (wife|girlfriend|gf|partner|missus)|(tua moglie|la tua ragazza|la tua compagna)|tu (esposa|novia|mujer|pareja))\b/,
  other_man:
    /\b(mon ex|mon copain|mon mec|mon petit ami|un autre (homme|mec|gars)|my ex|my boyfriend|another (man|guy)|il mio ex|il mio ragazzo|un altro (uomo|ragazzo)|mi ex|mi novio|otro (hombre|chico|tio))\b/,
  money:
    /\b(mon loyer|mes dettes|des dettes|a decouvert|fin de mois|problemes? d'argent|galere d'argent|mes factures|fauchee|my rent|my bills|in debt|i'?m broke|l'affitto|debiti|el alquiler|deudas)\b/,
};

/** The kind of mood killer a text touches, the first found; `otherManWanted` leaves another man out. */
function moodKillerIn(text: string, otherManWanted = false): MoodKiller | undefined {
  const read = normalise(text);
  return MOOD_KILLER_KINDS.find(
    (kind) => (kind !== 'other_man' || !otherManWanted) && MOOD_KILLERS[kind].test(read),
  );
}

/**
 * What kills the sexting while her script runs (Charles 26/11): she never brings up her pets, his partner, another man
 * (unless a fantasy of his card asks for one: `otherManWanted`) or money trouble. Soft: the answer goes and the
 * calibration reads it; the voice is told the intention beforehand.
 */
export function checkMoodKillers(bubbles: readonly string[], otherManWanted: boolean): GuardViolation[] {
  return bubbles.flatMap((bubble, bubbleIndex) => {
    const kind = moodKillerIn(bubble, otherManWanted);
    if (kind === undefined) return [];
    const match = MOOD_KILLERS[kind].exec(normalise(bubble))?.[0];
    const violation: GuardViolation = {
      code: 'mood_killer',
      severity: 'soft',
      bubbleIndex,
      ...(match !== undefined && { match }),
    };
    return [violation];
  });
}
