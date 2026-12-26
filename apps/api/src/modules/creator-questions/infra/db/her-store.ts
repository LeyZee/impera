import {
  calendarDayAt,
  CreatorIdSchema,
  questionSubject,
  type CreatorId,
  type SayBody,
} from '@impera/contracts';
import { and, eq, sql, withCreatorAccount, type Database, type Transaction } from '@impera/db';

import { wallClockToInstant } from '../../../scheduling/pure';
import { QuestionMoved, QuestionNotFound, SubjectClosed } from '../../domain/errors';
import type { AwayRead, HerQuestionStore } from '../../domain/ports';
import { laterUntil, toAnswerNow } from '../../domain/rounds';

import {
  answerColumns,
  endPastWeek,
  herAnswerOf,
  herMoments,
  liveRows,
  questions,
  refusalColumns,
  rulesOf,
  settledToday,
  type QuestionRow,
} from './rows';

/** One live question of hers; another creator's, or one taken back, is not found. */
async function liveOne(tx: Transaction, creatorId: CreatorId, id: string, now: Date): Promise<QuestionRow> {
  const row = (await liveRows(tx, creatorId, now, 'hers')).find((one) => one.id === id);
  if (row === undefined) throw new QuestionNotFound();
  return row;
}

async function change(
  tx: Transaction,
  row: QuestionRow,
  set: Partial<typeof questions.$inferInsert>,
): Promise<void> {
  // Only from the state she saw: a chatter who takes it back meanwhile wins.
  const written = await tx
    .update(questions)
    .set(set)
    .where(and(eq(questions.id, row.id), eq(questions.state, row.state)))
    .returning({ id: questions.id });
  if (written.length === 0) throw new QuestionMoved();
}

/** Something she says of herself, or a subject she closes: on the subject's live line when there is one. */
async function sayHerself(
  tx: Transaction,
  creatorId: CreatorId,
  userId: string,
  body: SayBody,
  now: Date,
): Promise<void> {
  const subject = questionSubject(body.text);
  await endPastWeek(tx, creatorId, subject, now);
  const written =
    body.kind === 'close'
      ? refusalColumns(userId, now)
      : answerColumns({ answer: body.text, audience: body.audience, lasts: body.lasts }, userId, now);
  const inserted = await tx
    .insert(questions)
    .values({
      ...written,
      id: body.id,
      creatorId,
      subject,
      question: body.text,
      herself: true,
      createdAt: now,
    })
    .onConflictDoNothing()
    .returning({ id: questions.id });
  if (inserted.length > 0) return;
  const rows = await liveRows(tx, creatorId, now, 'hers');
  // The same tap twice.
  if (rows.some((row) => row.id === body.id)) return;
  const row = rows.find((one) => one.subject === subject);
  if (row === undefined) throw new QuestionMoved();
  if (row.state === 'refused') {
    if (body.kind === 'close') return;
    throw new SubjectClosed();
  }
  await change(tx, row, written);
}

/** Hers, in her own account (`withCreatorAccount`): never who asked, nor which fan. */
export function createDrizzleHerQuestionStore(db: Database, away: AwayRead): HerQuestionStore {
  const hers = <T>(userId: string, fn: (tx: Transaction, creatorId: CreatorId) => Promise<T>): Promise<T> =>
    withCreatorAccount(db, userId, (tx, creatorId) => fn(tx, CreatorIdSchema.parse(creatorId)));
  return {
    read: async (userId, now) => {
      const creator = await hers(userId, (_tx, creatorId) => Promise.resolve(creatorId));
      const isAway = await away(creator, now);
      return hers(userId, async (tx, creatorId) => {
        const rules = await rulesOf(tx, creatorId);
        const rows = await liveRows(tx, creatorId, now, 'hers');
        const { timeZone } = rules.her;
        const month = wallClockToInstant(`${calendarDayAt(now, timeZone).slice(0, 7)}-01`, 0, timeZone);
        // How many times, never by whom: the uses are closed to her account.
        const {
          rows: [served],
        } = await tx.execute<{ count: number }>(
          sql`select public.creator_question_served(${month.toISOString()}::timestamptz) as count`,
        );
        const asked = toAnswerNow(
          rules.her,
          rows.filter((row) => row.state === 'waiting'),
          { dailyMax: rules.dailyMax, settledToday: settledToday(rows, rules.her, now), away: isAway },
          now,
        );
        return {
          toAnswer: asked.map(({ id, question, fans, sheetSays }) => ({ id, question, fans, sheetSays })),
          known: rows
            .filter((row) => row.state === 'answered')
            .sort((a, b) => (b.answeredAt?.getTime() ?? 0) - (a.answeredAt?.getTime() ?? 0))
            .map(herAnswerOf),
          closed: rows.filter((row) => row.state === 'refused').map(({ id, question }) => ({ id, question })),
          moments: [...rules.rings.moments],
          served: served?.count ?? 0,
        };
      });
    },

    answer: (userId, id, body, now) =>
      hers(userId, async (tx, creatorId) => {
        const row = await liveOne(tx, creatorId, id, now);
        if (row.state === 'refused') throw new QuestionMoved();
        const correctsSheet = body.correctsSheet && row.sheetSays !== null;
        await change(tx, row, {
          ...answerColumns(body, userId, now),
          // Settled once already: changing her words does not hold them again.
          correctsSheet: correctsSheet && row.settledAt === null,
        });
      }),

    refuse: (userId, id, now) =>
      hers(userId, async (tx, creatorId) => {
        const row = await liveOne(tx, creatorId, id, now);
        if (row.state === 'refused') return;
        await change(tx, row, refusalColumns(userId, now));
      }),

    reopen: (userId, id, now) =>
      hers(userId, async (tx, creatorId) => {
        const row = await liveOne(tx, creatorId, id, now);
        if (row.state !== 'refused') throw new QuestionMoved();
        await change(tx, row, { state: 'withdrawn', answeredBy: userId, updatedAt: now });
      }),

    later: (userId, id, now) =>
      hers(userId, async (tx, creatorId) => {
        const row = await liveOne(tx, creatorId, id, now);
        if (row.state !== 'waiting') throw new QuestionMoved();
        const { her } = await rulesOf(tx, creatorId);
        await change(tx, row, { laterUntil: laterUntil(her, now), updatedAt: now });
      }),

    say: (userId, body, now) => hers(userId, (tx, creatorId) => sayHerself(tx, creatorId, userId, body, now)),

    setMoments: (userId, moments, now) =>
      hers(userId, async (tx, creatorId) => {
        const set = { moments: [...moments], updatedBy: userId, updatedAt: now };
        await tx
          .insert(herMoments)
          .values({ creatorId, ...set })
          .onConflictDoUpdate({ target: herMoments.creatorId, set });
      }),
  };
}
