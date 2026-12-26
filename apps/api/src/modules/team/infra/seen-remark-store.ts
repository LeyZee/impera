import {
  CreatorIdSchema,
  CurrencySchema,
  FanIdSchema,
  FaultCodeSchema,
  FaultLevelSchema,
  MessageIdSchema,
  PlatformAccountIdSchema,
  RuleRefSchema,
  SEEN_FAULT_CODES,
  SeenFaultCodeSchema,
  ShiftIdSchema,
  TeamMemberIdSchema,
  type CreatorId,
  type SaveFaultBody,
  type SeenFaultCode,
  type UserId,
} from '@impera/contracts';
import {
  and,
  eq,
  inArray,
  schema,
  sql,
  withMember,
  withTenantMember,
  type Database,
  type Transaction,
} from '@impera/db';

import type { SeenRemarkStore } from '../application/seen-remarks';
import { senderOf } from '../domain/message-sender';
import type { ReviewOffer, ShiftRemark, ShiftRemarkSource } from '../domain/ports';
import { seenRemarks, type SeenRemark } from '../domain/seen-remarks';

import { targetOf } from './sender-label-store';

const { chatterFaultLevels, chatterRemarks, conversations, fans, senderLabelLinks, shifts, teamMembers } =
  schema;

/** What a well-done point says: the fact alone, no word of the method. */
const BOUGHT = 'Il a acheté ce que tu lui as proposé.';
const WELL_DONE_RULE = RuleRefSchema.parse('rule.offer_bought');

/** The conversations where a person sent an offer since a date, in the caller's transaction (`conversations`'). */
export type ReviewOffers = (tx: Transaction, since: Date) => Promise<readonly ReviewOffer[]>;

interface Window {
  readonly since: Date;
  readonly now: Date;
}

async function savedFaults(tx: Transaction): Promise<ReadonlyMap<SeenFaultCode, SaveFaultBody>> {
  const rows = await tx
    .select()
    .from(chatterFaultLevels)
    .where(inArray(chatterFaultLevels.faultCode, [...SEEN_FAULT_CODES]));
  return new Map(
    rows.map((row) => [
      SeenFaultCodeSchema.parse(row.faultCode),
      {
        level: FaultLevelSchema.parse(row.level),
        label: row.label,
        fanFeeling: row.fanFeeling,
        alternative: row.alternative,
      },
    ]),
  );
}

/** What the code sees of the creator entered, in the owner's transaction: his links are read by him alone. */
async function seenIn(
  tx: Transaction,
  offers: ReviewOffers,
  creatorId: CreatorId,
  window: Window,
): Promise<readonly SeenRemark[]> {
  const ended = await tx
    .select()
    .from(shifts)
    .where(
      and(
        eq(shifts.creatorId, creatorId),
        sql`${shifts.cancelledAt} is null`,
        sql`${shifts.endsAt} >= ${window.since.toISOString()}::timestamptz`,
        // A shift under way is not judged: what he sent may still be bought.
        sql`${shifts.endsAt} <= ${window.now.toISOString()}::timestamptz`,
      ),
    );
  const [first] = [...ended].sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
  if (first === undefined) return [];
  const read = await offers(tx, first.startsAt);
  const names = [...new Set(read.flatMap((one) => (one.senderLabel === null ? [] : [one.senderLabel])))];
  const links =
    names.length === 0
      ? []
      : await tx.select().from(senderLabelLinks).where(inArray(senderLabelLinks.senderLabel, names));
  return seenRemarks(
    read.map((one) => ({
      id: one.id,
      conversationId: one.conversationId,
      platformAccountId: one.platformAccountId,
      at: one.at,
      sender: senderOf(
        one,
        links
          .filter((link) => link.platform === one.platform && link.senderLabel === one.senderLabel)
          .map(targetOf),
      ),
      priceMinor: one.priceMinor,
      currency: one.currency,
      isPaid: one.isPaid,
      mediaRefs: one.mediaRefs,
      maybeMass: one.maybeMass,
    })),
    ended.map((shift) => ({
      id: ShiftIdSchema.parse(shift.id),
      memberId: TeamMemberIdSchema.parse(shift.memberId),
      platformAccountId: PlatformAccountIdSchema.parse(shift.platformAccountId),
      startsAt: shift.startsAt,
      endsAt: shift.endsAt,
    })),
  );
}

/**
 * What the code sees of the shifts, on the owner's side (migration 0338): computed in his own transaction, under the
 * creator's tenant, and kept once he decided. No service role: the policies refuse anyone else, the store only asks.
 */
export function createDrizzleSeenRemarkStore(db: Database, offers: ReviewOffers): SeenRemarkStore {
  return {
    async faults(userId) {
      return withMember(db, userId, async (tx, scope) => (scope === 'owner' ? savedFaults(tx) : null));
    },

    async saveFault(userId, faultCode, body) {
      return withMember(db, userId, async (tx, scope) => {
        if (scope !== 'owner') return 'forbidden';
        const row = { ...body, alternative: [...body.alternative], updatedBy: userId };
        await tx
          .insert(chatterFaultLevels)
          .values({ faultCode, ...row })
          .onConflictDoUpdate({
            target: chatterFaultLevels.faultCode,
            set: { ...row, updatedAt: sql`now()` },
          });
        return 'saved';
      });
    },

    async pending(userId, creatorId, window) {
      return withTenantMember(db, creatorId, userId, async (tx, scope) => {
        if (scope !== 'owner') return null;
        const seen = await seenIn(tx, offers, creatorId, window);
        if (seen.length === 0) return [];
        const decided = new Set(
          (
            await tx
              .select({ id: chatterRemarks.id })
              .from(chatterRemarks)
              .where(
                inArray(
                  chatterRemarks.id,
                  seen.map((one) => one.id),
                ),
              )
          ).map((row) => row.id),
        );
        const people = await tx
          .select({ id: teamMembers.id, name: teamMembers.displayName })
          .from(teamMembers)
          .where(inArray(teamMembers.id, [...new Set(seen.map((one) => one.memberId))]));
        const nameOf = new Map(people.map((one) => [one.id, one.name]));
        const threads = await tx
          .select({ id: conversations.id, name: fans.displayName })
          .from(conversations)
          .innerJoin(fans, eq(fans.id, conversations.fanId))
          .where(inArray(conversations.id, [...new Set(seen.map((one) => one.conversationId))]));
        const fanOf = new Map(threads.map((one) => [one.id, one.name]));
        return seen
          .filter((one) => !decided.has(one.id))
          .map((one) => ({
            ...one,
            memberName: nameOf.get(one.memberId) ?? 'Un membre',
            fanName: fanOf.get(one.conversationId) ?? 'Un fan',
          }));
      });
    },

    async decide(userId, body, window) {
      const creatorId = body.creatorId;
      return withTenantMember(db, creatorId, userId, async (tx, scope) => {
        if (scope !== 'owner') return 'forbidden';
        const [kept] = await tx
          .select({ id: chatterRemarks.id })
          .from(chatterRemarks)
          .where(and(eq(chatterRemarks.id, body.remarkId), eq(chatterRemarks.creatorId, creatorId)));
        if (kept !== undefined) return 'decided';
        const remark = (await seenIn(tx, offers, creatorId, window)).find((one) => one.id === body.remarkId);
        if (remark === undefined) return 'not_found';
        const unsaved = remark.faultCode !== null && !(await savedFaults(tx)).has(remark.faultCode);
        if (unsaved && body.decision === 'sent') return 'fault_unsaved';
        await tx
          .insert(chatterRemarks)
          .values({
            id: remark.id,
            creatorId,
            memberId: remark.memberId,
            shiftId: remark.shiftId,
            conversationId: remark.conversationId,
            kind: remark.kind,
            faultCode: unsaved ? null : remark.faultCode,
            messageIds: [...remark.messageIds],
            occurredAt: remark.occurredAt,
            earnedMinor: remark.earned?.minor ?? null,
            currency: remark.earned?.currency ?? null,
            decision: body.decision,
            decidedBy: userId,
          })
          .onConflictDoNothing();
        return 'decided';
      });
    },
  };
}

/**
 * The remarks a review reads (ADR 0170 §§ 12 and 29): the ones the owner sent, under the reader's own policies, so a
 * chatter only ever gets his. A withdrawn one is no remark at all, for the owner either.
 */
export function createSentRemarkSource(db: Database): ShiftRemarkSource {
  const read = (
    userId: UserId,
    creatorId: CreatorId,
    where: ReturnType<typeof and>,
  ): Promise<ShiftRemark[]> =>
    withTenantMember(db, creatorId, userId, async (tx) => {
      const rows = await tx
        .select({
          remark: chatterRemarks,
          fanId: conversations.fanId,
          fanFeeling: chatterFaultLevels.fanFeeling,
          alternative: chatterFaultLevels.alternative,
        })
        .from(chatterRemarks)
        .innerJoin(conversations, eq(conversations.id, chatterRemarks.conversationId))
        .leftJoin(chatterFaultLevels, eq(chatterFaultLevels.faultCode, chatterRemarks.faultCode))
        .where(and(eq(chatterRemarks.creatorId, creatorId), eq(chatterRemarks.decision, 'sent'), where))
        .orderBy(chatterRemarks.occurredAt);
      return rows.map(({ remark, fanId, fanFeeling, alternative }): ShiftRemark => {
        const code = remark.faultCode === null ? null : FaultCodeSchema.parse(remark.faultCode);
        return {
          id: remark.id,
          kind: code === null ? 'well_done' : 'fault',
          creatorId: CreatorIdSchema.parse(remark.creatorId),
          shiftId: ShiftIdSchema.parse(remark.shiftId),
          chatterId: TeamMemberIdSchema.parse(remark.memberId),
          fanId: FanIdSchema.parse(fanId),
          faultCode: code,
          messageIds: remark.messageIds.map((id) => MessageIdSchema.parse(id)),
          occurredAt: remark.occurredAt,
          fanFeeling: code === null ? BOUGHT : (fanFeeling ?? ''),
          missedMinor: null,
          missedSource: null,
          earnedMinor: remark.earnedMinor,
          currency: remark.currency === null ? null : CurrencySchema.parse(remark.currency),
          alternative: alternative ?? [],
          ruleRef: code === null ? WELL_DONE_RULE : RuleRefSchema.parse(code.replace(/^fault\./u, 'rule.')),
          author: 'member',
        };
      });
    });
  return {
    remarksFor: ({ userId, creatorId, shiftId }) =>
      read(userId, creatorId, eq(chatterRemarks.shiftId, shiftId)),
    remarksOfChatter: ({ userId, creatorId, chatterId, since }) =>
      read(
        userId,
        creatorId,
        and(
          eq(chatterRemarks.memberId, chatterId),
          sql`${chatterRemarks.occurredAt} >= ${since.toISOString()}::timestamptz`,
        ),
      ),
    remark: async ({ userId, creatorId, remarkId }) =>
      (await read(userId, creatorId, eq(chatterRemarks.id, remarkId)))[0] ?? null,
  };
}
