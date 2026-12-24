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
import type { HerDay } from '../../domain/rounds';

export const questions = schema.creatorQuestions;
export const asks = schema.creatorQuestionAsks;
export const uses = schema.creatorQuestionUses;
export const settings = schema.creatorQuestionSettings;
export const herMoments = schema.creatorQuestionMoments;

export type QuestionRow = typeof questions.$inferSelect & { readonly fans: number };

const DAY_MS = 86_400_000;

/** What still stands of her: neither taken back, nor an answer of a week past its week. */
export async function liveRows(tx: Transaction, creatorId: CreatorId, now: Date): Promise<QuestionRow[]> {
  const rows = await tx
    .select({
      question: questions,
      // Named in full: both tables have an `id`, and Drizzle drops the table's name in a one-table query.
      fans: sql<number>`(select count(a.conversation_id)::int from ${asks} a where a.question_id = "creator_questions"."id")`,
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
  return rows.map((row) => ({ ...row.question, fans: row.fans }));
}

/** An answer her sheet contradicts: hers to see, nobody uses it until the owner settles. */
export const isHeld = (row: Pick<QuestionRow, 'state' | 'correctsSheet'>): boolean =>
  row.state === 'answered' && row.correctsSheet;

export interface Rules {
  readonly her: HerDay;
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
  return {
    her: { timeZone: row?.timeZone ?? 'Europe/Paris', moments: row?.moments ?? [] },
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
