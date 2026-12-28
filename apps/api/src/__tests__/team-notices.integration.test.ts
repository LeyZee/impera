import { randomUUID } from 'node:crypto';

import {
  CreatorIdSchema,
  newId,
  PlatformAccountIdSchema,
  TeamMemberIdSchema,
  UserIdSchema,
} from '@impera/contracts';
import { schema, sql, withAdmin } from '@impera/db';
import { createTestDb, type TestDb } from '@impera/db/testing';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';

import { teamNoticeRequests } from '../modules/notifications/domain/team-notices';
import { createTeamNoticeSource } from '../modules/notifications/infra/db/team-notices';

/**
 * What the team is told on its phones (EQ-12, audit du 24/12/2026), read on a real base through the service role.
 * Everything is invented (ADR 0010): the creators, the members, the shifts.
 */
describe('team notices (EQ-12)', () => {
  let test: TestDb;
  const nora = newId(CreatorIdSchema);
  const ines = newId(CreatorIdSchema);
  const account = newId(PlatformAccountIdSchema);
  const users = {
    owner: newId(UserIdSchema),
    boss: newId(UserIdSchema),
    otherBoss: newId(UserIdSchema),
    ana: newId(UserIdSchema),
    leo: newId(UserIdSchema),
    gone: newId(UserIdSchema),
    nora: newId(UserIdSchema),
  };
  const members = {
    boss: newId(TeamMemberIdSchema),
    otherBoss: newId(TeamMemberIdSchema),
    ana: newId(TeamMemberIdSchema),
    leo: newId(TeamMemberIdSchema),
    gone: newId(TeamMemberIdSchema),
  };
  const NOW = new Date('2026-12-24T12:00:00Z');
  const minutes = (count: number) => new Date(NOW.getTime() + count * 60_000);

  /** Who is told what: « title → names », in the order of the run, over the half hour before `at`. */
  async function told(at = NOW): Promise<string[]> {
    const source = createTeamNoticeSource(test.service.db, () => Promise.resolve('Europe/Paris'));
    const names = new Map(Object.entries(users).map(([label, id]) => [String(id), label]));
    const notices = await source.between(new Date(at.getTime() - 30 * 60_000), at);
    return notices.map((notice) => {
      const requests = teamNoticeRequests(notice);
      const to = requests.map((one) => names.get(one.userId) ?? '?').toSorted();
      return `${requests[0]?.message.title ?? ''} → ${to.join(', ')}`;
    });
  }

  const shift = (memberId: string, startsAt: Date, endsAt: Date, createdAt = minutes(-600)) => ({
    id: randomUUID(),
    creatorId: nora,
    platformAccountId: account,
    memberId,
    startsAt,
    endsAt,
    createdBy: users.owner,
    updatedBy: users.owner,
    createdAt,
    updatedAt: createdAt,
  });

  beforeAll(async () => {
    test = await createTestDb(inject('pgSuperuserUrl'));
    await withAdmin(test.admin.db, async (tx) => {
      for (const [id, name] of [
        [nora, 'Nora'],
        [ines, 'Ines'],
      ] as const)
        await tx
          .insert(schema.creators)
          .values({ id, nameKey: id, displayName: name, timezone: 'Europe/Paris' });
      await tx
        .insert(schema.platformAccounts)
        .values({ id: account, creatorId: nora, platform: 'reveal', handle: 'nora_demo' });
      const person = (id: string, role: 'owner' | 'operator' | 'creator', creatorIds: string[]) => ({
        id,
        name: id,
        email: `${id}@example.test`,
        role,
        creatorIds,
      });
      await tx
        .insert(schema.user)
        .values([
          person(users.owner, 'owner', []),
          person(users.boss, 'operator', [nora]),
          person(users.otherBoss, 'operator', [ines]),
          person(users.ana, 'operator', [nora]),
          person(users.leo, 'operator', [nora]),
          person(users.gone, 'operator', [nora]),
          person(users.nora, 'creator', [nora]),
        ]);
      const member = (label: keyof typeof members, teamRole: string, status = 'active') => ({
        id: members[label],
        userId: users[label],
        teamRole,
        firstName: label,
        lastName: 'Démo',
        displayName: label,
        country: 'FR',
        timeZone: 'Europe/Paris',
        status,
        joinedOn: '2026-01-01',
        ...(status === 'left' && { leftOn: '2026-12-01' }),
      });
      await tx
        .insert(schema.teamMembers)
        .values([
          member('boss', 'manager'),
          member('otherBoss', 'manager'),
          member('ana', 'chatter'),
          member('leo', 'chatter'),
          member('gone', 'chatter', 'left'),
        ]);
    });
  });

  afterAll(async () => {
    await test.close();
  });

  it('tells her owners and her own managers what she said, never her words', async () => {
    const at = minutes(-10);
    const secret = 'Des mots qui restent dans l’app';
    await withAdmin(test.admin.db, async (tx) => {
      await tx.insert(schema.creatorStops).values([
        { id: randomUUID(), creatorId: nora, what: secret, createdBy: users.nora, createdAt: at },
        {
          id: randomUUID(),
          creatorId: nora,
          what: 'Reprise',
          createdBy: users.nora,
          createdAt: at,
          withdrawnAt: at,
          withdrawnBy: users.nora,
        },
      ]);
      await tx.insert(schema.creatorAbsences).values({
        id: randomUUID(),
        creatorId: nora,
        startsOn: '2026-12-26',
        endsOn: '2026-12-28',
        note: secret,
        createdBy: users.nora,
        createdAt: at,
      });
    });
    expect(await told()).toEqual([
      'Nora · Absence → boss, owner',
      'Nora · Ce qu’elle ne fait plus → boss, owner',
    ]);
    const source = createTeamNoticeSource(test.service.db, () => Promise.resolve('Europe/Paris'));
    const said = (await source.between(minutes(-30), NOW)).flatMap(teamNoticeRequests);
    expect(JSON.stringify(said)).not.toContain(secret);
    expect(said[0]?.message.body).toBe('Elle ne sera pas là du samedi 26 au lundi 28 décembre.');
  });

  it('tells a drop that arrived, never one of which no file could be kept', async () => {
    const at = minutes(-3 * 24 * 60);
    const drop = async (state: 'ready' | 'blocked', sentAt: Date) => {
      const id = randomUUID();
      await withAdmin(test.admin.db, async (tx) => {
        await tx.insert(schema.contentDrops).values({
          id,
          creatorId: nora,
          category: 'reveal_story',
          state,
          ...(state === 'blocked' && { blockedReason: 'Aucun fichier gardé' }),
          createdBy: users.nora,
          createdAt: sentAt,
          updatedAt: sentAt,
        });
        await tx.insert(schema.domainEvents).values({
          id: randomUUID(),
          creatorId: nora,
          type: 'content_drop_received',
          payload: { dropId: id, requestId: null },
          actor: 'system',
          correlationId: id,
          createdAt: sentAt,
        });
      });
    };
    await drop('blocked', new Date(at.getTime() - 60_000));
    expect(await told(at)).toEqual([]);
    await drop('ready', new Date(at.getTime() - 60_000));
    expect(await told(at)).toEqual(['Nora · Nouveau contenu → boss, owner']);
  });

  it('tells a leave asked to the agency, and its answer to the member alone', async () => {
    const day = minutes(24 * 60);
    const leave = {
      memberId: members.ana,
      firstDay: '2026-12-30',
      lastDay: '2026-12-31',
      timeZone: 'Europe/Paris',
      startsAt: new Date('2026-12-29T23:00:00Z'),
      endsAt: new Date('2026-12-31T23:00:00Z'),
      createdBy: users.ana,
    };
    await withAdmin(test.admin.db, async (tx) => {
      await tx.insert(schema.leaveRequests).values({
        ...leave,
        id: randomUUID(),
        status: 'pending',
        createdAt: new Date(day.getTime() - 60_000),
      });
    });
    expect(await told(day)).toEqual(['ana · Demande de congé → boss, owner']);
    const answered = minutes(24 * 60 + 120);
    await withAdmin(test.admin.db, (tx) =>
      tx.update(schema.leaveRequests).set({
        status: 'approved',
        decidedAt: new Date(answered.getTime() - 60_000),
        decidedBy: users.boss,
      }),
    );
    expect(await told(answered)).toEqual(['Congé accepté → ana']);
  });

  it('rings the start of a shift nobody took yet, for the member who holds it', async () => {
    // Postgres checks the real clock on update. Stay beyond both today and the other fixtures in this file.
    const start = new Date(Math.max(Date.now(), NOW.getTime()));
    start.setUTCDate(start.getUTCDate() + 14);
    start.setUTCHours(20, 0, 0, 0);
    const end = new Date(start.getTime() + 3 * 60 * 60_000);
    await withAdmin(test.admin.db, (tx) =>
      tx.insert(schema.shifts).values([shift(members.ana, start, end), shift(members.gone, start, end)]),
    );
    expect(await told(start)).toEqual(['Ton shift commence → ana']);
    expect(await told(new Date(start.getTime() - 60_000))).toEqual([]);
    expect(await told(new Date(start.getTime() + 10 * 60_000))).toEqual([]);
    await withAdmin(test.admin.db, (tx) =>
      tx
        .update(schema.shifts)
        .set({ checkedInAt: start })
        .where(sql`${schema.shifts.memberId} = ${members.ana}`),
    );
    expect(await told(new Date(start.getTime() + 60_000))).toEqual([]);
  });

  it('reads the planning from its journal: who has the shift now, who lost it', async () => {
    const at = new Date('2026-12-28T10:00:00Z');
    const moved = shift(members.leo, new Date('2026-12-30T19:00:00Z'), new Date('2026-12-30T22:00:00Z'));
    await withAdmin(test.admin.db, async (tx) => {
      await tx.insert(schema.shifts).values(moved);
      await tx.insert(schema.auditLog).values({
        id: randomUUID(),
        userId: users.boss,
        action: 'shift.update',
        entity: 'shift',
        entityId: moved.id,
        details: {
          change: 'plan',
          before: {
            memberId: members.ana,
            startsAt: moved.startsAt.toISOString(),
            endsAt: moved.endsAt.toISOString(),
          },
        },
        createdAt: new Date(at.getTime() - 5 * 60_000),
      });
    });
    expect(await told(at)).toEqual(['Shift retiré · Nora → ana', 'Nouveau shift · Nora → leo']);
  });

  it('tells an announcement to the active members it is for, never to its author', async () => {
    const at = new Date('2026-12-29T10:00:00Z');
    await withAdmin(test.admin.db, (tx) =>
      tx.insert(schema.announcements).values({
        id: randomUUID(),
        creatorId: nora,
        body: 'Une annonce inventée',
        authorUserId: users.boss,
        createdAt: new Date(at.getTime() - 60_000),
      }),
    );
    expect(await told(at)).toEqual(['Nouvelle annonce de l’agence → ana, leo']);
  });
});
