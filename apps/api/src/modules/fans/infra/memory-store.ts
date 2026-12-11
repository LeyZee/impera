import { randomUUID } from 'node:crypto';

import { ConversationIdSchema, FanThreadKindSchema, MessageIdSchema } from '@impera/contracts';
import { and, eq, inArray, schema, sql, withTenant, type Database } from '@impera/db';

import type { MemoryStore } from '../domain/memories';

export function createDrizzleMemoryStore(db: Database): MemoryStore {
  const m = schema.fanMemories;
  const t = schema.fanThreads;
  return {
    lastThrough: (creatorId, conversationId) =>
      withTenant(db, creatorId, async (tx) => {
        const [row] = await tx
          .select({ through: m.throughMessageId })
          .from(m)
          .where(and(eq(m.creatorId, creatorId), eq(m.conversationId, conversationId)))
          .orderBy(sql`${m.endedAt} desc, ${m.createdAt} desc`)
          .limit(1);
        return row === undefined ? null : MessageIdSchema.parse(row.through);
      }),

    recent: (creatorId, fanId, limit) =>
      withTenant(db, creatorId, async (tx) => {
        const rows = await tx
          .select()
          .from(m)
          .where(and(eq(m.creatorId, creatorId), eq(m.fanId, fanId)))
          .orderBy(sql`${m.endedAt} desc, ${m.createdAt} desc`)
          .limit(limit);
        return rows.map((row) => ({
          id: row.id,
          conversationId: ConversationIdSchema.parse(row.conversationId),
          throughMessageId: MessageIdSchema.parse(row.throughMessageId),
          startedAt: row.startedAt,
          endedAt: row.endedAt,
          summary: row.summary,
          tone: row.tone,
          keywords: row.keywords,
        }));
      }),

    openThreads: (creatorId, fanId, now) =>
      withTenant(db, creatorId, async (tx) => {
        const rows = await tx
          .select()
          .from(t)
          .where(
            and(
              eq(t.creatorId, creatorId),
              eq(t.fanId, fanId),
              sql`${t.closedAt} is null`,
              sql`${t.expiresAt} > ${now.toISOString()}::timestamptz`,
            ),
          )
          .orderBy(sql`${t.createdAt} desc`);
        return rows.map((row) => ({
          id: row.id,
          kind: FanThreadKindSchema.parse(row.kind),
          text: row.text,
          dueOn: row.dueOn,
          expiresAt: row.expiresAt,
          createdAt: row.createdAt,
        }));
      }),

    keep: (creatorId, fanId, memory, at) =>
      withTenant(db, creatorId, async (tx) => {
        const id = randomUUID();
        const [written] = await tx
          .insert(m)
          .values({
            id,
            creatorId,
            fanId,
            conversationId: memory.conversationId,
            fromMessageId: memory.fromMessageId,
            throughMessageId: memory.throughMessageId,
            startedAt: memory.startedAt,
            endedAt: memory.endedAt,
            summary: memory.summary,
            tone: memory.tone,
            keywords: [...memory.keywords],
            promptHash: memory.promptHash,
          })
          .onConflictDoNothing({ target: [m.conversationId, m.throughMessageId] })
          .returning({ id: m.id });
        if (written === undefined) return null;
        if (memory.threads.length > 0)
          await tx.insert(t).values(
            memory.threads.map((thread) => ({
              id: randomUUID(),
              creatorId,
              fanId,
              memoryId: id,
              sourceMessageId: thread.sourceMessageId,
              kind: thread.kind,
              text: thread.text,
              dueOn: thread.dueOn,
              expiresAt: thread.expiresAt,
            })),
          );
        // Only an open thread of his is closed, whatever ids the memory names.
        if (memory.closes.length > 0)
          await tx
            .update(t)
            .set({ closedAt: at, closedByMemoryId: id })
            .where(
              and(
                eq(t.creatorId, creatorId),
                eq(t.fanId, fanId),
                inArray(t.id, [...memory.closes]),
                sql`${t.closedAt} is null`,
              ),
            );
        return { id };
      }),
  };
}
