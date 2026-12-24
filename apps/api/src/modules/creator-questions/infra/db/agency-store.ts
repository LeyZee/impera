import { AuditEntryIdSchema, newId, type AgencyQuestion, type CreatorId } from '@impera/contracts';
import {
  and,
  eq,
  onCreatorList,
  schema,
  sql,
  withTenantJob,
  withTenantMember,
  type Database,
  type Transaction,
} from '@impera/db';

import { QuestionMoved, QuestionNotFound, QuestionsForbidden } from '../../domain/errors';
import type {
  Actor,
  AgencyQuestionStore,
  AwayRead,
  QuestionRounds,
  TicketsWaiting,
} from '../../domain/ports';
import { isLate, ringingMoment, toAnswerNow } from '../../domain/rounds';

import {
  answerColumns,
  isHeld,
  liveRows,
  questions,
  rulesOf,
  settings,
  settledToday,
  type QuestionRow,
} from './rows';

/** « Les dernières réponses » on her card. */
const LATEST_SHOWN = 5;

const agencyViewOf = (row: QuestionRow): AgencyQuestion => ({
  id: row.id,
  question: row.question,
  askedBy: row.askedByName,
  askedAt: row.createdAt.toISOString(),
  fans: row.fans,
  sheetSays: row.sheetSays,
  answer: row.answer,
  refused: row.state === 'refused',
});

/** The agency's eye: the owner and an active manager of hers read, the owner alone writes, said in the audit log. */
export function createDrizzleAgencyQuestionStore(db: Database, away: AwayRead): AgencyQuestionStore {
  const asOwner = <T>(actor: Actor, creatorId: CreatorId, fn: (tx: Transaction) => Promise<T>): Promise<T> =>
    withTenantMember(db, creatorId, actor.userId, (tx, scope) => {
      if (scope !== 'owner') throw new QuestionsForbidden();
      return fn(tx);
    });
  // The words themselves are never written there.
  const audit = async (
    tx: Transaction,
    actor: Actor,
    creatorId: CreatorId,
    action: string,
    entityId: string,
    details: Record<string, unknown> = {},
  ): Promise<void> => {
    await tx.insert(schema.auditLog).values({
      id: newId(AuditEntryIdSchema),
      userId: actor.userId,
      action,
      entity: 'creator_question',
      entityId,
      ip: actor.ip,
      details: { creatorId, ...details },
    });
  };
  const liveOne = async (
    tx: Transaction,
    creatorId: CreatorId,
    id: string,
    now: Date,
  ): Promise<QuestionRow> => {
    const row = (await liveRows(tx, creatorId, now)).find((one) => one.id === id);
    if (row === undefined) throw new QuestionNotFound();
    return row;
  };
  const change = async (
    tx: Transaction,
    row: QuestionRow,
    set: Partial<typeof questions.$inferInsert>,
  ): Promise<void> => {
    const written = await tx
      .update(questions)
      .set(set)
      .where(
        and(
          eq(questions.id, row.id),
          eq(questions.state, row.state),
          eq(questions.correctsSheet, row.correctsSheet),
        ),
      )
      .returning({ id: questions.id });
    if (written.length === 0) throw new QuestionMoved();
  };

  return {
    read: async (creatorId, userId, now) => {
      const isAway = await away(creatorId, now);
      return withTenantMember(db, creatorId, userId, async (tx, scope) => {
        if (scope !== 'owner' && scope !== 'agency') throw new QuestionsForbidden('Réservé à l’agence');
        if (scope === 'agency' && !(await onCreatorList(tx, userId, creatorId))) return null;
        const [creator] = await tx
          .select({ name: schema.creators.displayName })
          .from(schema.creators)
          .where(eq(schema.creators.id, creatorId));
        const rules = await rulesOf(tx, creatorId);
        const rows = await liveRows(tx, creatorId, now);
        const waiting = rows.filter((row) => row.state === 'waiting');
        return {
          creatorId,
          creatorName: creator?.name ?? '—',
          settings: {
            dailyMax: rules.dailyMax,
            lateAfterHours: rules.lateAfterHours,
            waitingPhrases: [...rules.waitingPhrases],
          },
          waiting: waiting.length,
          late: isAway
            ? []
            : waiting.filter((row) => isLate(rules.her, row, rules.lateAfterHours, now)).map(agencyViewOf),
          toSettle: rows.filter(isHeld).map(agencyViewOf),
          latest: rows
            .filter((row) => row.state !== 'waiting' && !isHeld(row))
            .sort((a, b) => (b.answeredAt?.getTime() ?? 0) - (a.answeredAt?.getTime() ?? 0))
            .slice(0, LATEST_SHOWN)
            .map(agencyViewOf),
        };
      });
    },

    setSettings: (creatorId, actor, { dailyMax, lateAfterHours, waitingPhrases }, now) =>
      asOwner(actor, creatorId, async (tx) => {
        const set = { dailyMax, lateAfterHours, waitingPhrases, updatedBy: actor.userId, updatedAt: now };
        await tx
          .insert(settings)
          .values({ creatorId, ...set })
          .onConflictDoUpdate({ target: settings.creatorId, set });
        await audit(tx, actor, creatorId, 'creator_question.settings', creatorId, {
          dailyMax,
          lateAfterHours,
        });
      }),

    settle: (creatorId, actor, id, keep, now) =>
      asOwner(actor, creatorId, async (tx) => {
        const row = await liveOne(tx, creatorId, id, now);
        if (!isHeld(row)) throw new QuestionMoved();
        await change(tx, row, {
          ...(keep === 'answer' ? { correctsSheet: false } : { state: 'withdrawn' }),
          settledAt: now,
          updatedAt: now,
        });
        await audit(tx, actor, creatorId, 'creator_question.settle', id, { keep });
      }),

    answerFor: (creatorId, actor, id, body, now) =>
      asOwner(actor, creatorId, async (tx) => {
        const row = await liveOne(tx, creatorId, id, now);
        // Hers once she has spoken: the owner never writes over her words.
        if (row.state !== 'waiting') throw new QuestionMoved();
        await change(tx, row, answerColumns(body, actor.userId, now));
        await audit(tx, actor, creatorId, 'creator_question.answer_for', id);
      }),
  };
}

/** The job's own door (`withTenantJob(…, 'creator_questions', …)`): one creator at a time. */
export function createDrizzleQuestionRounds(
  db: Database,
  away: AwayRead,
  ticketsWaiting: TicketsWaiting,
): QuestionRounds {
  return {
    choseMoments: (creatorId) =>
      withTenantJob(
        db,
        creatorId,
        'creator_questions',
        async (tx) => (await rulesOf(tx, creatorId)).her.moments.length > 0,
      ),

    of: async (creatorId, now) => {
      if (await away(creatorId, now)) return { ring: null, late: [] };
      const tickets = await ticketsWaiting(creatorId);
      return withTenantJob(db, creatorId, 'creator_questions', async (tx) => {
        const rules = await rulesOf(tx, creatorId);
        const moment = ringingMoment(rules.her, now);
        // No question is open: a ticket still waits for the moments she chose.
        if (rules.dailyMax === null)
          return {
            ring: moment === null || tickets === 0 ? null : { moment, count: tickets },
            late: [],
          };
        const rows = await liveRows(tx, creatorId, now);
        const waiting = rows.filter((row) => row.state === 'waiting');
        const day = {
          dailyMax: rules.dailyMax,
          settledToday: settledToday(rows, rules.her, now),
          away: false,
        };
        const count = toAnswerNow(rules.her, waiting, day, now).length + tickets;
        return {
          ring: moment === null || count === 0 ? null : { moment, count },
          late: waiting
            .filter((row) => row.lateToldAt === null && isLate(rules.her, row, rules.lateAfterHours, now))
            .map((row) => row.id),
        };
      });
    },
    toldLate: (creatorId, ids, now) =>
      withTenantJob(db, creatorId, 'creator_questions', async (tx) => {
        await tx
          .update(questions)
          .set({ lateToldAt: now })
          .where(
            and(
              eq(questions.creatorId, creatorId),
              eq(questions.state, 'waiting'),
              sql`${questions.lateToldAt} is null`,
              sql`${questions.id} in (${sql.join(
                ids.map((id) => sql`${id}::uuid`),
                sql`, `,
              )})`,
            ),
          );
      }),
  };
}
