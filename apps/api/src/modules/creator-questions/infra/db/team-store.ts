import { randomUUID } from 'node:crypto';

import {
  ConversationIdSchema,
  questionSubject,
  underClosed,
  type CreatorId,
  type MyQuestion,
  type QuestionStory,
  type TeamQuestion,
} from '@impera/contracts';
import { and, eq, schema, sql, withTenantMember, type Database, type Transaction } from '@impera/db';

import { QuestionMoved, QuestionNotFound, QuestionsNotOpen, SubjectClosed } from '../../domain/errors';
import type { AwayRead, SheetLines, TeamQuestionStore } from '../../domain/ports';
import { nextMoment, reachesAt, tomorrowsFirst, toAnswerNow } from '../../domain/rounds';

import {
  asks,
  endPastWeek,
  isHeld,
  liveRows,
  questions,
  rulesOf,
  settledToday,
  uses,
  type QuestionRow,
  type Rules,
} from './rows';

const messages = schema.messages;

/** The name the team knows him by (ADR 0023); the owner has no team sheet. */
async function nameOf(tx: Transaction, userId: string): Promise<string> {
  const [member] = await tx
    .select({ name: schema.teamMembers.displayName })
    .from(schema.teamMembers)
    .where(eq(schema.teamMembers.userId, userId));
  return member?.name ?? 'L’agence';
}

/** What he reads of each, and when she reads those that wait. */
function teamViews(rows: readonly QuestionRow[], rules: Rules, away: boolean, userId: string, now: Date) {
  const waiting = rows.filter((row) => row.state === 'waiting');
  const day = { dailyMax: rules.dailyMax, settledToday: settledToday(rows, rules.her, now), away };
  const shown = new Set(toAnswerNow(rules.her, waiting, day, now).map((row) => row.id));
  const readAt = (row: QuestionRow): Date | null => {
    if (row.state !== 'waiting' || rules.her.moments.length === 0) return null;
    const reaches = reachesAt(rules.her, row);
    return reaches > now || shown.has(row.id) ? reaches : tomorrowsFirst(rules.her, now);
  };
  return rows.map((row): TeamQuestion => {
    const held = isHeld(row);
    return {
      id: row.id,
      question: row.question,
      state: held ? 'waiting' : row.state === 'waiting' || row.state === 'refused' ? row.state : 'answered',
      answer: held ? null : row.answer,
      audience: held || row.answer === null ? null : row.audience === 'fans' ? 'fans' : 'team',
      lasts: held || row.answer === null ? null : row.lasts === 'week' ? 'week' : 'always',
      herself: row.herself,
      askedBy: row.askedByName,
      mine: !row.herself && row.askedBy === userId,
      askedAt: row.createdAt.toISOString(),
      answeredAt: held ? null : (row.answeredAt?.toISOString() ?? null),
      readAt: readAt(row)?.toISOString() ?? null,
    };
  });
}

/** What happened with one fan, question by question: read in the conversation, never supposed. */
async function storiesOf(
  tx: Transaction,
  creatorId: CreatorId,
  conversationId: string,
  live: ReadonlySet<string>,
): Promise<QuestionStory[]> {
  const rows = await tx
    .select()
    .from(asks)
    .where(and(eq(asks.creatorId, creatorId), eq(asks.conversationId, conversationId)))
    .orderBy(asks.createdAt);
  const stories: QuestionStory[] = [];
  for (const row of rows.filter((one) => live.has(one.questionId))) {
    const here = and(eq(messages.creatorId, creatorId), eq(messages.conversationId, conversationId));
    const at = sql`${row.createdAt.toISOString()}::timestamptz`;
    const [fan] = await tx
      .select({ text: messages.text })
      .from(messages)
      .where(
        and(
          here,
          eq(messages.author, 'fan'),
          sql`${messages.platformCreatedAt} <= ${at}`,
          sql`${messages.text} <> ''`,
        ),
      )
      .orderBy(sql`${messages.platformCreatedAt} desc`)
      .limit(1);
    const [told] = await tx
      .select({ text: messages.text })
      .from(messages)
      .where(
        and(
          here,
          sql`${messages.author} <> 'fan'`,
          sql`${messages.platformCreatedAt} > ${at}`,
          sql`${messages.text} <> ''`,
        ),
      )
      .orderBy(messages.platformCreatedAt)
      .limit(1);
    stories.push({
      questionId: row.questionId,
      askedBy: row.askedByName,
      askedAt: row.createdAt.toISOString(),
      fanSaid: fan?.text ?? null,
      toldSince: told?.text ?? null,
      saidAt: row.saidAt?.toISOString() ?? null,
    });
  }
  return stories;
}

/** Her team's side (`withTenantMember`): the route has checked who reads her, as for her chatter sheet. */
export function createDrizzleTeamQuestionStore(
  db: Database,
  away: AwayRead,
  sheetLines: SheetLines,
): TeamQuestionStore {
  return {
    read: async (creatorId, userId, conversationId, now) => {
      const isAway = await away(creatorId, now);
      return withTenantMember(db, creatorId, userId, async (tx) => {
        const rules = await rulesOf(tx, creatorId);
        const rows = await liveRows(tx, creatorId, now);
        const settled = rows.filter((row) => row.state !== 'waiting' && !isHeld(row)).map((row) => row.id);
        const unsaid = await tx
          .select({ questionId: asks.questionId, conversationId: asks.conversationId })
          .from(asks)
          .where(
            and(
              eq(asks.creatorId, creatorId),
              sql`${asks.saidAt} is null`,
              sql`${asks.conversationId} is not null`,
            ),
          );
        const full =
          rules.dailyMax !== null &&
          settledToday(rows, rules.her, now) + rows.filter((row) => row.state === 'waiting').length >=
            rules.dailyMax;
        const next = full ? tomorrowsFirst(rules.her, now) : nextMoment(rules.her, now);
        return {
          creatorId,
          open: rules.dailyMax !== null,
          nextReadAt: next?.toISOString() ?? null,
          waitingPhrases: [...rules.waitingPhrases],
          questions: teamViews(rows, rules, isAway, userId, now),
          answeredFor: [
            ...new Set(
              unsaid.filter((ask) => settled.includes(ask.questionId)).map((ask) => ask.conversationId),
            ),
          ].map((id) => ConversationIdSchema.parse(id)),
          stories:
            conversationId === null
              ? []
              : await storiesOf(tx, creatorId, conversationId, new Set(rows.map((row) => row.id))),
        };
      });
    },

    ask: async (creatorId, userId, body, now) => {
      const isAway = await away(creatorId, now);
      // She reads « ce que dit ta fiche » under his question: only what her sheet does say, never his browser's word.
      const sheetSays =
        body.sheetSays !== undefined && (await sheetLines(creatorId, now)).includes(body.sheetSays)
          ? body.sheetSays
          : null;
      return withTenantMember(db, creatorId, userId, async (tx) => {
        const rules = await rulesOf(tx, creatorId);
        if (rules.dailyMax === null) throw new QuestionsNotOpen();
        if (body.conversationId !== null) {
          const [conversation] = await tx
            .select({ id: schema.conversations.id })
            .from(schema.conversations)
            .where(
              and(
                eq(schema.conversations.id, body.conversationId),
                eq(schema.conversations.creatorId, creatorId),
              ),
            );
          if (conversation === undefined) throw new QuestionNotFound();
        }
        const subject = questionSubject(body.question);
        await endPastWeek(tx, creatorId, subject, now);
        const before = await liveRows(tx, creatorId, now);
        if (before.some((row) => row.state === 'refused' && underClosed(body.question, row.question)))
          throw new SubjectClosed();
        const askedByName = await nameOf(tx, userId);
        // Two chatters at once, or the same tap twice: the live subject is unique, the second one joins the first.
        await tx
          .insert(questions)
          .values({
            id: body.id,
            creatorId,
            subject,
            question: body.question,
            askedBy: userId,
            askedByName,
            createdAt: now,
            sheetSays,
            updatedAt: now,
          })
          .onConflictDoNothing();
        const rows = await liveRows(tx, creatorId, now);
        const asked = rows.find((row) => row.id === body.id) ?? rows.find((row) => row.subject === subject);
        if (asked === undefined) throw new QuestionMoved();
        if (asked.state === 'refused') throw new SubjectClosed();
        // Answered already: he has it under the eyes, nothing to tell this fan later.
        if (asked.state === 'waiting' || isHeld(asked))
          await tx
            .insert(asks)
            .values({
              id: randomUUID(),
              questionId: asked.id,
              conversationId: body.conversationId,
              creatorId,
              askedBy: userId,
              askedByName,
              createdAt: now,
            })
            .onConflictDoNothing();
        const view = teamViews(await liveRows(tx, creatorId, now), rules, isAway, userId, now).find(
          (one) => one.id === asked.id,
        );
        if (view === undefined) throw new QuestionMoved();
        return view;
      });
    },

    mine: async (creatorId, userId, reads, now) => {
      const isAway = await away(creatorId, now);
      return withTenantMember(db, creatorId, userId, async (tx) => {
        const [creator] = await tx
          .select({ name: schema.creators.displayName })
          .from(schema.creators)
          .where(eq(schema.creators.id, creatorId));
        const live = await liveRows(tx, creatorId, now);
        const views = new Map(
          teamViews(live, await rulesOf(tx, creatorId), isAway, userId, now).map((view) => [view.id, view]),
        );
        const rows = await tx
          .select({
            questionId: asks.questionId,
            askedAt: asks.createdAt,
            conversationId: asks.conversationId,
            fanName: schema.fans.displayName,
          })
          .from(asks)
          .leftJoin(schema.conversations, eq(schema.conversations.id, asks.conversationId))
          .leftJoin(schema.fans, eq(schema.fans.id, schema.conversations.fanId))
          .where(and(eq(asks.creatorId, creatorId), eq(asks.askedBy, userId), sql`${asks.saidAt} is null`))
          .orderBy(asks.createdAt);
        const lines = rows.flatMap((row): MyQuestion[] => {
          const view = views.get(row.questionId);
          if (view === undefined || (!reads && view.state !== 'waiting')) return [];
          return [
            {
              id: view.id,
              question: view.question,
              state: view.state,
              answer: view.answer,
              audience: view.audience,
              askedAt: row.askedAt.toISOString(),
              answeredAt: view.answeredAt,
              readAt: view.readAt,
              fan:
                !reads || row.conversationId === null
                  ? null
                  : {
                      conversationId: ConversationIdSchema.parse(row.conversationId),
                      name: row.fanName ?? 'Un fan',
                    },
            },
          ];
        });
        // What arrived first, the latest on top; then what waits, in the order he asked.
        const arrived = lines
          .filter((line) => line.state !== 'waiting')
          .sort((a, b) => (b.answeredAt ?? '').localeCompare(a.answeredAt ?? ''));
        return {
          creatorId,
          creatorName: creator?.name ?? '',
          reads,
          questions: [...arrived, ...lines.filter((line) => line.state === 'waiting')],
        };
      });
    },

    withdraw: (creatorId, userId, id, now) =>
      withTenantMember(db, creatorId, userId, async (tx) => {
        const [row] = await tx
          .select({ state: questions.state, askedBy: questions.askedBy })
          .from(questions)
          .where(and(eq(questions.id, id), eq(questions.creatorId, creatorId)));
        if (row === undefined) throw new QuestionNotFound();
        if (row.state === 'withdrawn') return;
        const others = await tx
          .select({ by: asks.askedBy })
          .from(asks)
          .where(and(eq(asks.questionId, id), sql`${asks.askedBy} <> ${userId}`));
        // Somebody else waits for it too: it is no longer his alone to take back.
        if (row.askedBy !== userId || row.state !== 'waiting' || others.length > 0) throw new QuestionMoved();
        const written = await tx
          .update(questions)
          .set({ state: 'withdrawn', updatedAt: now })
          .where(and(eq(questions.id, id), eq(questions.state, 'waiting')))
          .returning({ id: questions.id });
        if (written.length === 0) throw new QuestionMoved();
      }),

    said: (creatorId, userId, id, conversationId, now) =>
      withTenantMember(db, creatorId, userId, async (tx) => {
        const where = and(
          eq(asks.questionId, id),
          // Asked for no fan in particular: his own line, that nobody else closes.
          conversationId === null
            ? and(sql`${asks.conversationId} is null`, eq(asks.askedBy, userId))
            : eq(asks.conversationId, conversationId),
          eq(asks.creatorId, creatorId),
        );
        const [row] = await tx.select({ saidAt: asks.saidAt }).from(asks).where(where);
        if (row === undefined) throw new QuestionNotFound();
        if (row.saidAt !== null) return;
        await tx
          .update(asks)
          .set({ saidAt: now, saidBy: userId })
          .where(and(where, sql`${asks.saidAt} is null`));
      }),

    used: (creatorId, userId, id, useId) =>
      withTenantMember(db, creatorId, userId, async (tx) => {
        const [row] = await tx
          .select({ state: questions.state, correctsSheet: questions.correctsSheet })
          .from(questions)
          .where(and(eq(questions.id, id), eq(questions.creatorId, creatorId)));
        if (row?.state !== 'answered' || row.correctsSheet) throw new QuestionNotFound();
        await tx
          .insert(uses)
          .values({ id: useId, creatorId, questionId: id, usedBy: userId })
          .onConflictDoNothing({ target: uses.id });
      }),
  };
}
