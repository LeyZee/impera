import { z } from 'zod';

import { ConversationIdSchema, CreatorIdSchema } from './ids';

/**
 * « Demander à la modèle » (Charles, 24/12/2026): a chatter who does not find something about her in her sheet nor in
 * what she already said asks her, once for everybody. She answers from her phone at the moments she chose, says who may
 * know it, or closes the subject for good. Her words and the chatters' are data: nothing of them is an instruction.
 */

/** A question reads in one glance on her phone. */
export const QUESTION_MAX = 140;
export const QUESTION_ANSWER_MAX = 300;
/** The line of her sheet the chatter had under the eyes when he asked all the same. */
export const QUESTION_SHEET_MAX = 200;
/** « En attendant, dis-lui »: a line a chatter copies while she has not answered, written by the agency. */
export const WAITING_PHRASE_MAX = 120;
export const WAITING_PHRASES_MAX = 5;
/** How many moments of the day she may choose. */
export const QUESTION_MOMENTS_MAX = 3;
/** « Vrai cette semaine »: how long such an answer stays true, in days. */
export const QUESTION_WEEK_DAYS = 7;

/** `withdrawn`: taken back, reopened, or settled for the sheet; `ended`: an answer of a week, past its week. */
export const QUESTION_STATES = ['waiting', 'answered', 'refused', 'withdrawn', 'ended'] as const;
export const QuestionStateSchema = z.enum(QUESTION_STATES);
export type QuestionState = z.infer<typeof QuestionStateSchema>;

/** Who may know it: her fans too, or her team alone. */
export const QUESTION_AUDIENCES = ['fans', 'team'] as const;
export const QuestionAudienceSchema = z.enum(QUESTION_AUDIENCES);
export type QuestionAudience = z.infer<typeof QuestionAudienceSchema>;

export const QUESTION_LASTS = ['always', 'week'] as const;
export const QuestionLastsSchema = z.enum(QUESTION_LASTS);
export type QuestionLasts = z.infer<typeof QuestionLastsSchema>;

/** A replay sends the same id: written once (idempotence). */
const QuestionIdSchema = z.uuid();
const oneLine = (max: number) =>
  z
    .string()
    .trim()
    .transform((text) => text.replace(/\s+/gu, ' '))
    .pipe(z.string().min(1).max(max));
const MinuteOfDaySchema = z.number().int().min(0).max(1439);

/** Words that carry no subject: « Tu as des tatouages ? » and « T'as un tatouage » ask the same thing. */
const EMPTY_WORDS = new Set(
  'a ai as avez est es ete etre ce cet cette ces que qu qui quoi quel quelle quels quelles de des du un une le la les l d s c j t n m il elle elles ils on son sa ses ton ta tes tu te toi moi me je se si y et ou en au aux dans sur avec pour pas ne plus lui leur mon ma mes nos vos fait fais faire deja encore comment comme combien quand vrai vraiment'.split(
    ' ',
  ),
);

/** A text as the search and the subject read it: no accent, no case, no punctuation. */
export const plainText = (text: string): string =>
  text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/œ/gu, 'oe')
    .replace(/[^a-z0-9]+/gu, ' ')
    .trim();

/** The words of a text that say what it is about, in their singular. */
export const subjectWords = (text: string): string[] =>
  plainText(text)
    .split(' ')
    .filter((word) => word.length > 1 && !EMPTY_WORDS.has(word))
    .map((word) => (word.length > 3 ? word.replace(/[sx]$/u, '') : word));

/** What a question is about, whatever the order of its words: asked twice, it is written once. */
export function questionSubject(question: string): string {
  const words = [...new Set(subjectWords(question))].sort();
  return (words.length > 0 ? words.join(' ') : plainText(question)).slice(0, QUESTION_MAX);
}

const commonStart = (a: string, b: string): number => {
  let i = 0;
  while (i < a.length && a[i] === b[i]) i += 1;
  return i;
};

/** « dessin » and « dessine » are one word here; « chat » and « châtains » are not. */
export function sameWord(a: string, b: string): boolean {
  if (a === b) return true;
  const start = commonStart(a, b);
  const rest = Math.max(a.length, b.length) - start;
  return start >= 4 && rest < start - 1 && rest <= (start > 5 ? 4 : 2);
}

/**
 * The entries that answer a search, the closest first: a word of the entry itself counts more than a word people use
 * for it (`also`). Pure, no model: her sheet and her answers hold a few dozen short lines.
 */
export function searchHer<T extends { readonly text: string; readonly also?: string }>(
  query: string,
  entries: readonly T[],
  max = 3,
): T[] {
  const wanted = subjectWords(query);
  if (wanted.length === 0) return [];
  return entries
    .map((entry) => {
      const own = subjectWords(entry.text);
      const also = subjectWords(entry.also ?? '');
      const score = wanted.reduce(
        (sum, word) =>
          sum +
          (own.some((one) => sameWord(word, one)) ? 2 : also.some((one) => sameWord(word, one)) ? 1 : 0),
        0,
      );
      return { entry, score };
    })
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, max)
    .map(({ entry }) => entry);
}

/** A question falls under a subject she closed when it holds every word of it: « ta sœur » closes « Ta sœur a quel âge ? ». */
export function underClosed(question: string, closed: string): boolean {
  const asked = subjectWords(question);
  const words = subjectWords(closed);
  return words.length > 0 && words.every((word) => asked.some((one) => sameWord(word, one)));
}

/* ---- What her team reads and sends ---- */

/** A question as a chatter reads it. An answer that her sheet contradicts stays `waiting` until the owner settles it. */
export const TeamQuestionSchema = z.strictObject({
  id: QuestionIdSchema,
  question: z.string(),
  state: z.enum(['waiting', 'answered', 'refused']),
  answer: z.string().nullable(),
  audience: QuestionAudienceSchema.nullable(),
  /** How long her answer stays true; `null` until it may be read. */
  lasts: QuestionLastsSchema.nullable(),
  /** She said it of herself: nobody asked. */
  herself: z.boolean(),
  /** Who asked first, by the name the team knows; `null` when she said it herself. */
  askedBy: z.string().nullable(),
  mine: z.boolean(),
  askedAt: z.iso.datetime(),
  answeredAt: z.iso.datetime().nullable(),
  /** When she reads it, while it waits; `null` when she has chosen no moment. */
  readAt: z.iso.datetime().nullable(),
});
export type TeamQuestion = z.infer<typeof TeamQuestionSchema>;

/** What happened with one fan, for whoever holds him now. */
export const QuestionStorySchema = z.strictObject({
  questionId: QuestionIdSchema,
  askedBy: z.string(),
  askedAt: z.iso.datetime(),
  /** The fan's last words before the question was asked. */
  fanSaid: z.string().nullable(),
  /** The first thing he was told since, while she had not answered. */
  toldSince: z.string().nullable(),
  /** « Je lui ai dit »: done with this fan. */
  saidAt: z.iso.datetime().nullable(),
});
export type QuestionStory = z.infer<typeof QuestionStorySchema>;

/** `GET /v1/creators/:creatorId/questions?conversationId=…` */
export const TeamQuestionsSchema = z.strictObject({
  creatorId: CreatorIdSchema,
  /** The owner typed how many a day she may be asked: until then nobody asks her anything. */
  open: z.boolean(),
  /** When a question asked now would reach her; `null` when she has chosen no moment. */
  nextReadAt: z.iso.datetime().nullable(),
  /** What he may tell a fan meanwhile, in the agency's words; empty until the owner writes some. */
  waitingPhrases: z.array(z.string()),
  questions: z.array(TeamQuestionSchema),
  /** The conversations whose fan waits for an answer she gave. */
  answeredFor: z.array(ConversationIdSchema),
  /** Of the conversation asked for; empty without one. */
  stories: z.array(QuestionStorySchema),
});
export type TeamQuestions = z.infer<typeof TeamQuestionsSchema>;

export const TeamQuestionsParamsSchema = z.strictObject({ creatorId: CreatorIdSchema });
export const TeamQuestionsQuerySchema = z.strictObject({ conversationId: ConversationIdSchema.optional() });

/** `POST /v1/creators/:creatorId/questions` → 200 `TeamQuestion`: a new one, or the one already asked, joined. */
export const AskQuestionBodySchema = z.strictObject({
  id: QuestionIdSchema,
  question: oneLine(QUESTION_MAX),
  /** `null` from « Aujourd'hui »: for no fan in particular. */
  conversationId: ConversationIdSchema.nullable(),
  sheetSays: oneLine(QUESTION_SHEET_MAX).optional(),
});
export type AskQuestionBody = z.infer<typeof AskQuestionBodySchema>;

export const TeamQuestionParamsSchema = z.strictObject({ creatorId: CreatorIdSchema, id: QuestionIdSchema });
/** `POST …/:id/said`: this fan was told; `null` for what he asked for no fan in particular, once he has read it. */
export const SaidQuestionBodySchema = z.strictObject({ conversationId: ConversationIdSchema.nullable() });
/** `POST …/:id/used`: her answer was copied for a fan; `id` is the gesture's, so a replay counts once. */
export const UsedQuestionBodySchema = z.strictObject({ id: QuestionIdSchema });

/**
 * `POST /v1/creators/:creatorId/questions/extension/gestures` (ADR 0086, amendement du 24/12): the same gestures from
 * the copilot's panel, with the person's extension link; asking is `POST …/extension`, with `AskQuestionBody`.
 */
export const ExtensionQuestionGestureSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('withdraw'), id: QuestionIdSchema }),
  z.strictObject({ kind: z.literal('said'), id: QuestionIdSchema, conversationId: ConversationIdSchema }),
  /** `copyId` is the copy's own: a replay counts once. */
  z.strictObject({ kind: z.literal('used'), id: QuestionIdSchema, copyId: QuestionIdSchema }),
]);
export type ExtensionQuestionGesture = z.infer<typeof ExtensionQuestionGestureSchema>;

/** One thing he asked and nobody closed yet: a question asked for two fans is two lines. */
export const MyQuestionSchema = z.strictObject({
  id: QuestionIdSchema,
  question: z.string(),
  state: z.enum(['waiting', 'answered', 'refused']),
  answer: z.string().nullable(),
  audience: QuestionAudienceSchema.nullable(),
  askedAt: z.iso.datetime(),
  answeredAt: z.iso.datetime().nullable(),
  readAt: z.iso.datetime().nullable(),
  /** `null`: asked for no fan in particular, or read off his shift. */
  fan: z.strictObject({ conversationId: ConversationIdSchema, name: z.string() }).nullable(),
});
export type MyQuestion = z.infer<typeof MyQuestionSchema>;

/**
 * `GET /v1/creator-questions/mine`: « Tes demandes » on a chatter's « Aujourd'hui ». Off his shift he only reads what
 * still waits, without the fan nor any answer: the answer goes to whoever holds the fan.
 */
export const MyQuestionsSchema = z.strictObject({
  creators: z.array(
    z.strictObject({
      creatorId: CreatorIdSchema,
      creatorName: z.string(),
      reads: z.boolean(),
      questions: z.array(MyQuestionSchema),
    }),
  ),
});
export type MyQuestions = z.infer<typeof MyQuestionsSchema>;

/* ---- What she reads and sends ---- */

export const HerQuestionSchema = z.strictObject({
  id: QuestionIdSchema,
  question: z.string(),
  /** How many fans it is for: never who, never what they spent. */
  fans: z.number().int().nonnegative(),
  sheetSays: z.string().nullable(),
});
export type HerQuestion = z.infer<typeof HerQuestionSchema>;

export const HerAnswerSchema = z.strictObject({
  id: QuestionIdSchema,
  question: z.string(),
  answer: z.string(),
  audience: QuestionAudienceSchema,
  lasts: QuestionLastsSchema,
  herself: z.boolean(),
});
export type HerAnswer = z.infer<typeof HerAnswerSchema>;

/** `GET /v1/creator-space/questions` */
export const HerQuestionsSchema = z.strictObject({
  toAnswer: z.array(HerQuestionSchema),
  known: z.array(HerAnswerSchema),
  closed: z.array(z.strictObject({ id: QuestionIdSchema, question: z.string() })),
  /**
   * When her phone rings for all that can wait, in minutes of her day, in order: what she chose, or the end of the
   * afternoon while she has chosen nothing; empty, never.
   */
  moments: z.array(MinuteOfDaySchema).max(QUESTION_MOMENTS_MAX),
  /** How many times her answers served this month, without asking her again. */
  served: z.number().int().nonnegative(),
});
export type HerQuestions = z.infer<typeof HerQuestionsSchema>;

export const HerQuestionParamsSchema = z.strictObject({ id: QuestionIdSchema });

/** `POST /v1/creator-space/questions/:id/answer`, and again to change what she said. */
export const AnswerQuestionBodySchema = z.strictObject({
  answer: oneLine(QUESTION_ANSWER_MAX),
  audience: QuestionAudienceSchema,
  lasts: QuestionLastsSchema,
  /** « Ma fiche se trompe »: the owner settles before anybody uses the answer. */
  correctsSheet: z.boolean().default(false),
});
export type AnswerQuestionBody = z.infer<typeof AnswerQuestionBodySchema>;

/** `POST /v1/creator-space/questions`: something she says of herself, or a subject she closes, before being asked. */
export const SayBodySchema = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('say'),
    id: QuestionIdSchema,
    text: oneLine(QUESTION_MAX),
    audience: QuestionAudienceSchema,
    lasts: QuestionLastsSchema,
  }),
  z.strictObject({ kind: z.literal('close'), id: QuestionIdSchema, text: oneLine(QUESTION_MAX) }),
]);
export type SayBody = z.infer<typeof SayBodySchema>;

/** `PUT /v1/creator-space/questions/moments` */
export const QuestionMomentsBodySchema = z.strictObject({
  moments: z
    .array(MinuteOfDaySchema)
    .max(QUESTION_MOMENTS_MAX)
    .refine((all) => new Set(all).size === all.length, { message: 'Deux moments à la même heure' })
    .transform((all) => [...all].sort((a, b) => a - b)),
});

/* ---- What the agency reads and sends ---- */

/** Typed by the owner, never a default (règle 8 bis): `null` is « pas encore réglé ». */
export const QuestionSettingsSchema = z.strictObject({
  dailyMax: z.number().int().min(1).max(20).nullable(),
  /** The agency hears of a question she left unanswered this long after it reached her. */
  lateAfterHours: z.number().int().min(1).max(168).nullable(),
  waitingPhrases: z.array(z.string()),
});
export type QuestionSettings = z.infer<typeof QuestionSettingsSchema>;
/** `PUT /v1/creators/:creatorId/questions/settings` */
export const QuestionSettingsBodySchema = QuestionSettingsSchema.extend({
  waitingPhrases: z.array(oneLine(WAITING_PHRASE_MAX)).max(WAITING_PHRASES_MAX),
});

export const AgencyQuestionSchema = z.strictObject({
  id: QuestionIdSchema,
  question: z.string(),
  askedBy: z.string().nullable(),
  askedAt: z.iso.datetime(),
  fans: z.number().int().nonnegative(),
  sheetSays: z.string().nullable(),
  answer: z.string().nullable(),
  refused: z.boolean(),
});
export type AgencyQuestion = z.infer<typeof AgencyQuestionSchema>;

export const AgencyQuestionsSchema = z.strictObject({
  creatorId: CreatorIdSchema,
  creatorName: z.string(),
  settings: QuestionSettingsSchema,
  waiting: z.number().int().nonnegative(),
  late: z.array(AgencyQuestionSchema),
  toSettle: z.array(AgencyQuestionSchema),
  latest: z.array(AgencyQuestionSchema),
});
export type AgencyQuestions = z.infer<typeof AgencyQuestionsSchema>;

/** `GET /v1/creator-questions/agency`: every creator the reader follows. */
export const AgencyQuestionsListSchema = z.strictObject({ creators: z.array(AgencyQuestionsSchema) });

/** `POST /v1/creators/:creatorId/questions/:id/settle`: her words stand, or her sheet does. */
export const SettleQuestionBodySchema = z.strictObject({ keep: z.enum(['answer', 'sheet']) });
export type SettleQuestionBody = z.infer<typeof SettleQuestionBodySchema>;

/** `POST /v1/creators/:creatorId/questions/:id/answer`: the owner knows it, she is not asked any more. */
export const AnswerForHerBodySchema = z.strictObject({
  answer: oneLine(QUESTION_ANSWER_MAX),
  audience: QuestionAudienceSchema,
  lasts: QuestionLastsSchema,
});
