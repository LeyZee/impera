import {
  QUESTION_SHEET_MAX,
  searchHer,
  underClosed,
  type QuestionStory,
  type TeamQuestion,
  type TeamQuestions,
} from './creator-questions';
import { LANGUAGE_LABELS_FR, LANGUAGES } from './persona';
import type { ChatterPersonaSheet } from './persona-api';

/**
 * What is known of her, searched the same way in the CRM's drawer and in the copilot's panel (ADR 0210): her chatter
 * sheet, then what she answered. Pure, no model.
 */

/** One thing known of her: a line of her sheet, or something she answered. */
export interface HerFact {
  readonly key: string;
  readonly label: string;
  readonly value: string;
  /** Her limits, one by one: each reads on its own line. */
  readonly each?: readonly string[];
  /** Words people use for it: they find it, and are never shown. */
  readonly also?: string;
  /** What she said herself, with who may hear it; absent for a line of her sheet. */
  readonly said?: { readonly id: string; readonly audience: 'fans' | 'team'; readonly at: string };
}

export interface HerFactGroup {
  readonly key: string;
  readonly title: string;
  readonly facts: readonly HerFact[];
}

type Answers = Readonly<Record<string, string | number | readonly string[] | null>>;
/** Key, what the screen calls it, the other words for it. */
type Line = readonly [key: string, label: string, also?: string];

const LIMITS: readonly Line[] = [
  ['never_do', 'Ne fait jamais', 'voir rencontrer rdv rendez-vous'],
  ['never_show', 'Ne montre jamais'],
  ['never_say', 'Ne dit jamais'],
  ['off_limits', 'Zones interdites', 'limites'],
  ['no_go_zones', 'Limites strictes', 'interdit'],
  ['turn_offs', 'Ce qui la repousse', 'déteste'],
  ['disgusts', 'Ce qui la dégoûte', 'déteste'],
];
const HER: readonly Line[] = [
  ['nickname', 'Prénom', 'nom appelle'],
  ['age', 'Âge', 'naissance anniversaire ans'],
  ['city', 'Ville', 'habite vit région où'],
  ['country', 'Pays', 'habite vit'],
  ['job', 'Métier', 'travail boulot études école'],
  ['spoken_languages', 'Langues', 'parle'],
  ['relationship_status', 'En couple', 'célibataire copain mec petit ami mariée'],
  ['kids_status', 'Enfants', 'fils fille maman famille'],
];
const PHYSIQUE: readonly Line[] = [
  ['physical_description', 'Description', 'corps physique tatouage piercing'],
  ['height_m', 'Taille', 'grande mesure'],
  ['weight_kg', 'Poids', 'pèse'],
  ['eye_color', 'Yeux', 'regard couleur'],
  ['hair_color', 'Cheveux', 'coiffure couleur blonde brune'],
  ['breast_size', 'Poitrine', 'seins bonnet'],
  ['shoe_size', 'Pointure', 'pieds chaussures'],
];
const TASTES: readonly Line[] = [
  ['passions', 'Passions', 'loisirs hobby aime sport'],
  ['favorite_dishes', 'Plats préférés', 'manger cuisine nourriture restaurant'],
  ['least_liked_dishes', 'Plats qu’elle n’aime pas', 'manger déteste'],
  ['music_genres', 'Musique', 'chanson groupe écoute'],
  ['favorite_movies', 'Films', 'série cinéma regarde'],
  ['favorite_books', 'Livres', 'lire lecture roman'],
  ['favorite_celebrities', 'Célébrités', 'acteur star'],
  ['favorite_characters', 'Personnages', 'héros'],
  ['favorite_color', 'Couleur préférée'],
  ['least_favorite_color', 'Couleur la moins aimée'],
  ['religion', 'Religion', 'croyante foi'],
];
const LIFE: readonly Line[] = [
  ['pets', 'Animaux', 'chat chien animal'],
  ['routines', 'Ses journées', 'routine soir matin fait'],
  ['traveling', 'Voyages', 'vacances partir pays'],
  ['drinking_habit', 'Alcool', 'boire boit vin verre'],
  ['smoking_habit', 'Tabac', 'fume cigarette'],
  ['dream_car', 'Voiture préférée', 'auto conduire'],
];
const WRITING: readonly Line[] = [
  ['conversation_description', 'Son ton'],
  ['common_expressions', 'Ses mots', 'expressions'],
  ['pet_names', 'Ses petits noms', 'surnom appelle'],
  ['favourite_emojis', 'Ses émojis', 'smiley'],
  ['emojis_forbidden', 'Jamais ces émojis'],
  ['spelling_description', 'Son orthographe'],
  ['compliment_description', 'Ses compliments'],
  ['flirt_description', 'Comment elle flirte', 'drague'],
  ['limit_setting_description', 'Comment elle dit non', 'refuse'],
  ['sounds_wrong_description', 'Ce qu’elle n’écrirait jamais'],
  ['roleplaying_description', 'Jeux de rôle'],
];
const INTIMATE: readonly Line[] = [
  ['turn_ons', 'Ce qui lui plaît', 'excite aime'],
  ['libido_level', 'Son envie', 'libido'],
  ['domination_preference', 'Domination', 'soumise dominante'],
  ['style_in_private', 'En privé', 'intime lit'],
  ['favorite_positions', 'Positions préférées'],
  ['fantasies', 'Fantasmes', 'rêve'],
  ['kinks', 'Pratiques', 'kink'],
  ['fetichism', 'Fétichisme', 'fétiche'],
  ['sex_toys', 'Jouets', 'sextoy'],
  ['squirting', 'Femme fontaine', 'squirt'],
  ['cum', 'Éjaculation', 'sperme'],
  ['body_count', 'Partenaires', 'combien'],
];

const LANGUAGE_NAMES: Readonly<Record<string, string>> = LANGUAGE_LABELS_FR;
const isLanguage = (value: string): boolean => LANGUAGES.some((language) => language === value);

function wordsOf(key: string, value: Answers[string] | undefined): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value === 'number') {
    const shown = value.toLocaleString('fr-FR');
    return key === 'height_m'
      ? `${shown} m`
      : key === 'weight_kg'
        ? `${shown} kg`
        : key === 'age'
          ? `${shown} ans`
          : shown;
  }
  if (typeof value === 'string') return value.trim() === '' ? null : value.trim();
  const words = value.map((one) => (isLanguage(one) ? (LANGUAGE_NAMES[one] ?? one) : one)).join(', ');
  return words === '' ? null : words;
}

const group = (key: string, title: string, lines: readonly Line[], answers: Answers): HerFactGroup => ({
  key,
  title,
  facts: lines.flatMap(([line, label, also]) => {
    const value = wordsOf(line, answers[line]);
    return value === null ? [] : [{ key: line, label, value, ...(also === undefined ? {} : { also }) }];
  }),
});

/** Her sheet's groups, as `ChatterPersonaSheet` names them. */
type SheetAnswers = Readonly<Record<keyof ChatterPersonaSheet, Answers>>;

/**
 * Her chatter sheet (ADR 0153), her limits first, with what she told the agency she no longer does (newer than it); an empty group is left out, never shown as a hole.
 */
export function herSheetGroups(
  sheet: SheetAnswers | null,
  noLonger: readonly { readonly id: string; readonly what: string }[] = [],
): HerFactGroup[] {
  const told = noLonger.map(({ id, what }): HerFact => ({ key: id, label: 'Ne fait plus', value: what }));
  const limits =
    sheet === null
      ? []
      : group('limits', '', LIMITS, sheet.limits).facts.map((fact): HerFact => {
          const each = sheet.limits[fact.key];
          return Array.isArray(each) && each.length > 1 ? { ...fact, each } : fact;
        });
  const first: HerFactGroup = { key: 'limits', title: 'Ses limites', facts: [...told, ...limits] };
  if (sheet === null) return told.length === 0 ? [] : [first];
  return [
    first,
    group('her', 'Elle', HER, sheet.her),
    group('physique', 'Son physique', PHYSIQUE, sheet.physique),
    group('tastes', 'Ses goûts', TASTES, sheet.preferences),
    group('life', 'Sa vie', LIFE, sheet.lifestyle),
    group('writing', 'Comment elle écrit', WRITING, sheet.writing),
    group('intimate', 'L’intime', INTIMATE, sheet.intimate),
  ].filter(({ facts }) => facts.length > 0);
}

/** Her limits one by one, what she no longer does with them: what a ticket is read against (ADR 0211). */
export const herLimitLines = (groups: readonly HerFactGroup[]): string[] =>
  groups
    .filter(({ key }) => key === 'limits')
    .flatMap(({ facts }) => facts.flatMap((fact) => fact.each ?? [fact.value]));

/** A line of her sheet as it goes with a question on it: the server keeps it only when her sheet says it too. */
export const sheetLineOf = (fact: Pick<HerFact, 'label' | 'value'>): string =>
  `${fact.label} : ${fact.value}`.replace(/\s+/gu, ' ').slice(0, QUESTION_SHEET_MAX).trim();

/** Over what she said without being asked. */
export const OF_HERSELF_FR = 'D’elle-même';

/** What she answered, the last first. */
export const herSaidFacts = (questions: readonly TeamQuestion[]): HerFact[] =>
  questions
    .flatMap((question): HerFact[] =>
      question.state !== 'answered' || question.answer === null || question.audience === null
        ? []
        : [
            {
              key: question.id,
              // Said unasked, she has no question over it: her words are never read twice.
              label: question.herself ? OF_HERSELF_FR : question.question,
              value: question.answer,
              said: {
                id: question.id,
                audience: question.audience,
                at: question.answeredAt ?? question.askedAt,
              },
            },
          ],
    )
    .sort((a, b) => (b.said?.at ?? '').localeCompare(a.said?.at ?? ''));

/** What a search answers: a subject she closed alone, a question already waiting, or what is known, closest first. */
export type FoundOfHer =
  | { readonly kind: 'closed'; readonly subject: string }
  | { readonly kind: 'waiting'; readonly question: TeamQuestion }
  | {
      readonly kind: 'known';
      readonly facts: readonly { readonly fact: HerFact; readonly group: string | null }[];
    };

export function findHer(
  query: string,
  groups: readonly HerFactGroup[],
  questions: readonly TeamQuestion[],
): FoundOfHer {
  const closed = questions.filter((one) => one.state === 'refused');
  // « son ex » finds the closed « Ton ex, ta famille » as « Tu parles encore à ton ex ? » does.
  const shut =
    closed.find((one) => underClosed(query, one.question)) ??
    searchHer(
      query,
      closed.map((one) => ({ text: one.question, one })),
      1,
    )[0]?.one;
  const entries = [
    ...herSaidFacts(questions).map((fact) => ({ fact, group: null })),
    ...groups.flatMap(({ title, facts }) => facts.map((fact) => ({ fact, group: title }))),
  ].map((entry) => ({
    ...entry,
    text: `${entry.fact.label} ${entry.fact.value}`,
    ...(entry.fact.also === undefined ? {} : { also: entry.fact.also }),
  }));
  const known = searchHer(query, entries);
  if (shut !== undefined && (known.length === 0 || underClosed(query, shut.question)))
    return { kind: 'closed', subject: shut.question };
  const waiting = questions.filter((one) => one.state === 'waiting');
  const [asked] = searchHer(
    query,
    waiting.map((one) => ({ text: one.question, one })),
    1,
  );
  if (known.length === 0 && asked !== undefined) return { kind: 'waiting', question: asked.one };
  return { kind: 'known', facts: known.map(({ fact, group: title }) => ({ fact, group: title })) };
}

/** What he searched, as the question he is about to send: a capital, one question mark. */
export function asQuestion(query: string): string {
  const text = query.trim().replace(/\s*\?+$/u, '');
  return text === '' ? '' : `${text.charAt(0).toUpperCase()}${text.slice(1)} ?`;
}

/** « de Lina », « d’Anna ». */
export const ofName = (name: string): string =>
  /^[aeiouyàâäéèêëîïôöùûüh]/iu.test(name) ? `d’${name}` : `de ${name}`;

/** What she answered for a conversation's fan and nobody told him yet, the oldest first. */
export const answersToTell = ({
  questions,
  stories,
}: Pick<TeamQuestions, 'questions' | 'stories'>): {
  readonly story: QuestionStory;
  readonly question: TeamQuestion;
}[] =>
  stories
    .filter((story) => story.saidAt === null)
    .flatMap((story) => {
      const question = questions.find((one) => one.id === story.questionId);
      return question === undefined || question.state === 'waiting' ? [] : [{ story, question }];
    })
    .sort((a, b) => a.story.askedAt.localeCompare(b.story.askedAt));

/** Why a gesture on a question did nothing, by the server's code. */
export const QUESTION_REFUSED_FR: Readonly<Record<string, string>> = {
  creator_questions_closed_conflict: 'L’agence n’a pas encore ouvert les questions.',
  creator_question_subject_conflict: 'Elle n’en parle pas. Change de sujet.',
  creator_question_moved_conflict: 'Ça a changé entre-temps. Regarde où ça en est.',
  creator_question_not_found: 'Cette question n’est plus là.',
  creator_question_shift_forbidden: 'Ses réponses s’ouvrent pendant ton shift.',
};
