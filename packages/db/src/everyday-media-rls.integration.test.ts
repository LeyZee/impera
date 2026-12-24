import {
  CreatorIdSchema,
  EverydaySubjectIdSchema,
  FanIdSchema,
  newId,
  PlatformAccountIdSchema,
  TeamMemberIdSchema,
  UserIdSchema,
} from '@impera/contracts';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';

import { withAdmin, withCreatorAccount, withTenant, withTenantMember } from './client';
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

/** Her everyday subjects (ADR 0203, migration 0346). Invented people and creators only (ADR 0010). */
describe('her everyday subjects: written by the turn, answered by her, who spoke kept from her', () => {
  let test: TestDb;
  const nora = newId(CreatorIdSchema);
  const ines = newId(CreatorIdSchema);
  const noraUser = newId(UserIdSchema);
  const inesUser = newId(UserIdSchema);
  const owner = newId(UserIdSchema);
  const chatter = newId(UserIdSchema);
  const manager = newId(UserIdSchema);
  const stranger = newId(UserIdSchema);
  const fan = newId(FanIdSchema);
  const subject = newId(EverydaySubjectIdSchema);
  const at = new Date('2026-12-20T20:00:00.000Z');
  const row = (creatorId: string, labelKey: string, id = newId(EverydaySubjectIdSchema)) => ({
    id,
    creatorId,
    label: labelKey,
    labelKey,
    medium: 'photo',
    lastMentionAt: at,
  });

  beforeAll(async () => {
    test = await createTestDb(inject('pgSuperuserUrl'));
    await withAdmin(test.admin.db, async (tx) => {
      for (const [creatorId, userId] of [
        [nora, noraUser],
        [ines, inesUser],
      ] as const) {
        await tx
          .insert(s.creators)
          .values({ id: creatorId, nameKey: creatorId, displayName: 'Test', timezone: 'Europe/Paris' });
        await tx.insert(s.user).values({
          id: userId,
          name: 'Test',
          email: `${userId}@example.test`,
          role: 'creator',
          creatorIds: [creatorId],
        });
      }
      for (const [id, role, creatorId, teamRole] of [
        [owner, 'owner', nora, null],
        [chatter, 'operator', nora, 'chatter'],
        [manager, 'operator', nora, 'manager'],
        [stranger, 'operator', ines, 'manager'],
      ] as const) {
        await tx
          .insert(s.user)
          .values({ id, name: 'Test', email: `${id}@example.test`, role, creatorIds: [creatorId] });
        if (teamRole === null) continue;
        await tx.insert(s.teamMembers).values({
          id: newId(TeamMemberIdSchema),
          userId: id,
          teamRole,
          firstName: 'Prénom',
          lastName: 'Inventé',
          displayName: `Membre ${id}`,
          country: 'BJ',
          timeZone: 'Africa/Porto-Novo',
          joinedOn: '2026-10-01',
        });
      }
      const account = newId(PlatformAccountIdSchema);
      await tx
        .insert(s.platformAccounts)
        .values({ id: account, creatorId: nora, platform: 'reveal', handle: 'everyday' });
      await tx.insert(s.fans).values({
        id: fan,
        creatorId: nora,
        platformAccountId: account,
        platformFanId: 'fan',
        displayName: 'Fan',
      });
    });
  });

  afterAll(async () => {
    await test.close();
  });

  it('the turn writes hers and who spoke, never another creator’s, never twice', async () => {
    await withTenant(test.app.db, nora, async (tx) => {
      await tx.insert(s.everydaySubjects).values(row(nora, 'dessiner', subject));
      await tx.insert(s.everydayMentions).values({ subjectId: subject, creatorId: nora, fanId: fan, at });
    });
    expect(
      await failure(
        withTenant(test.app.db, nora, (tx) => tx.insert(s.everydaySubjects).values(row(ines, 'piano'))),
      ),
    ).toMatch(/row-level security/u);
    expect(
      await failure(
        withTenant(test.app.db, nora, (tx) => tx.insert(s.everydaySubjects).values(row(nora, 'dessiner'))),
      ),
    ).toMatch(/unique/u);
    expect(await withTenant(test.app.db, ines, (tx) => tx.select().from(s.everydaySubjects))).toEqual([]);
    expect(await withTenant(test.app.db, ines, (tx) => tx.select().from(s.everydayMentions))).toEqual([]);
  });

  it('she reads her subjects, not who spoke, names only her own, and signs her own answer', async () => {
    const asNora = <T>(fn: Parameters<typeof withCreatorAccount<T>>[2]) =>
      withCreatorAccount(test.app.db, noraUser, fn);
    expect(await asNora((tx) => tx.select().from(s.everydaySubjects))).toHaveLength(1);
    expect(await asNora((tx) => tx.select().from(s.everydayMentions))).toEqual([]);
    // One she names is hers and accepted; she never writes that fans asked for it.
    const named = { state: 'accepted', answeredAt: at, answeredBy: noraUser };
    for (const refused of [
      row(nora, 'piano'),
      { ...row(nora, 'piano'), ...named, fans: 3 },
      { ...row(nora, 'piano'), ...named, answeredBy: inesUser },
      { ...row(ines, 'piano'), ...named },
    ])
      expect(await failure(asNora((tx) => tx.insert(s.everydaySubjects).values(refused)))).toMatch(
        /row-level security/u,
      );
    expect(
      await failure(
        asNora((tx) => tx.insert(s.everydaySubjects).values({ ...row(nora, 'piano'), ...named })),
      ),
    ).toBe('no error');
    const answered = (answeredBy: string) =>
      asNora((tx) =>
        tx
          .update(s.everydaySubjects)
          .set({ state: 'declined', answeredAt: at, answeredBy })
          .where(eq(s.everydaySubjects.id, subject)),
      );
    expect(await failure(answered(inesUser))).toMatch(/row-level security/u);
    expect(await failure(answered(noraUser))).toBe('no error');
  });

  it('who spoke is read by the owner and by a manager of hers, by nobody else of the team', async () => {
    const read = async (userId: string) =>
      (await withTenantMember(test.app.db, nora, userId, (tx) => tx.select().from(s.everydayMentions)))
        .length;
    expect(await read(owner)).toBe(1);
    expect(await read(manager)).toBe(1);
    expect(await read(stranger)).toBe(0);
    expect(await read(chatter)).toBe(0);
  });

  it('whether Lyah sends is the owner’s to write, the turn’s and hers to read, no chatter’s', async () => {
    // Invented numbers: the owner types hers.
    const settings = { creatorId: nora, enabled: true, beforePurchase: 3, perWeek: 5, updatedBy: owner };
    const writes = (by: string, values: typeof settings = settings) =>
      failure(
        withTenantMember(test.app.db, nora, by, (tx) =>
          tx
            .insert(s.everydaySettings)
            .values(values)
            .onConflictDoUpdate({ target: s.everydaySettings.creatorId, set: { enabled: values.enabled } }),
        ),
      );
    expect(await writes(chatter, { ...settings, updatedBy: chatter })).toMatch(/row-level security/u);
    expect(await writes(noraUser, { ...settings, updatedBy: noraUser })).not.toBe('no error');
    // Signed by whoever writes, and hers only.
    expect(await writes(owner, { ...settings, updatedBy: chatter })).toMatch(/row-level security/u);
    expect(await writes(owner, { ...settings, creatorId: ines })).toMatch(/row-level security/u);
    expect(await writes(owner, { ...settings, perWeek: -1 })).toMatch(/everyday_settings_limits_check/u);
    expect(await writes(owner)).toBe('no error');
    expect(await writes(owner)).toBe('no error');

    const read = { enabled: true, beforePurchase: 3, perWeek: 5 };
    expect(await withTenant(test.app.db, nora, (tx) => tx.select().from(s.everydaySettings))).toMatchObject([
      read,
    ]);
    expect(
      await withCreatorAccount(test.app.db, noraUser, (tx) => tx.select().from(s.everydaySettings)),
    ).toMatchObject([read]);
    expect(await withTenant(test.app.db, ines, (tx) => tx.select().from(s.everydaySettings))).toEqual([]);
    expect(
      await withTenantMember(test.app.db, nora, chatter, (tx) => tx.select().from(s.everydaySettings)),
    ).toEqual([]);
    expect(
      await failure(withTenant(test.app.db, nora, (tx) => tx.insert(s.everydaySettings).values(settings))),
    ).toMatch(/row-level security/u);
    expect(await failure(withTenant(test.app.db, nora, (tx) => tx.delete(s.everydaySettings)))).toMatch(
      /permission denied/u,
    );
  });

  it('no name changes and nothing is deleted from the app', async () => {
    const asTurn = <T>(fn: Parameters<typeof withTenant<T>>[2]) => withTenant(test.app.db, nora, fn);
    expect(await failure(asTurn((tx) => tx.update(s.everydaySubjects).set({ label: 'autre' })))).toMatch(
      /permission denied/u,
    );
    expect(await failure(asTurn((tx) => tx.delete(s.everydaySubjects)))).toMatch(/permission denied/u);
    expect(await failure(asTurn((tx) => tx.delete(s.everydayMentions)))).toMatch(/permission denied/u);
  });
});
