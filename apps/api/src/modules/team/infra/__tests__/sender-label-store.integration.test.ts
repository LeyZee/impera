import {
  ConversationIdSchema,
  CreatorIdSchema,
  MessageIdSchema,
  newId,
  PlatformAccountIdSchema,
  SenderLabelLinkIdSchema,
  TeamMemberIdSchema,
  DomainError,
  UserIdSchema,
  type TeamMemberId,
} from '@impera/contracts';
import { schema, sql, withAdmin, withMember } from '@impera/db';
import { createTestDb, type TestDb } from '@impera/db/testing';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';

import { createSenderLabelService, type SenderLabelService } from '../../application/sender-labels';
import { createDrizzleSenderLabelStore } from '../sender-label-store';

/** Invented people, names and words only (ADR 0010). */
describe('the owner’s links of the names on messages (ADR 0170 § 7, migration 0320)', () => {
  let test: TestDb;
  let service: SenderLabelService;
  const creator = newId(CreatorIdSchema);
  const account = newId(PlatformAccountIdSchema);
  const owner = newId(UserIdSchema);
  const chatterUser = newId(UserIdSchema);
  const otherUser = newId(UserIdSchema);
  let chatter: TeamMemberId;
  let other: TeamMemberId;

  const codeOf = async (promise: Promise<unknown>): Promise<string> => {
    try {
      await promise;
      return 'none';
    } catch (error) {
      return error instanceof DomainError ? error.code : 'other';
    }
  };

  beforeAll(async () => {
    test = await createTestDb(inject('pgSuperuserUrl'));
    service = createSenderLabelService(createDrizzleSenderLabelStore(test.app.db));
    chatter = newId(TeamMemberIdSchema);
    other = newId(TeamMemberIdSchema);
    await withAdmin(test.admin.db, async (tx) => {
      await tx.insert(schema.creators).values({
        id: creator,
        nameKey: creator,
        displayName: 'Créatrice inventée',
        timezone: 'Europe/Paris',
      });
      await tx
        .insert(schema.platformAccounts)
        .values({ id: account, creatorId: creator, platform: 'reveal', handle: 'inventee' });
      const fanId = crypto.randomUUID();
      await tx.insert(schema.fans).values({
        id: fanId,
        creatorId: creator,
        platformAccountId: account,
        platformFanId: 'fan-invente',
        displayName: 'Fan inventé',
      });
      const conversationId = newId(ConversationIdSchema);
      await tx.insert(schema.conversations).values({
        id: conversationId,
        creatorId: creator,
        platformAccountId: account,
        fanId,
        platformConversationId: 'conv-inventee',
        mode: 'copilot',
      });
      const rows: [string, 'human' | 'ai', string][] = [
        ['Membre Alpha', 'human', '2026-12-01T10:00:00Z'],
        ['Membre Alpha', 'human', '2026-12-02T10:00:00Z'],
        ['Membre Bêta', 'human', '2026-12-03T10:00:00Z'],
        ['Membre Gamma', 'human', '2026-12-04T10:00:00Z'],
        ['Membre Delta', 'ai', '2026-12-05T10:00:00Z'],
      ];
      for (const [index, [label, author, at]] of rows.entries())
        await tx.insert(schema.messages).values({
          id: newId(MessageIdSchema),
          creatorId: creator,
          platformAccountId: account,
          conversationId,
          platformMessageId: `msg-${String(index)}`,
          direction: 'outbound',
          author,
          text: 'Texte inventé',
          senderLabel: label,
          platformCreatedAt: new Date(at),
        });
      for (const [userId, role, name, memberId] of [
        [owner, 'owner', 'Camille', null],
        [chatterUser, 'operator', 'Théo', chatter],
        [otherUser, 'operator', 'Basile', other],
      ] as const) {
        await tx.insert(schema.user).values({
          id: userId,
          name,
          email: `${userId}@example.test`,
          role,
          creatorIds: role === 'owner' ? [] : [creator],
        });
        if (memberId === null) continue;
        await tx.insert(schema.teamMembers).values({
          id: memberId,
          userId,
          teamRole: 'chatter',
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

  it('lists the names of her human messages, newest first, all unknown before any link', async () => {
    const view = await service.labels(owner, creator);
    expect(view.labels.map((row) => [row.senderLabel, row.messages, row.attribution])).toEqual([
      ['Membre Gamma', 1, { kind: 'unattributed', reason: 'unknown_label' }],
      ['Membre Bêta', 1, { kind: 'unattributed', reason: 'unknown_label' }],
      ['Membre Alpha', 2, { kind: 'unattributed', reason: 'unknown_label' }],
    ]);
  });

  it('attributes a name linked once, keeps a link posed twice once, and leaves a name linked to two unattributed', async () => {
    const alpha = { platform: 'reveal', senderLabel: 'Membre Alpha' } as const;
    await service.link(owner, { ...alpha, target: { kind: 'member', memberId: chatter } });
    await service.link(owner, { ...alpha, target: { kind: 'member', memberId: chatter } });
    await service.link(owner, {
      platform: 'reveal',
      senderLabel: 'Membre Bêta',
      target: { kind: 'member', memberId: chatter },
    });
    await service.link(owner, {
      platform: 'reveal',
      senderLabel: 'Membre Bêta',
      target: { kind: 'member', memberId: other },
    });
    await service.link(owner, { platform: 'reveal', senderLabel: 'Membre Gamma', target: { kind: 'agent' } });

    const byName = new Map(
      (await service.labels(owner, creator)).labels.map((row) => [row.senderLabel, row]),
    );
    expect(byName.get('Membre Alpha')?.links).toHaveLength(1);
    expect(byName.get('Membre Alpha')?.attribution).toEqual({ kind: 'chatter', memberId: chatter });
    expect(byName.get('Membre Bêta')?.attribution).toEqual({
      kind: 'unattributed',
      reason: 'ambiguous_label',
    });
    expect(byName.get('Membre Gamma')?.attribution).toEqual({ kind: 'agent' });

    // Taking one of the two links back makes the name the other's.
    const betaLink = byName
      .get('Membre Bêta')
      ?.links.find((link) => link.target.kind === 'member' && link.target.memberId === chatter);
    await service.unlink(owner, SenderLabelLinkIdSchema.parse(betaLink?.linkId));
    const after = (await service.labels(owner, creator)).labels.find(
      (row) => row.senderLabel === 'Membre Bêta',
    );
    expect(after?.attribution).toEqual({ kind: 'chatter', memberId: other });
  });

  it('sets a name aside once, and naming someone lifts it (ADR 0170 § 53)', async () => {
    const name = { platform: 'reveal', senderLabel: 'Membre Gamma' } as const;
    const gamma = async () =>
      (await service.labels(owner, creator)).labels.find((row) => row.senderLabel === name.senderLabel);
    const agentLink = (await gamma())?.links[0]?.linkId;
    await service.unlink(owner, SenderLabelLinkIdSchema.parse(agentLink));
    await service.link(owner, { ...name, target: { kind: 'none' } });
    await service.link(owner, { ...name, target: { kind: 'none' } });
    expect((await gamma())?.links.map((link) => link.target)).toEqual([{ kind: 'none' }]);
    expect((await gamma())?.attribution).toEqual({ kind: 'unattributed', reason: 'set_aside' });

    await service.link(owner, { ...name, target: { kind: 'member', memberId: other } });
    expect((await gamma())?.links.map((link) => link.target)).toEqual([{ kind: 'member', memberId: other }]);
    expect((await gamma())?.attribution).toEqual({ kind: 'chatter', memberId: other });
  });

  it('refuses an unknown member and an unknown link', async () => {
    expect(
      await codeOf(
        service.link(owner, {
          platform: 'reveal',
          senderLabel: 'Membre Alpha',
          target: { kind: 'member', memberId: newId(TeamMemberIdSchema) },
        }),
      ),
    ).toBe('member_not_found');
    expect(await codeOf(service.unlink(owner, newId(SenderLabelLinkIdSchema)))).toBe(
      'sender_label_link_not_found',
    );
  });

  it('is the owner’s alone: a chatter neither reads nor links, not even to himself', async () => {
    expect(await codeOf(service.labels(chatterUser, creator))).toBe('role_forbidden');
    expect(
      await codeOf(
        service.link(chatterUser, {
          platform: 'reveal',
          senderLabel: 'Membre Inventé',
          target: { kind: 'member', memberId: chatter },
        }),
      ),
    ).toBe('role_forbidden');
  });

  it('holds in the base too: outside the owner’s scope the links are neither read nor written', async () => {
    const seen = await withMember(test.app.db, chatterUser, (tx) =>
      tx.select().from(schema.senderLabelLinks),
    );
    expect(seen).toEqual([]);
    await expect(
      withMember(test.app.db, chatterUser, (tx) =>
        tx.insert(schema.senderLabelLinks).values({
          platform: 'reveal',
          senderLabel: 'Membre Inventé',
          kind: 'member',
          memberId: chatter,
          linkedBy: chatterUser,
        }),
      ),
    ).rejects.toThrow();
    // The owner cannot pose a link in another account's name.
    await expect(
      withMember(test.app.db, owner, (tx) =>
        tx.insert(schema.senderLabelLinks).values({
          platform: 'reveal',
          senderLabel: 'Membre Inventé',
          kind: 'agent',
          linkedBy: chatterUser,
        }),
      ),
    ).rejects.toThrow();
    // No job reads them yet: the service role has nothing on them.
    await expect(
      withAdmin(test.service.db, (tx) => tx.select().from(schema.senderLabelLinks)),
    ).rejects.toThrow();
  });

  it('keeps a name once set, whoever writes: only a message without one may receive it', async () => {
    await expect(
      withAdmin(test.admin.db, (tx) =>
        tx.execute(sql`update messages set sender_label = 'Autre Nom' where platform_message_id = 'msg-0'`),
      ),
    ).rejects.toThrow();
    await expect(
      withAdmin(test.admin.db, (tx) =>
        tx.execute(sql`update messages set sender_label = null where platform_message_id = 'msg-0'`),
      ),
    ).rejects.toThrow();
    // Inserted without a name, the way messages stored before migration 0320 are: it receives one, once.
    await withAdmin(test.admin.db, (tx) =>
      tx.execute(
        sql`insert into messages (id, creator_id, platform_account_id, conversation_id, platform_message_id, direction, author, platform_created_at)
            select ${newId(MessageIdSchema)}, creator_id, platform_account_id, conversation_id, 'msg-sans-nom', 'outbound', 'human', now()
            from messages where platform_message_id = 'msg-0'`,
      ),
    );
    await withAdmin(test.admin.db, (tx) =>
      tx.execute(
        sql`update messages set sender_label = 'Membre Epsilon' where platform_message_id = 'msg-sans-nom'`,
      ),
    );
  });

  it('refuses a name on a fan’s message in the base', async () => {
    await expect(
      withAdmin(test.admin.db, (tx) =>
        tx.execute(
          sql`update messages set direction = 'inbound', author = 'fan' where platform_message_id = 'msg-0'`,
        ),
      ),
    ).rejects.toThrow();
  });
});
