import {
  ConversationIdSchema,
  CreatorIdSchema,
  MessageIdSchema,
  SamplePointIdSchema,
  TeamMemberIdSchema,
  WeeklySampleIdSchema,
  type UserId,
  type WeeklySampleId,
} from '@impera/contracts';
import {
  and,
  eq,
  inArray,
  schema,
  sql,
  withAdmin,
  withMember,
  type Database,
  type Transaction,
} from '@impera/db';
import { z } from 'zod';

import type { StoredSample, StoredSamplePoint, WeeklySampleStore } from '../application/weekly-sample';

const {
  chatterSampleConversations,
  chatterSampleSettings,
  chatterSamplePoints,
  chatterSampleRemovalReasons,
  chatterSampleRemovals,
  chatterWeeklySamples,
  teamMembers,
} = schema;

const StatusSchema = z.enum(['pending', 'approved']);
const KindSchema = z.enum(['good', 'bad']);

/** No newer sample of the same chatter and creator: an older pending one has expired (ADR 0170 § 33). */
const isNewest = sql`not exists (select 1 from chatter_weekly_samples n where n.creator_id = ${chatterWeeklySamples.creatorId} and n.member_id = ${chatterWeeklySamples.memberId} and n.week_start > ${chatterWeeklySamples.weekStart})`;

/** The samples' conversations, points and removals, as the session's policies let it read them. */
async function hydrate(
  tx: Transaction,
  heads: readonly {
    id: string;
    creatorId: string;
    memberId: string;
    memberName: string;
    weekStart: string;
    status: string;
  }[],
  withReasons: boolean,
): Promise<StoredSample[]> {
  if (heads.length === 0) return [];
  const ids = heads.map((h) => h.id);
  const [conversations, points, removals] = await Promise.all([
    tx.select().from(chatterSampleConversations).where(inArray(chatterSampleConversations.sampleId, ids)),
    tx.select().from(chatterSamplePoints).where(inArray(chatterSamplePoints.sampleId, ids)),
    tx
      .select({ pointId: chatterSampleRemovals.pointId, reason: chatterSampleRemovalReasons.reason })
      .from(chatterSampleRemovals)
      .leftJoin(
        chatterSampleRemovalReasons,
        eq(chatterSampleRemovalReasons.pointId, chatterSampleRemovals.pointId),
      )
      .where(inArray(chatterSampleRemovals.sampleId, ids)),
  ]);
  const removed = new Map(removals.map((r) => [r.pointId, withReasons ? r.reason : null]));
  return heads.map((h) => ({
    id: WeeklySampleIdSchema.parse(h.id),
    creatorId: CreatorIdSchema.parse(h.creatorId),
    memberId: TeamMemberIdSchema.parse(h.memberId),
    memberName: h.memberName,
    weekStart: h.weekStart,
    status: StatusSchema.parse(h.status),
    conversations: conversations
      .filter((c) => c.sampleId === h.id)
      .map((c) => ({
        conversationId: ConversationIdSchema.parse(c.conversationId),
        position: c.position,
        memberMessages: c.memberMessages,
        firstAt: c.firstAt,
      })),
    points: points
      .filter((p) => p.sampleId === h.id)
      .map((p): StoredSamplePoint => ({
        id: SamplePointIdSchema.parse(p.id),
        conversationId: ConversationIdSchema.parse(p.conversationId),
        position: p.position,
        kind: KindSchema.parse(p.kind),
        title: p.title,
        felt: p.felt,
        instead: p.instead,
        guilt: p.guilt,
        messageIds: p.messageIds.map((m) => MessageIdSchema.parse(m)),
        catalogRemarkId: p.catalogRemarkId,
        removed: removed.has(p.id) ? { reason: removed.get(p.id) ?? null } : null,
      })),
  }));
}

const HEAD = {
  id: chatterWeeklySamples.id,
  creatorId: chatterWeeklySamples.creatorId,
  memberId: chatterWeeklySamples.memberId,
  memberName: teamMembers.displayName,
  weekStart: chatterWeeklySamples.weekStart,
  status: chatterWeeklySamples.status,
};

const SETTINGS = {
  size: chatterSampleSettings.size,
  sizeFew: chatterSampleSettings.sizeFew,
  minMessages: chatterSampleSettings.minMessages,
};

/** The newest pending sample, the owner's only; its pending status is read under lock. */
async function pendingSample(tx: Transaction, sampleId: WeeklySampleId): Promise<boolean> {
  const [row] = await tx
    .select({ id: chatterWeeklySamples.id })
    .from(chatterWeeklySamples)
    .where(and(eq(chatterWeeklySamples.id, sampleId), eq(chatterWeeklySamples.status, 'pending'), isNewest))
    .for('update');
  return row !== undefined;
}

/**
 * The week's sample (migration 0312). The account's reads and writes go through `withMember`, whose scope the policies
 * read: the owner sees every sample, the chatter his validated ones. The worker writes with the service connection.
 */
export function createDrizzleWeeklySampleStore(db: Database, adminDb: Database): WeeklySampleStore {
  return {
    async queue(userId) {
      return withMember(db, userId, async (tx, scope) => {
        if (scope !== 'owner') return [];
        const heads = await tx
          .select(HEAD)
          .from(chatterWeeklySamples)
          .innerJoin(teamMembers, eq(teamMembers.id, chatterWeeklySamples.memberId))
          .where(and(eq(chatterWeeklySamples.status, 'pending'), isNewest))
          .orderBy(chatterWeeklySamples.weekStart, teamMembers.displayName);
        return hydrate(tx, heads, true);
      });
    },

    async mine(userId: UserId) {
      return withMember(db, userId, async (tx) => {
        const heads = await tx
          .selectDistinctOn([chatterWeeklySamples.creatorId], HEAD)
          .from(chatterWeeklySamples)
          .innerJoin(teamMembers, eq(teamMembers.id, chatterWeeklySamples.memberId))
          .where(and(eq(chatterWeeklySamples.status, 'approved'), eq(teamMembers.userId, userId)))
          .orderBy(chatterWeeklySamples.creatorId, sql`${chatterWeeklySamples.weekStart} desc`);
        return hydrate(tx, heads, false);
      });
    },

    async removePoint(userId, sampleId, pointId, reason) {
      return withMember(db, userId, async (tx, scope) => {
        if (scope !== 'owner' || !(await pendingSample(tx, sampleId))) return 'sample_not_found';
        const [point] = await tx
          .select({ id: chatterSamplePoints.id })
          .from(chatterSamplePoints)
          .where(and(eq(chatterSamplePoints.id, pointId), eq(chatterSamplePoints.sampleId, sampleId)));
        if (point === undefined) return 'point_not_found';
        await tx
          .insert(chatterSampleRemovals)
          .values({ pointId, sampleId, removedBy: userId })
          .onConflictDoNothing();
        // A second removal says the newest reason: the old one is replaced, never kept twice.
        await tx.delete(chatterSampleRemovalReasons).where(eq(chatterSampleRemovalReasons.pointId, pointId));
        if (reason !== null) await tx.insert(chatterSampleRemovalReasons).values({ pointId, reason });
        return 'removed';
      });
    },

    async restorePoint(userId, sampleId, pointId) {
      return withMember(db, userId, async (tx, scope) => {
        if (scope !== 'owner' || !(await pendingSample(tx, sampleId))) return 'sample_not_found';
        const [point] = await tx
          .select({ id: chatterSamplePoints.id })
          .from(chatterSamplePoints)
          .where(and(eq(chatterSamplePoints.id, pointId), eq(chatterSamplePoints.sampleId, sampleId)));
        if (point === undefined) return 'point_not_found';
        await tx.delete(chatterSampleRemovalReasons).where(eq(chatterSampleRemovalReasons.pointId, pointId));
        await tx.delete(chatterSampleRemovals).where(eq(chatterSampleRemovals.pointId, pointId));
        return 'restored';
      });
    },

    async approve(userId, sampleId) {
      return withMember(db, userId, async (tx, scope) => {
        if (scope !== 'owner' || !(await pendingSample(tx, sampleId))) return 'not_found';
        await tx
          .update(chatterWeeklySamples)
          .set({ status: 'approved', approvedBy: userId, approvedAt: sql`now()` })
          .where(eq(chatterWeeklySamples.id, sampleId));
        return 'approved';
      });
    },

    async settings(userId) {
      return withMember(db, userId, async (tx, scope) => {
        if (scope !== 'owner') return null;
        const [row] = await tx.select(SETTINGS).from(chatterSampleSettings);
        return row ?? null;
      });
    },

    async saveSettings(userId, settings) {
      return withMember(db, userId, async (tx, scope) => {
        if (scope !== 'owner') return false;
        const values = { ...settings, updatedBy: userId, updatedAt: sql`now()` };
        await tx
          .insert(chatterSampleSettings)
          .values(values)
          .onConflictDoUpdate({ target: chatterSampleSettings.id, set: values });
        return true;
      });
    },

    async drawSettings({ creatorId, memberId, weekStart }) {
      return withAdmin(adminDb, async (tx) => {
        const [kept] = await tx
          .select({ id: chatterWeeklySamples.id })
          .from(chatterWeeklySamples)
          .where(
            and(
              eq(chatterWeeklySamples.creatorId, creatorId),
              eq(chatterWeeklySamples.memberId, memberId),
              eq(chatterWeeklySamples.weekStart, weekStart),
            ),
          );
        if (kept !== undefined) return null;
        const [row] = await tx.select(SETTINGS).from(chatterSampleSettings);
        return row ?? null;
      });
    },

    async saveSample({ creatorId, memberId, weekStart, draw, points }) {
      return withAdmin(adminDb, async (tx) => {
        const [head] = await tx
          .insert(chatterWeeklySamples)
          .values({ creatorId, memberId, weekStart, seed: draw.seed })
          .onConflictDoNothing()
          .returning({ id: chatterWeeklySamples.id });
        if (head === undefined) return false;
        await tx.insert(chatterSampleConversations).values(
          draw.conversations.map((c, position) => ({
            sampleId: head.id,
            conversationId: c.conversationId,
            position,
            memberMessages: c.memberMessages,
            firstAt: c.firstAt,
          })),
        );
        const rows = [...points].flatMap(([conversationId, list]) =>
          list.map((p, position) => ({
            sampleId: head.id,
            conversationId,
            position,
            kind: p.kind,
            title: p.title,
            felt: p.felt,
            instead: [...p.instead],
            guilt: p.guilt,
            messageIds: [...p.messageIds],
            catalogRemarkId: p.catalogRemarkId ?? null,
          })),
        );
        if (rows.length > 0) await tx.insert(chatterSamplePoints).values(rows);
        return true;
      });
    },
  };
}
