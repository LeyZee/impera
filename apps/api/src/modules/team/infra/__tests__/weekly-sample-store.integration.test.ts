import {
  ConversationIdSchema,
  CreatorIdSchema,
  MessageIdSchema,
  newId,
  PlatformAccountIdSchema,
  TeamMemberIdSchema,
  UserIdSchema,
  WeeklySampleIdSchema,
  type ConversationId,
  type SampledPoint,
  type TeamMemberId,
  type UserId,
} from '@impera/contracts';
import { schema, withAdmin } from '@impera/db';
import { createTestDb, type TestDb } from '@impera/db/testing';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';

import type { WeeklySampleStore } from '../../application/weekly-sample';
import { createDrizzleWeeklySampleStore } from '../weekly-sample-store';

/** Invented people, conversations and words only (ADR 0010). */
describe('the week’s sample store (ADR 0170 § 33), as the application and the worker see it', () => {
  let test: TestDb;
  let store: WeeklySampleStore;
  const nora = newId(CreatorIdSchema);
  const account = newId(PlatformAccountIdSchema);
  const owner = newId(UserIdSchema);
  const chatterA = newId(UserIdSchema);
  const chatterB = newId(UserIdSchema);
  const members = new Map<UserId, TeamMemberId>();
  const conversations: ConversationId[] = [];

  const member = (userId: UserId): TeamMemberId => {
    const id = members.get(userId);
    if (id === undefined) throw new Error('no member');
    return id;
  };
  const point = (title: string): SampledPoint & { kind: 'good' | 'bad' } => ({
    kind: 'bad',
    messageIds: [newId(MessageIdSchema)],
    title,
    felt: 'Ressenti inventé',
    instead: ['Autre façon inventée'],
    guilt: true,
  });
  const keep = (memberId: TeamMemberId, weekStart: string, title = 'Point inventé') =>
    store.saveSample({
      creatorId: nora,
      memberId,
      weekStart,
      draw: {
        seed: `graine-${weekStart}`,
        conversations: conversations.map((conversationId) => ({
          conversationId,
          memberMessages: 7,
          firstAt: null,
        })),
      },
      points: new Map([[conversations[0] ?? newId(ConversationIdSchema), [point(title)]]]),
    });

  beforeAll(async () => {
    test = await createTestDb(inject('pgSuperuserUrl'));
    store = createDrizzleWeeklySampleStore(test.app.db, test.service.db);
    await withAdmin(test.admin.db, async (tx) => {
      await tx
        .insert(schema.creators)
        .values({ id: nora, nameKey: nora, displayName: 'Créatrice Nora', timezone: 'Europe/Paris' });
      await tx
        .insert(schema.platformAccounts)
        .values({ id: account, creatorId: nora, platform: 'reveal', handle: 'nora' });
      for (const index of [0, 1]) {
        const fanId = crypto.randomUUID();
        await tx.insert(schema.fans).values({
          id: fanId,
          creatorId: nora,
          platformAccountId: account,
          platformFanId: `fan-invente-${String(index)}`,
          displayName: 'Fan inventé',
        });
        const conversationId = newId(ConversationIdSchema);
        conversations.push(conversationId);
        await tx.insert(schema.conversations).values({
          id: conversationId,
          creatorId: nora,
          platformAccountId: account,
          fanId,
          platformConversationId: `conv-inventee-${String(index)}`,
          mode: 'copilot',
        });
      }
      for (const [userId, role, teamRole, name] of [
        [owner, 'owner', null, 'Camille'],
        [chatterA, 'operator', 'chatter', 'Théo'],
        [chatterB, 'operator', 'chatter', 'Basile'],
      ] as const) {
        await tx.insert(schema.user).values({
          id: userId,
          name,
          email: `${userId}@example.test`,
          role,
          creatorIds: role === 'owner' ? [] : [nora],
        });
        if (teamRole === null) continue;
        const memberId = newId(TeamMemberIdSchema);
        members.set(userId, memberId);
        await tx.insert(schema.teamMembers).values({
          id: memberId,
          userId,
          teamRole,
          firstName: name,
          lastName: 'Inventé',
          displayName: name,
          country: 'BJ',
          timeZone: 'Africa/Porto-Novo',
          joinedOn: '2026-10-01',
        });
      }
    });
  });

  afterAll(async () => {
    await test.close();
  });

  it('keeps a week once: a replayed job keeps nothing twice', async () => {
    expect(await keep(member(chatterA), '2026-11-23', 'Ancien point')).toBe(true);
    expect(await keep(member(chatterA), '2026-11-23', 'Ancien point')).toBe(false);
  });

  it('shows the owner only the newest pending sample of each chatter: an older one has expired', async () => {
    await keep(member(chatterA), '2026-11-30', 'Point récent');
    await keep(member(chatterB), '2026-11-30', 'Point de Basile');
    const queue = await store.queue(owner);
    expect(queue.map((s) => [s.memberName, s.weekStart])).toEqual([
      ['Basile', '2026-11-30'],
      ['Théo', '2026-11-30'],
    ]);
    expect(queue[1]?.conversations).toHaveLength(2);
    expect(queue[1]?.points.map((p) => p.title)).toEqual(['Point récent']);
    expect(await store.queue(chatterA)).toEqual([]);
  });

  it('an expired sample can be neither changed nor validated', async () => {
    const all = await withAdmin(test.service.db, (tx) => tx.select().from(schema.chatterWeeklySamples));
    const old = all.find((s) => s.weekStart === '2026-11-23');
    if (old === undefined) throw new Error('no old sample');
    expect(await store.approve(owner, WeeklySampleIdSchema.parse(old.id))).toBe('not_found');
  });

  it('removes and puts back a point with the owner’s reason, then validates; the chatter reads it after only', async () => {
    const [theo] = (await store.queue(owner)).filter((s) => s.memberName === 'Théo');
    if (theo === undefined) throw new Error('no sample');
    const target = theo.points[0];
    if (target === undefined) throw new Error('no point');
    expect(await store.mine(chatterA)).toEqual([]);
    expect(await store.removePoint(chatterA, theo.id, target.id, null)).toBe('sample_not_found');
    expect(await store.removePoint(owner, theo.id, target.id, 'Raison inventée')).toBe('removed');
    expect(await store.removePoint(owner, theo.id, target.id, 'Raison corrigée')).toBe('removed');
    const [again] = (await store.queue(owner)).filter((s) => s.memberName === 'Théo');
    expect(again?.points[0]?.removed).toEqual({ reason: 'Raison corrigée' });
    expect(await store.restorePoint(owner, theo.id, target.id)).toBe('restored');
    expect(await store.removePoint(owner, theo.id, target.id, null)).toBe('removed');
    expect(await store.approve(chatterA, theo.id)).toBe('not_found');
    expect(await store.approve(owner, theo.id)).toBe('approved');
    expect(await store.approve(owner, theo.id)).toBe('not_found');
    expect(await store.restorePoint(owner, theo.id, target.id)).toBe('sample_not_found');

    const mine = await store.mine(chatterA);
    expect(mine.map((s) => s.weekStart)).toEqual(['2026-11-30']);
    expect(mine[0]?.points).toEqual([]);
    expect(mine[0]?.conversations).toHaveLength(2);
    expect(await store.mine(chatterB)).toEqual([]);
    expect((await store.queue(owner)).map((s) => s.memberName)).toEqual(['Basile']);
  });
  it('keeps the owner’s numbers of the draw: none before he enters them, his alone to read and change', async () => {
    const fresh = { creatorId: nora, memberId: member(chatterA), weekStart: '2026-12-07' };
    expect(await store.drawSettings(fresh)).toBeNull();
    expect(await store.settings(owner)).toBeNull();
    // Invented numbers, never the agency's (rule 8 bis).
    expect(await store.saveSettings(chatterA, { size: 4, sizeFew: 2, minMessages: 7 })).toBe(false);
    expect(await store.saveSettings(owner, { size: 4, sizeFew: 2, minMessages: 7 })).toBe(true);
    expect(await store.saveSettings(owner, { size: 6, sizeFew: 3, minMessages: 2 })).toBe(true);
    expect(await store.settings(owner)).toEqual({ size: 6, sizeFew: 3, minMessages: 2 });
    expect(await store.settings(chatterA)).toBeNull();
    expect(await store.drawSettings(fresh)).toEqual({ size: 6, sizeFew: 3, minMessages: 2 });
    // A week already kept is neither drawn nor read again: a replayed job pays the model nothing.
    expect(
      await store.drawSettings({ creatorId: nora, memberId: member(chatterA), weekStart: '2026-11-23' }),
    ).toBeNull();
  });
});
