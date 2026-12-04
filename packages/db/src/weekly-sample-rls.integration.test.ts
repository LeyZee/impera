import {
  ConversationIdSchema,
  CreatorIdSchema,
  newId,
  PlatformAccountIdSchema,
  TeamMemberIdSchema,
  UserIdSchema,
} from '@impera/contracts';
import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';

import { withAdmin, withMember } from './client';
import * as s from './schema';
import { createTestDb, type TestDb } from './test/test-db';

/** The Postgres message behind a failed query (Drizzle wraps it as `cause`). */
async function failure(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
  } catch (error) {
    const cause = error instanceof Error && error.cause instanceof Error ? error.cause : error;
    return cause instanceof Error ? cause.message : String(cause);
  }
  return 'no error';
}

/** Invented people, creators, conversations and points only (ADR 0010). */
describe('the week’s sample (ADR 0170 § 33): the owner’s go before the chatter reads', () => {
  let test: TestDb;
  const owner = newId(UserIdSchema);
  const manager = newId(UserIdSchema);
  const chatterA = newId(UserIdSchema);
  const chatterB = newId(UserIdSchema);
  const memberOf = new Map<string, string>();
  const nora = newId(CreatorIdSchema);
  const account = newId(PlatformAccountIdSchema);
  const conversation = newId(ConversationIdSchema);
  let sampleId = '';
  let keptPoint = '';
  let removedPoint = '';

  const member = (userId: string): string => {
    const memberId = memberOf.get(userId);
    if (memberId === undefined) throw new Error('no member');
    return memberId;
  };
  const as = <T>(by: string, run: Parameters<typeof withMember<T>>[2]): Promise<T> =>
    withMember(test.app.db, by, run);

  beforeAll(async () => {
    test = await createTestDb(inject('pgSuperuserUrl'));
    await withAdmin(test.admin.db, async (tx) => {
      await tx.insert(s.creators).values({
        id: nora,
        nameKey: nora,
        displayName: 'Créatrice Nora',
        timezone: 'Europe/Paris',
      });
      await tx
        .insert(s.platformAccounts)
        .values({ id: account, creatorId: nora, platform: 'reveal', handle: 'nora' });
      const fanId = crypto.randomUUID();
      await tx.insert(s.fans).values({
        id: fanId,
        creatorId: nora,
        platformAccountId: account,
        platformFanId: 'fan-invente',
        displayName: 'Fan inventé',
      });
      await tx.insert(s.conversations).values({
        id: conversation,
        creatorId: nora,
        platformAccountId: account,
        fanId,
        platformConversationId: 'conv-inventee',
        mode: 'copilot',
      });
      const people = [
        [owner, 'owner', null],
        [manager, 'operator', 'manager'],
        [chatterA, 'operator', 'chatter'],
        [chatterB, 'operator', 'chatter'],
      ] as const;
      for (const [userId, role, teamRole] of people) {
        await tx.insert(s.user).values({
          id: userId,
          name: `Compte ${role}`,
          email: `${userId}@example.test`,
          role,
          creatorIds: role === 'owner' ? [] : [nora],
        });
        if (teamRole === null) continue;
        const memberId = newId(TeamMemberIdSchema);
        memberOf.set(userId, memberId);
        await tx.insert(s.teamMembers).values({
          id: memberId,
          userId,
          teamRole,
          firstName: 'Prénom',
          lastName: 'Inventé',
          displayName: `Membre ${teamRole}`,
          country: 'BJ',
          timeZone: 'Africa/Porto-Novo',
          joinedOn: '2026-10-01',
        });
      }
    });
    // The worker's draw and the agent's points, written with the service connection as the job does.
    await withAdmin(test.service.db, async (tx) => {
      const [head] = await tx
        .insert(s.chatterWeeklySamples)
        .values({
          creatorId: nora,
          memberId: member(chatterA),
          weekStart: '2026-11-30',
          seed: 'graine-inventee',
        })
        .returning({ id: s.chatterWeeklySamples.id });
      if (head === undefined) throw new Error('no sample');
      sampleId = head.id;
      await tx
        .insert(s.chatterSampleConversations)
        .values({ sampleId, conversationId: conversation, position: 0, memberMessages: 12 });
      const points = await tx
        .insert(s.chatterSamplePoints)
        .values(
          (['good', 'bad'] as const).map((kind, position) => ({
            sampleId,
            conversationId: conversation,
            position,
            kind,
            title: `Point inventé ${kind}`,
            felt: 'Ce que le fan inventé a ressenti',
            messageIds: [crypto.randomUUID()],
          })),
        )
        .returning({ id: s.chatterSamplePoints.id });
      keptPoint = points[0]?.id ?? '';
      removedPoint = points[1]?.id ?? '';
    });
  });

  afterAll(async () => {
    await test.close();
  });

  it('a pending sample is the owner’s alone: neither its chatter nor a manager reads it', async () => {
    expect(await as(owner, (tx) => tx.select().from(s.chatterWeeklySamples))).toHaveLength(1);
    expect(await as(owner, (tx) => tx.select().from(s.chatterSamplePoints))).toHaveLength(2);
    for (const reader of [chatterA, chatterB, manager]) {
      expect(await as(reader, (tx) => tx.select().from(s.chatterWeeklySamples))).toHaveLength(0);
      expect(await as(reader, (tx) => tx.select().from(s.chatterSampleConversations))).toHaveLength(0);
      expect(await as(reader, (tx) => tx.select().from(s.chatterSamplePoints))).toHaveLength(0);
    }
  });

  it('the app never writes a sample nor a point, and the worker never changes one', async () => {
    expect(
      await failure(
        as(owner, (tx) =>
          tx
            .insert(s.chatterWeeklySamples)
            .values({ creatorId: nora, memberId: member(chatterB), weekStart: '2026-11-30', seed: 'x' }),
        ),
      ),
    ).toMatch(/permission denied/u);
    expect(
      await failure(
        withAdmin(test.service.db, (tx) =>
          tx
            .update(s.chatterSamplePoints)
            .set({ title: 'Autre' })
            .where(eq(s.chatterSamplePoints.id, keptPoint)),
        ),
      ),
    ).toMatch(/permission denied/u);
    expect(
      await failure(
        withAdmin(test.admin.db, (tx) =>
          tx.delete(s.chatterSamplePoints).where(eq(s.chatterSamplePoints.id, keptPoint)),
        ),
      ),
    ).not.toBe('no error');
  });

  it('only the owner removes a point, and only while the sample waits; the reason stays his', async () => {
    expect(
      await failure(
        as(manager, (tx) =>
          tx.insert(s.chatterSampleRemovals).values({ pointId: removedPoint, sampleId, removedBy: manager }),
        ),
      ),
    ).toMatch(/row-level security/u);
    await as(owner, async (tx) => {
      await tx.insert(s.chatterSampleRemovals).values({ pointId: removedPoint, sampleId, removedBy: owner });
      await tx
        .insert(s.chatterSampleRemovalReasons)
        .values({ pointId: removedPoint, reason: 'Une vraie moquerie, elle avait le droit' });
    });
    expect(await as(owner, (tx) => tx.select().from(s.chatterSampleRemovalReasons))).toHaveLength(1);
  });

  it('a chatter never validates, and the owner validates once, in his own name', async () => {
    const approve = (by: string, approvedBy = by) =>
      as(by, (tx) =>
        tx
          .update(s.chatterWeeklySamples)
          .set({ status: 'approved', approvedBy, approvedAt: sql`now()` })
          .where(eq(s.chatterWeeklySamples.id, sampleId))
          .returning({ id: s.chatterWeeklySamples.id }),
      );
    expect(await approve(chatterA)).toHaveLength(0);
    expect(await failure(approve(owner, manager))).toMatch(/row-level security/u);
    expect(await approve(owner)).toHaveLength(1);
    expect(await approve(owner)).toHaveLength(0);
  });

  it('once validated, its chatter reads it without the removed point nor any reason; no one else does', async () => {
    expect(await as(chatterA, (tx) => tx.select().from(s.chatterWeeklySamples))).toHaveLength(1);
    expect(await as(chatterA, (tx) => tx.select().from(s.chatterSampleConversations))).toHaveLength(1);
    const points = await as(chatterA, (tx) => tx.select().from(s.chatterSamplePoints));
    expect(points.map((p) => p.id)).toEqual([keptPoint]);
    expect(await as(chatterA, (tx) => tx.select().from(s.chatterSampleRemovalReasons))).toHaveLength(0);
    for (const reader of [chatterB, manager]) {
      expect(await as(reader, (tx) => tx.select().from(s.chatterWeeklySamples))).toHaveLength(0);
      expect(await as(reader, (tx) => tx.select().from(s.chatterSamplePoints))).toHaveLength(0);
    }
  });

  it('the draw’s numbers are the owner’s to enter, read by the worker, by no one else (rule 8 bis)', async () => {
    // Invented numbers, never the agency's.
    const numbers = { size: 4, sizeFew: 2, minMessages: 7 };
    for (const by of [manager, chatterA]) {
      expect(
        await failure(
          as(by, (tx) => tx.insert(s.chatterSampleSettings).values({ ...numbers, updatedBy: by })),
        ),
      ).toMatch(/row-level security/u);
    }
    await as(owner, (tx) => tx.insert(s.chatterSampleSettings).values({ ...numbers, updatedBy: owner }));
    expect(
      await failure(
        as(owner, (tx) =>
          tx
            .insert(s.chatterSampleSettings)
            .values({ size: 2, sizeFew: 3, minMessages: 1, updatedBy: owner }),
        ),
      ),
    ).not.toBe('no error');
    for (const by of [manager, chatterA]) {
      expect(await as(by, (tx) => tx.select().from(s.chatterSampleSettings))).toHaveLength(0);
    }
    const read = await withAdmin(test.service.db, (tx) => tx.select().from(s.chatterSampleSettings));
    expect(read.map((r) => r.size)).toEqual([4]);
    expect(
      await failure(withAdmin(test.service.db, (tx) => tx.update(s.chatterSampleSettings).set({ size: 3 }))),
    ).toMatch(/permission denied/u);
  });

  it('a validated sample keeps its removals: nothing is put back nor removed after the go', async () => {
    const restored = await as(owner, (tx) =>
      tx
        .delete(s.chatterSampleRemovals)
        .where(eq(s.chatterSampleRemovals.pointId, removedPoint))
        .returning({ id: s.chatterSampleRemovals.pointId }),
    );
    expect(restored).toHaveLength(0);
    expect(
      await failure(
        as(owner, (tx) =>
          tx.insert(s.chatterSampleRemovals).values({ pointId: keptPoint, sampleId, removedBy: owner }),
        ),
      ),
    ).toMatch(/row-level security/u);
  });
});
