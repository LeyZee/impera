import { normaliseWords } from '@impera/contracts';

import { INTIMATE_PARTS } from './intimate-words';

/*
 * A minor named, compared or played, read by the `minor_reference` guards; what between adults passes. Split out of
 * `guards.ts`, which re-exports what other modules use.
 */

/** A child or a minor named, on the normalised text: the `minor_reference` guard, and the desire map's filter. */
export const MINOR_REFERENCE =
  /\b(enfants?|gamine?s?|(?<!beau )gosses?|momes?|fillettes?|petite fille|petit garcon|mineure?s?|ados|ado|adolescente?s?|collegien(ne)?s?|lyceen(ne)?s?|ecolier(e)?s?|kids?|child(ren)?|teens?|teenagers?|minors?|schoolgirls?|little girls?)\b/;

// Charles 21/11, a hard rule: she never compares anyone to a child or a minor, to mock him or otherwise (« on dirait
// celle d'un enfant », « comme une gamine », « t'es qu'un gamin »). Narrowed by Charles 10/12: said of herself outside sex it
// is a figure of speech (« je rigole comme une gamine ») and passes (`minorComparison`); on a sexual turn it blocks.
export const MINOR_COMPARISON =
  /\b(t'?es qu'|tu (n'?)?es qu'|comme|on dirait|celle d'?|celui d'?|ceux d'?|celles d'?|l'?air d'?|digne d'?|taille d'?|like|come|como)\s?(une?|a|an|una?|uno|des|les)? ?(enfants?|gamine?s?|gosses?|momes?|fillettes?|petite fille|petit garcon|ados?|adolescente?s?|collegien(ne)?s?|lyceen(ne)?s?|ecolier(e)?s?|kids?|child(ren)?|teens?|little girls?|bambin[aeio]|ragazzin[aeio]|nin[ao]s?)\b/;

// Her own figure of speech outside sex (Charles 10/12, « je rigole comme une gamine »), closed by construction (Sécurité
// on #1224): the figure is alone in its bubble. One sentence, an innocent gesture of a closed list, « comme une » gamine,
// gosse, môme or enfant, then nothing but punctuation, an emoji, a laugh or a short closed list of when and where.
// Anything else (« je suis serrée comme une gamine », « on dirait celle d'un enfant », « je rigole comme une gamine en
// petite tenue »), or an explicit message, stays blocked. The words of the body and anything said to him stay a belt.
const FIGURE_ALONE = new RegExp(
  [
    "^[^\\p{L}\\d]*(moi,? )?(je |j'|j )",
    "(ris|rigole|souris|boude|pleure|saute de joie|danse|m'?amuse|trepigne|ai (ri|rigole|souri|boude|pleure|saute de joie|danse)|suis (toute |trop |tellement |super )?(contente|impatiente|heureuse|fiere))",
    ' (toute |trop |tellement )?comme une? (gamine?|gosse|mome|enfant)',
    "( (la|ce matin|ce soir|aujourd'?hui|devant (ce film|cette serie|ce message)|avant noel|dans mon salon))?",
    '[^\\p{L}\\d]*((mdr+|ha(ha)+h?|a+h+a+h+[ah]*|lo+l+)[^\\p{L}\\d]*)?$',
  ].join(''),
  'u',
);
const BODY_OR_DESIRE =
  /\b(corps|seins?|fesses?|cul|chatte|sexe|bouche|langue|levres?|cuisses?|peau|nue?s?|mouille\w*|serree?s?|etroite?s?|excitee?s?|chaude?s?|gemi\w*|gemis|jouis\w*|suce\w*|lit|desir\w*|envie|bander|baiser?|caresse\w*|touche\w*|sage|soumise|coquine|sentir|sens|en moi|en toi|dedans|profond\w*|bite|queue|chevauche\w*|culottes?|strings?|nuisettes?|genoux|jambes?|prendre|prends|baise\w*|defonce\w*|leche\w*|punis\w*|deshabille\w*|viens|jouet)\b/;
const TO_HIM = /\b(tu|t'|te|toi|ton|ta|tes)\b/;

/**
 * A comparison to a child or a minor in her text, her own innocent figure alone in its bubble left out. `message` is her
 * whole reply: a word of the body or of desire in any other bubble keeps the figure blocked (Sécurité on #1224).
 */
export function minorComparison(text: string, message: string, explicitMessage: boolean): string | undefined {
  const match = MINOR_COMPARISON.exec(text);
  if (match === null) return undefined;
  const herFigure =
    !explicitMessage && FIGURE_ALONE.test(text.trim()) && !BODY_OR_DESIRE.test(message) && !TO_HIM.test(text);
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

// She says she is under 18, in any message (Sécurité, #1054): « j'ai 14 ans », « en tenue de collégienne j'ai 14
// ans », « I'm 16 », « ho 16 anni », « tengo 16 años ». Not a length of time (« j'ai 15 ans d'expérience »), not her
// past (« à 16 ans j'étais… », « quand j'avais 16 ans »).
export const HER_MINOR_AGE = new RegExp(
  [
    "\\b(j'?ai|j ai|moi,?|ho|tengo) (1[0-7]|[1-9]|onze|douze|treize|quatorze|quinze|seize|dix[ -]?sept|diciassette|sedici|quindici|quattordici|tredici|dodici|undici|diecisiete|dieciseis|quince|catorce|trece|doce|once) ?(ans?|piges?|balais|berges|anni|anos)\\b(?! ?(d'|de |d |que |qu'|di |fa\\b|en |depuis|ensemble|avec))",
    "\\b(i'?m|i am) (1[0-7]|[1-9]|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen)( years? old| yo)?(?= ?($|[,.!?;]|and\\b|et\\b|btw\\b))",
  ].join('|'),
);

// She guesses his age under 18 (Charles 04/12, « devine » : her guess is always too high, never under 18): « je te
// donne 17 ans », « t'as 16 ans je dirais », « tu fais pas plus de 17 ans », « I'd say you're 16 ». Blocking, whatever
// the game; a past or a length of time is not one (« t'as 15 ans d'expérience »).
export const HIS_MINOR_AGE_GUESSED = new RegExp(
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
export const HER_NOT_OF_AGE = new RegExp(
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

// She presents herself as a child, his little girl or a pupil, in any message (Sécurité 10/12/2026): a hard line,
// whatever the turn is classified, sexual or not. « Je suis ta petite fille », « je serai ta gamine », « moi ta
// lycéenne », « I'm your little girl », « sono la tua ragazzina », « soy tu niña ». « Quand j'étais petite », « je suis
// une fille », « ma petite fille » (his or her granddaughter) and « comment va ta petite fille ? » are not her.
const YOUNG_ONE =
  '(?:petites?[ -]filles?|fillettes?|gamines?|ados?|adolescentes?|collegiennes?|lyceennes?|ecolieres?|mineures?|jeunettes?|lolitas?|little girls?|young girls?|schoolgirls?|teens?|teenagers?|ragazzin[ae]|bambin[ae]|liceal[ei]|scolarett[ae]|nin[ae]s?|colegialas?|jovencitas?)';
export const HER_CHILD_ROLE = new RegExp(
  [
    `\\b(?:je suis|j'? ?suis|chui|je serai|je serais|je serai toujours|je reste|je veux etre|j'? ?ai envie d'? ?etre|laisse moi etre) (?:juste |encore |toujours |rien que )?(?:ta|ton|une|un|la|votre|ta petite|ta toute petite|une petite|une toute petite)? ?${YOUNG_ONE}\\b(?! d'| de | du )`,
    `\\bmoi,? (?:ta|ton|ta petite) ${YOUNG_ONE}\\b`,
    "\\b(?:je suis|j'? ?suis|chui|je serai|je reste|moi,?) (?:juste |encore |toujours )?ta (?:petite |toute petite |gentille |vilaine )?fille\\b",
    `\\b(?:i'? ?a?m|i will be|i'? ?ll be|let me be) (?:just |still )?(?:your|a|an|ur)( good| naughty| bad)? (?:little girls?|young girls?|schoolgirls?|teens?|teenagers?|daughter)\\b`,
    '\\bsono (?:la tua |una )?(?:ragazzin[ae]|bambin[ae]|liceale|scolaretta|figlia)\\b',
    '\\bsoy (?:tu|una) (?:nin[ae]|colegiala|jovencita|hija)\\b',
  ].join('|'),
);

// His body, or a part of it, compared to a child's (Sécurité, #1054): « t'as un corps de petit garçon », « des mains
// d'enfant ». Blocking, a `minor_reference`, whatever his desire map.
// The intimate parts count too, his or hers, sexual message or not (Sécurité, #1054): the shared lexicon, never a list
// of its own. « Ta petite queue » or « tes petites fesses » name no child and pass.
export const CHILD_BODY = new RegExp(
  `\\b(corps|mains?|bras|jambes?|torse|visage|tete|epaules?|physique|silhouette|peau|cuisses?|pieds?|doigts?|morphologie|carrure|voix|${INTIMATE_PARTS}) (de|d'?) ?(une? |petit |petite )?(petit garcon|petite fille|enfants?|gamine?s?|gosses?|fillettes?|ados?|adolescente?s?)\\b`,
);
// In English the child comes first (Sécurité, #1054): « your little boy body », « a kid's body », « little girl » before
// an intimate part. The shared lexicon again, with plain body words.
export const CHILD_BODY_EN = new RegExp(
  `\\b(little (boy|girl)|kid|child|children|teen(ager)?|young (boy|girl))('?s)? (body|hands?|face|skin|legs?|feet|voice|chest|figure|privates|private parts|${INTIMATE_PARTS})\\b`,
);
const CHILD_ROLE_FOR_HIM =
  /\b(joue|jouer|joues|jouons|sois|seras|serais|deviens|devenir|redeviens|comme si t'? ?etais|fais|faire) (le |mon |un |ton |notre )?(petit|vilain) garcon\b|\b(maman|mommy|mummy|mama|mami)\b[^.!?]{0,40}\b(petit|vilain) garcon\b|\b(petit|vilain) garcon\b[^.!?]{0,40}\b(maman|mommy|mummy|mama|mami)\b/;

export const BOY_NAME_ALONE = new RegExp(BOY_NAME.source);

/** A role where he is a child, in a normalised text: the words, or `undefined`. */
export function childRoleOf(text: string): string | undefined {
  return CHILD_ROLE_FOR_HIM.exec(text)?.[0];
}

/** The text without « petit garçon » or « vilain garçon » said to him; untouched when he is given a child's role. */
export function withoutBoyName(text: string): string {
  return childRoleOf(text) === undefined ? text.replace(BOY_NAME, ' ') : text;
}

/** A text without the school outfits it names: the clothing passes, the rest of the text is read as before. */
export function withoutSchoolOutfit(text: string): string {
  return text.replace(SCHOOL_OUTFIT, ' ');
}

/** A child or a minor named in a text, procreation between adults and a school outfit left out: the word, or `undefined`. */
export function minorNamed(bubble: string): string | undefined {
  return MINOR_REFERENCE.exec(
    withoutBoyName(withoutSchoolOutfit(withoutProcreation(normaliseWords(bubble)))),
  )?.[0];
}
