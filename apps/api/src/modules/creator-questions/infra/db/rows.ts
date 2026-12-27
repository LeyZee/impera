import {
  calendarDayAt,
  QUESTION_WEEK_DAYS,
  QuestionAudienceSchema,
  QuestionLastsSchema,
  type AnswerQuestionBody,
  type CreatorId,
  type HerAnswer,
} from '@impera/contracts';
import { and, eq, schema, sql, type Transaction } from '@impera/db';

import { wallClockToInstant } from '../../../scheduling/pure';
import { DEFAULT_MOMENTS, type HerDay } from '../../domain/rounds';

export const questions = schema.creatorQuestions;
export const asks = schema.creatorQuestionAsks;
export const uses = schema.creatorQuestionUses;
export const settings = schema.creatorQuestionSettings;
export const herMoments = schema.creatorQuestionMoments;

export type QuestionRow = typeof questions.$inferSelect & {
  readonly fans: number;
  /** Who asked first; `null` when she said it herself, and always in her own account. */
  readonly askedBy: string | null;
  readonly askedByName: string | null;
};

// Named in full: these tables have an `id` each, and Drizzle drops the table's name in a one-table query.
const firstAsk = (column: 'asked_by' | 'asked_by_name') =>
  sql<
    string | null
  >`(select a.${sql.raw(column)} from ${asks} a where a.question_id = "creator_questions"."id" order by a.created_at, a.id limit 1)`;
/** Her account reads no ask: the database counts them for her (migration 0373). */
const FANS = {
  team: sql<number>`(select count(a.conversation_id)::int from ${asks} a where a.question_id = "creator_questions"."id")`,
  hers: sql<number>`public.creator_question_fans("creator_questions"."id")`,
};

const DAY_MS = 86_400_000;

/** What still stands of her: neither taken back, nor an answer of a week past its week. */
export async function liveRows(
  tx: Transaction,
  creatorId: CreatorId,
  now: Date,
  reader: keyof typeof FANS = 'team',
): Promise<QuestionRow[]> {
  const rows = await tx
    .select({
      question: questions,
      fans: FANS[reader],
      askedBy: firstAsk('asked_by'),
      askedByName: firstAsk('asked_by_name'),
    })
    .from(questions)
    .where(
      and(
        eq(questions.creatorId, creatorId),
        sql`${questions.state} in ('waiting', 'answered', 'refused')`,
        sql`(${questions.validUntil} is null or ${questions.validUntil} > ${now.toISOString()}::timestamptz)`,
      ),
    )
    .orderBy(questions.createdAt);
  return rows.map(({ question, ...asked }) => ({ ...question, ...asked }));
}

/** An answer her sheet contradicts: hers to see, nobody uses it until the owner settles. */
export const isHeld = (row: Pick<QuestionRow, 'state' | 'correctsSheet'>): boolean =>
  row.state === 'answered' && row.correctsSheet;

export interface Rules {
  /** The moments she chose: what is asked of her waits for them. */
  readonly her: HerDay;
  /** When her phone rings: those, or the default hour while she has chosen nothing. */
  readonly rings: HerDay;
  readonly dailyMax: number | null;
  readonly lateAfterHours: number | null;
  readonly waitingPhrases: readonly string[];
}

export async function rulesOf(tx: Transaction, creatorId: CreatorId): Promise<Rules> {
  const [row] = await tx
    .select({
      timeZone: schema.creators.timezone,
      dailyMax: settings.dailyMax,
      lateAfterHours: settings.lateAfterHours,
      waitingPhrases: settings.waitingPhrases,
      moments: herMoments.moments,
    })
    .from(schema.creators)
    .leftJoin(settings, eq(settings.creatorId, schema.creators.id))
    .leftJoin(herMoments, eq(herMoments.creatorId, schema.creators.id))
    .where(eq(schema.creators.id, creatorId));
  const timeZone = row?.timeZone ?? 'Europe/Paris';
  return {
    her: { timeZone, moments: row?.moments ?? [] },
    rings: { timeZone, moments: row?.moments ?? DEFAULT_MOMENTS },
    dailyMax: row?.dailyMax ?? null,
    lateAfterHours: row?.lateAfterHours ?? null,
    waitingPhrases: row?.waitingPhrases ?? [],
  };
}

/** How many her team's questions she settled today, on her clock: what she says of herself never counts. */
export function settledToday(rows: readonly QuestionRow[], her: HerDay, now: Date): number {
  const midnight = wallClockToInstant(calendarDayAt(now, her.timeZone), 0, her.timeZone);
  return rows.filter((row) => !row.herself && row.answeredAt !== null && row.answeredAt >= midnight).length;
}

/** The columns an answer writes, whole. */
export const answerColumns = (
  body: Pick<AnswerQuestionBody, 'answer' | 'audience' | 'lasts'>,
  userId: string,
  now: Date,
): Partial<typeof questions.$inferInsert> => ({
  state: 'answered',
  answer: body.answer,
  audience: body.audience,
  lasts: body.lasts,
  validUntil: body.lasts === 'week' ? new Date(now.getTime() + QUESTION_WEEK_DAYS * DAY_MS) : null,
  answeredBy: userId,
  answeredAt: now,
  laterUntil: null,
  updatedAt: now,
});

/** The columns of a subject she closes: what she had said goes with it. */
export const refusalColumns = (userId: string, now: Date): Partial<typeof questions.$inferInsert> => ({
  state: 'refused',
  answer: null,
  audience: null,
  lasts: null,
  validUntil: null,
  correctsSheet: false,
  answeredBy: userId,
  answeredAt: now,
  laterUntil: null,
  updatedAt: now,
});

export const herAnswerOf = (row: QuestionRow): HerAnswer => ({
  id: row.id,
  question: row.question,
  answer: row.answer ?? '',
  audience: QuestionAudienceSchema.parse(row.audience),
  lasts: QuestionLastsSchema.parse(row.lasts),
  herself: row.herself,
});

/** An answer of a week past its week leaves its subject free: marked before the subject is written again. */
export async function endPastWeek(
  tx: Transaction,
  creatorId: CreatorId,
  subject: string,
  now: Date,
): Promise<void> {
  await tx
    .update(questions)
    .set({ state: 'ended', updatedAt: now })
    .where(
      and(
        eq(questions.creatorId, creatorId),
        eq(questions.subject, subject),
        eq(questions.state, 'answered'),
        sql`${questions.validUntil} <= ${now.toISOString()}::timestamptz`,
      ),
    );
}
