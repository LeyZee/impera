import {
  EVENT_PAYLOADS,
  MemberDepartureIdSchema,
  newId,
  TeamMemberIdSchema,
  UserIdSchema,
} from '@impera/contracts';
import { eq, schema, sql } from '@impera/db';
import { createTestDb, type TestDb } from '@impera/db/testing';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';

import { createDrizzleDepartureCheck } from '../modules/team/infra/departure-check';

/**
 * A departure whose Reveal access was not seen removed (ADR 0166 § 8, audit of 06/12) on a real base, through the
 * service role. Everything is invented (ADR 0010): the members, their Reveal accounts, the owner.
 */
describe('départ sans accès Reveal retiré (ADR 0166 § 8)', () => {
  let test: TestDb;
  const now = new Date();
  const hoursAgo = (hours: number) => new Date(now.getTime() - hours * 3_600_000);
  const ownerId = newId(UserIdSchema);
  const members = {
    listed: newId(TeamMemberIdSchema),
    removed: newId(TeamMemberIdSchema),
    unlinked: newId(TeamMemberIdSchema),
    ticked: newId(TeamMemberIdSchema),
    recent: newId(TeamMemberIdSchema),
  };
  const departures = {
    listed: newId(MemberDepartureIdSchema),
    removed: newId(MemberDepartureIdSchema),
    unlinked: newId(MemberDepartureIdSchema),
    ticked: newId(MemberDepartureIdSchema),
    recent: newId(MemberDepartureIdSchema),
  };

  const said = async () =>
    (
      await test.admin.db
        .select()
        .from(schema.domainEvents)
        .where(eq(schema.domainEvents.type, 'departure_reveal_open'))
    ).map((row) => ({
      creatorId: row.creatorId,
      ...EVENT_PAYLOADS.departure_reveal_open.parse(row.payload),
    }));

  beforeAll(async () => {
    test = await createTestDb(inject('pgSuperuserUrl'));
    await test.admin.db
      .insert(schema.user)
      .values({ id: ownerId, name: 'Propriétaire', email: 'owner@example.test', role: 'owner' });
    for (const [name, id] of Object.entries(members)) {
      const userId = newId(UserIdSchema);
      await test.admin.db
        .insert(schema.user)
        .values({ id: userId, name: `Membre ${name}`, email: `${name}@example.test` });
      await test.admin.db.insert(schema.teamMembers).values({
        id,
        userId,
        teamRole: 'chatter',
        firstName: 'Membre',
        lastName: name,
        displayName: `Membre ${name}`,
        country: 'BJ',
        timeZone: 'Africa/Porto-Novo',
        joinedOn: '2026-09-01',
        status: 'left',
        leftOn: '2026-12-01',
      });
    }
    // Applied two days ago; « recent » three hours ago. « ticked » has the owner's « Accès Reveal retiré ».
    for (const name of ['listed', 'removed', 'unlinked', 'ticked', 'recent'] as const) {
      const at = name === 'recent' ? hoursAgo(3) : hoursAgo(48);
      await test.admin.db.insert(schema.teamMemberDepartures).values({
        id: departures[name],
        memberId: members[name],
        endsAt: at,
        createdAt: at,
        createdBy: ownerId,
        appliedAt: at,
        ...(name === 'ticked' && { revealRemovedAt: hoursAgo(40), revealRemovedBy: ownerId }),
      });
    }
    // Reveal's team list: « listed » still shown, « removed » removed by Reveal and no longer listed, « ticked » and
    // « recent » still shown; « unlinked » has no linked account.
    const accounts: [keyof typeof members, 'shown' | 'removed' | 'absent'][] = [
      ['listed', 'shown'],
      ['removed', 'removed'],
      ['removed', 'absent'],
      ['ticked', 'shown'],
      ['recent', 'shown'],
    ];
    for (const [index, [name, state]] of accounts.entries()) {
      const platformChatterId = `chatter-${String(index)}`;
      await test.admin.db
        .insert(schema.salesFeedChatters)
        .values({ platform: 'reveal', platformChatterId, kind: 'member', memberId: members[name] });
      await test.admin.db.insert(schema.salesFeedChatterReviews).values({
        platform: 'reveal',
        platformChatterId,
        platformRemovedAt: state === 'removed' ? hoursAgo(30) : null,
        absentSince: state === 'absent' ? hoursAgo(30) : null,
      });
    }
  });

  afterAll(async () => {
    await test.close();
  });

  it('keeps the table private and the restricted reader off the application connection', async () => {
    await expect(test.service.db.select().from(schema.teamMemberDepartures)).rejects.toMatchObject({
      cause: { code: '42501' },
    });
    await expect(
      test.app.db.execute(sql`select * from departure_check.candidates(now())`),
    ).rejects.toMatchObject({ cause: { code: '42501' } });
  });

  it('says once, for the owners only, each departure a day on whose Reveal access was neither ticked nor seen removed', async () => {
    const check = createDrizzleDepartureCheck(test.service.db);
    const candidates = await test.service.db.execute<{ id: string }>(
      sql`select * from departure_check.candidates(${hoursAgo(24).toISOString()}::timestamptz)`,
    );
    expect(candidates.rows.map((row) => row.id).sort()).toEqual(
      [departures.listed, departures.removed, departures.unlinked].sort(),
    );
    expect(Object.keys(candidates.rows[0] ?? {}).sort()).toEqual(['applied_at', 'id', 'member_id']);
    expect(await check.run(now, 'test')).toBe(2);
    const events = await said();
    expect(events.map((event) => [event.departureId, event.reveal]).sort()).toEqual(
      [
        [departures.listed, 'listed'],
        [departures.unlinked, 'unknown'],
      ].sort(),
    );
    expect(events.every((event) => event.creatorId === null)).toBe(true);
    // Run again: nothing new. Then the recent departure comes of age, and is said in its turn.
    expect(await check.run(now, 'test')).toBe(0);
    expect(await check.run(new Date(now.getTime() + 22 * 3_600_000), 'test')).toBe(1);
    expect((await said()).find((event) => event.departureId === departures.recent)?.reveal).toBe('listed');
  });
});
