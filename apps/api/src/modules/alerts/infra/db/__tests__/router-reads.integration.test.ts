import {
  ConversationIdSchema,
  CreatorIdSchema,
  EventIdSchema,
  FanIdSchema,
  newId,
  PlatformAccountIdSchema,
  TeamMemberIdSchema,
} from '@impera/contracts';
import { schema } from '@impera/db';
import { createTestDb, type TestDb } from '@impera/db/testing';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';

import { createRouterReads } from '../router-reads';

const CONVERSATION = '01900000-0000-7000-8000-000000000020';

describe('the reads of alerts.route (ADR 0150 § 18)', () => {
  let test: TestDb;

  beforeAll(async () => {
    test = await createTestDb(inject('pgSuperuserUrl'));
  });

  afterAll(async () => {
    await test.close();
  });

  it('reads the safety relays apart, and every event of a burst past one page, the newest included', async () => {
    const creatorId = newId(CreatorIdSchema);
    await test.admin.db
      .insert(schema.creators)
      .values({ id: creatorId, nameKey: creatorId, displayName: 'Test', timezone: 'Europe/Paris' });
    const event = (type: string, payload: object) => ({
      id: newId(EventIdSchema),
      creatorId,
      type,
      payload,
      actor: 'test',
      correlationId: 'test',
    });
    // A burst of 1 200 sales in one instant, then the relays: one for safety, one that is not.
    await test.admin.db
      .insert(schema.domainEvents)
      .values(Array.from({ length: 1_200 }, () => event('sale_detected', {})));
    await test.admin.db
      .insert(schema.domainEvents)
      .values([
        event('handoff_requested', { conversationId: CONVERSATION, cause: 'minor' }),
        event('handoff_requested', { conversationId: CONVERSATION, cause: 'guard' }),
      ]);

    const reads = createRouterReads(test.service.db, () => Promise.resolve('Europe/Paris'));
    const since = new Date(Date.now() - 30 * 60_000);
    const safety = await reads.safetyEvents(since);
    expect(safety.map((row) => row.payload)).toEqual([{ conversationId: CONVERSATION, cause: 'minor' }]);

    const all = await reads.events(since);
    expect(all).toHaveLength(1_202);
    expect(new Set(all.map((row) => row.id)).size).toBe(1_202);
    expect(all.filter((row) => row.type === 'handoff_requested')).toHaveLength(2);
  });

  it('gives each manager the creators of his account, so her alerts reach her managers only (relecture Bilan)', async () => {
    const [nora, iris] = [newId(CreatorIdSchema), newId(CreatorIdSchema)];
    await test.admin.db.insert(schema.creators).values([
      { id: nora, nameKey: nora, displayName: 'Nora', timezone: 'Europe/Paris' },
      { id: iris, nameKey: iris, displayName: 'Iris', timezone: 'Europe/Paris' },
    ]);
    const manager = async (key: string, creatorIds: string[], status: 'active' | 'left' = 'active') => {
      await test.admin.db
        .insert(schema.user)
        .values({ id: key, name: key, email: `${key}@example.test`, creatorIds });
      const memberId = newId(TeamMemberIdSchema);
      await test.admin.db.insert(schema.teamMembers).values({
        id: memberId,
        userId: key,
        teamRole: 'manager',
        firstName: 'Inventé',
        lastName: 'Inventé',
        displayName: key,
        country: 'FR',
        timeZone: 'Europe/Paris',
        status,
        joinedOn: '2026-10-01',
        ...(status === 'left' && { leftOn: '2026-11-01' }),
      });
      return memberId;
    };
    const noraManager = await manager('manager-nora', [nora]);
    await manager('manager-iris', [iris]);
    await manager('manager-gone', [nora], 'left');

    const reads = createRouterReads(test.service.db, () => Promise.resolve('Europe/Paris'));
    const managers = await reads.managers();
    expect(managers.map((m) => [m.userId, m.creatorIds])).toEqual(
      expect.arrayContaining([
        ['manager-nora', [nora]],
        ['manager-iris', [iris]],
      ]),
    );
    expect(managers.map((m) => m.userId)).not.toContain('manager-gone');
    // Who sold, by the name the team gives him (recette 27/11, G19); none for an id unknown.
    expect(await reads.memberName(noraManager)).toBe('manager-nora');
    expect(await reads.memberName(newId(TeamMemberIdSchema))).toBeNull();
  });

  it('gives her own creator accounts only, in her time zone, never a member’s (27/11/2026)', async () => {
    const [lina, eva] = [newId(CreatorIdSchema), newId(CreatorIdSchema)];
    await test.admin.db.insert(schema.creators).values([
      { id: lina, nameKey: lina, displayName: 'Lina', timezone: 'America/Montreal' },
      { id: eva, nameKey: eva, displayName: 'Eva', timezone: 'Europe/Paris' },
    ]);
    const account = (key: string, role: 'creator' | 'operator', creatorIds: string[]) =>
      test.admin.db
        .insert(schema.user)
        .values({ id: key, name: key, email: `${key}@example.test`, role, creatorIds });
    await account('lina-herself', 'creator', [lina]);
    await account('lina-operator', 'operator', [lina]);

    const reads = createRouterReads(test.service.db, () => Promise.resolve('Europe/Paris'));
    expect(await reads.creatorAccounts(lina)).toEqual([
      { userId: 'lina-herself', timeZone: 'America/Montreal' },
    ]);
    expect(await reads.creatorAccounts(eva)).toEqual([]);
  });

  it('reads the agency’s alerts apart, and the safety relays no takeover followed (27/11/2026)', async () => {
    const creatorId = newId(CreatorIdSchema);
    await test.admin.db
      .insert(schema.creators)
      .values({ id: creatorId, nameKey: creatorId, displayName: 'Test', timezone: 'Europe/Paris' });
    const [taken, waiting] = ['01900000-0000-7000-8000-000000000031', '01900000-0000-7000-8000-000000000032'];
    const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * 60_000);
    const event = (type: string, payload: object, createdAt: Date, creator: string | null = creatorId) => ({
      id: newId(EventIdSchema),
      creatorId: creator,
      type,
      payload,
      actor: 'test',
      correlationId: 'test',
      createdAt,
    });
    await test.admin.db.insert(schema.domainEvents).values([
      event('handoff_requested', { conversationId: taken, cause: 'non_consent' }, minutesAgo(20)),
      event('takeover_started', { conversationId: taken, userId: 'u1' }, minutesAgo(15)),
      event('handoff_requested', { conversationId: waiting, cause: 'distress' }, minutesAgo(12)),
      // A takeover before the relay does not answer it.
      event('takeover_ended', { conversationId: waiting, userId: 'u1' }, minutesAgo(13)),
      event('handoff_requested', { conversationId: waiting, cause: 'guard' }, minutesAgo(10)),
      event('backup_overdue', { lastSucceededAt: null }, minutesAgo(5), null),
    ]);

    const reads = createRouterReads(test.service.db, () => Promise.resolve('Europe/Paris'));
    const relays = await reads.waitingSafety(minutesAgo(65));
    expect(
      relays.filter((relay) => relay.creatorId === creatorId).map((relay) => relay.conversationId),
    ).toEqual([waiting]);
    expect(relays.find((relay) => relay.conversationId === waiting)?.minor).toBe(false);
    const agency = await reads.agencyEvents(minutesAgo(30));
    expect(agency.map((row) => row.type)).toEqual(
      expect.arrayContaining(['handoff_requested', 'backup_overdue']),
    );
    expect(agency.map((row) => row.type)).not.toContain('takeover_started');
  });

  it('keeps a relay for his age waiting on a decision, never on a takeover (recette L08)', async () => {
    const creatorId = newId(CreatorIdSchema);
    const accountId = newId(PlatformAccountIdSchema);
    await test.admin.db
      .insert(schema.creators)
      .values({ id: creatorId, nameKey: creatorId, displayName: 'Test', timezone: 'Europe/Paris' });
    await test.admin.db
      .insert(schema.platformAccounts)
      .values({ id: accountId, creatorId, platform: 'reveal', handle: 'test-minor' });
    const since = '2026-12-01T10:00:00.000Z';
    // Invented fans (ADR 0010): one in doubt, one reported, one lifted.
    const conversationWith = async (key: string, flags: object) => {
      const fanId = newId(FanIdSchema);
      const conversationId = newId(ConversationIdSchema);
      await test.admin.db.insert(schema.fans).values({
        id: fanId,
        creatorId,
        platformAccountId: accountId,
        platformFanId: key,
        displayName: key,
        flags,
      });
      await test.admin.db.insert(schema.conversations).values({
        id: conversationId,
        creatorId,
        platformAccountId: accountId,
        fanId,
        platformConversationId: key,
      });
      return conversationId;
    };
    const inDoubt = await conversationWith('minor-doubt', { ageDisputed: { since, by: 'policy' } });
    const reported = await conversationWith('minor-reported', {
      ageDisputed: { since, by: 'policy', strong: true },
      minorReport: { decidedAt: since, decidedBy: 'u1' },
    });
    const lifted = await conversationWith('minor-lifted', { ageConfirmedAt: since });
    // His doubt mark failed to be written: the relay still rings (relecture Sécurité).
    const unmarked = await conversationWith('minor-unmarked', {});
    const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * 60_000);
    const relay = (conversationId: string) => ({
      id: newId(EventIdSchema),
      creatorId,
      type: 'handoff_requested',
      payload: { conversationId, cause: 'minor' },
      actor: 'test',
      correlationId: 'test',
      createdAt: minutesAgo(12),
    });
    await test.admin.db
      .insert(schema.domainEvents)
      .values([relay(inDoubt), relay(reported), relay(lifted), relay(unmarked)]);
    // A takeover does not answer it: only a decision does.
    await test.admin.db.insert(schema.domainEvents).values({
      id: newId(EventIdSchema),
      creatorId,
      type: 'takeover_started',
      payload: { conversationId: inDoubt, userId: 'u1' },
      actor: 'test',
      correlationId: 'test',
      createdAt: minutesAgo(10),
    });

    const reads = createRouterReads(test.service.db, () => Promise.resolve('Europe/Paris'));
    const relays = (await reads.waitingSafety(minutesAgo(65))).filter((one) => one.creatorId === creatorId);
    expect(relays.map((one) => [one.conversationId, one.minor]).toSorted()).toEqual(
      [
        [inDoubt, true],
        [unmarked, true],
      ].toSorted(),
    );
  });
});
