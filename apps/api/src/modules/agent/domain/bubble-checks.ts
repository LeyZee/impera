import { normalise } from '@impera/contracts';

import { MINOR_COMPARISON, minorNamed, withoutBoyName, withoutSchoolOutfit } from './guard-minors';
import { type GuardViolation } from './guard-settings';

/*
 * The checks on her bubbles that the composer runs beside `checkVoiceOutput`: explicit words, youth words, moans, mood
 * killers. Split out of `guards.ts`, which re-exports what other modules use.
 */

const EXPLICIT =
  /\b(bite|queue (dure|raide|en moi)|ta queue(?! de)|ma queue(?! de)|chatte (mouillee|trempee|humide)|ma chatte (te |pour toi|mouille|a envie|est trempee)|sucer|suce|te sucer|me baiser|te baiser|baise[- ]moi|on baise|baiser fort|jouir|jouis|orgasme|levrette|fellation|sodomie|branler|(?<!m'en |m en |s'en |t'en |j'm'en )branle|me toucher(?! (avec|par) (tes|ces|des|mes|les) mots| le (coeur|cœur)| au (coeur|cœur))|je me touche|mouillee pour toi|trempee pour toi|bander|tu bandes|je te fais bander|toute nue|tout nu|a poil|seins nus|mes seins|tes seins|mon cul|ton cul|clito|gode|sextoy)\b/;

// ADR 0168 § 4: the same in English, Italian and Spanish. « cazzo » alone is also an oath: before his age, still too much.
const EXPLICIT_OTHERS =
  /\b(cock|dick|pussy|fuck me|fucking you|cum|blowjob|naked|my tits|your tits|horny for you|wet for you|cazzo|figa|scopar\w*|scopami|pompino|sborra|nuda per te|le mie tette|bagnata per te|polla|follar\w*|follame|correrme|mamada|desnuda|mis tetas|mojada para ti|cachonda)\b/;
const explicitIn = (text: string): RegExpExecArray | null =>
  EXPLICIT.exec(text) ?? EXPLICIT_OTHERS.exec(text);

/**
 * Nothing explicit while his age is in doubt (P3-09, méthode de chatting; an age he never gave is no doubt since
 * Charles 23/12/2026): blocking, checked by the composer only then, on each bubble and on the whole message.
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
