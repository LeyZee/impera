import {
  CreatorIdSchema,
  newId,
  OwnerPriorityIdSchema,
  TeamMemberIdSchema,
  UserIdSchema,
} from '@impera/contracts';
import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';

import { withAdmin, withCreatorAccount, withMember } from './client';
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

/**
 * The owner's weekly review (ADR 0194): his settings, his priorities and his frozen weeks, his alone; never deleted; closed to a manager,
 * a chatter, a creator's account and the service role. Invented people and texts only (ADR 0010).
 */
describe('the owner’s weekly review (ADR 0194): his settings and priorities, his alone', () => {
  let test: TestDb;
  const owner = newId(UserIdSchema);
  const manager = newId(UserIdSchema);
  const chatter = newId(UserIdSchema);
  const creatorUser = newId(UserIdSchema);
  const nora = newId(CreatorIdSchema);
  const MONDAY = '2026-11-09';

  const priority = (by: string, values: Partial<typeof s.ownerWeeklyPriorities.$inferInsert> = {}) => ({
    id: newId(OwnerPriorityIdSchema),
    week: MONDAY,
    position: 1,
    text: 'Priorité inventée',
    createdBy: by,
    updatedBy: by,
    ...values,
  });
  const write = (by: string, row: ReturnType<typeof priority>) =>
    withMember(test.app.db, by, (tx) => tx.insert(s.ownerWeeklyPriorities).values(row));
  const read = (by: string) =>
    withMember(test.app.db, by, (tx) =>
      tx.select({ id: s.ownerWeeklyPriorities.id }).from(s.ownerWeeklyPriorities),
    ).then((rows) => rows.map((row) => row.id));
  const setSettings = (by: string) =>
    withMember(test.app.db, by, (tx) =>
      tx.insert(s.ownerWeeklyReviewSettings).values({
        settings: { basketBoundsMinor: [], prioritiesMax: 3, actionLinesMax: null },
        updatedBy: by,
      }),
    );

  beforeAll(async () => {
    test = await createTestDb(inject('pgSuperuserUrl'));
    await withAdmin(test.admin.db, async (tx) => {
      await tx
        .insert(s.creators)
        .values({ id: nora, nameKey: nora, displayName: 'Créatrice Nora', timezone: 'Europe/Paris' });
      const people = [
        [owner, 'owner', null],
        [manager, 'operator', 'manager'],
        [chatter, 'operator', 'chatter'],
      ] as const;
      for (const [userId, role, teamRole] of people) {
        await tx
          .insert(s.user)
          .values({ id: userId, name: `Compte ${role}`, email: `${userId}@example.test`, role });
        if (teamRole === null) continue;
        await tx.insert(s.teamMembers).values({
          id: newId(TeamMemberIdSchema),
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
      await tx.insert(s.user).values({
        id: creatorUser,
        name: 'Nora',
        email: 'nora@example.test',
        role: 'creator',
        creatorIds: [nora],
      });
    });
  });

  afterAll(async () => {
    await test.close();
  });

  it('the owner alone writes a priority, under his name, on a Monday, its text bounded', async () => {
    expect(await failure(write(manager, priority(manager)))).toMatch(/row-level security/u);
    expect(await failure(write(chatter, priority(chatter)))).toMatch(/row-level security/u);
    expect(await failure(write(owner, priority(manager)))).toMatch(/row-level security/u);
    expect(await failure(write(owner, priority(owner, { week: '2026-11-10' })))).toMatch(
      /owner_weekly_priorities_week_check/u,
    );
    expect(await failure(write(owner, priority(owner, { text: 'x'.repeat(201) })))).toMatch(
      /owner_weekly_priorities_text_check/u,
    );
    await write(owner, priority(owner));
    expect(await failure(write(owner, priority(owner)))).toMatch(/owner_weekly_priorities_position_unique/u);
    const hers = withCreatorAccount(test.app.db, creatorUser, (tx) =>
      tx.insert(s.ownerWeeklyPriorities).values(priority(owner, { position: 2 })),
    );
    expect(await failure(hers)).toMatch(/row-level security|permission denied/u);
  });

  it('the owner answers it; nobody deletes one nor changes its week or author', async () => {
    const [id] = await read(owner);
    if (id === undefined) throw new Error('no priority');
    const answered = await withMember(test.app.db, owner, (tx) =>
      tx
        .update(s.ownerWeeklyPriorities)
        .set({ outcome: 'done', answeredAt: new Date(), updatedBy: owner })
        .where(eq(s.ownerWeeklyPriorities.id, id))
        .returning({ id: s.ownerWeeklyPriorities.id }),
    );
    expect(answered).toEqual([{ id }]);
    const byManager = await withMember(test.app.db, manager, (tx) =>
      tx
        .update(s.ownerWeeklyPriorities)
        .set({ text: 'autre', updatedBy: manager })
        .where(eq(s.ownerWeeklyPriorities.id, id))
        .returning({ id: s.ownerWeeklyPriorities.id }),
    );
    expect(byManager).toEqual([]);
    const week = withMember(test.app.db, owner, (tx) =>
      tx
        .update(s.ownerWeeklyPriorities)
        .set({ week: '2026-11-16' })
        .where(eq(s.ownerWeeklyPriorities.id, id)),
    );
    expect(await failure(week)).toMatch(/permission denied/u);
    const removed = withMember(test.app.db, owner, (tx) =>
      tx.delete(s.ownerWeeklyPriorities).where(eq(s.ownerWeeklyPriorities.id, id)),
    );
    expect(await failure(removed)).toMatch(/permission denied/u);
    const truncated = withMember(test.app.db, owner, (tx) =>
      tx.execute(sql`truncate owner_weekly_priorities`),
    );
    expect(await failure(truncated)).toMatch(/permission denied/u);
  });

  it('the owner alone sets his settings, one row', async () => {
    expect(await failure(setSettings(manager))).toMatch(/row-level security/u);
    await setSettings(owner);
    expect(await failure(setSettings(owner))).toMatch(/owner_weekly_review_settings_pkey/u);
  });

  it('a manager, a chatter, a creator’s account and the service role read nothing of them', async () => {
    expect(await read(owner)).not.toEqual([]);
    expect(await read(manager)).toEqual([]);
    expect(await read(chatter)).toEqual([]);
    const hers = await withCreatorAccount(test.app.db, creatorUser, (tx) =>
      tx.select({ id: s.ownerWeeklyPriorities.id }).from(s.ownerWeeklyPriorities),
    );
    expect(hers).toEqual([]);
    const settingsOfManager = await withMember(test.app.db, manager, (tx) =>
      tx.select().from(s.ownerWeeklyReviewSettings),
    );
    expect(settingsOfManager).toEqual([]);
    const service = withAdmin(test.service.db, (tx) => tx.select().from(s.ownerWeeklyPriorities));
    expect(await failure(service)).toMatch(/permission denied/u);
    const serviceSettings = withAdmin(test.service.db, (tx) => tx.select().from(s.ownerWeeklyReviewSettings));
    expect(await failure(serviceSettings)).toMatch(/permission denied/u);
  });

  it('a frozen week: the owner alone writes it, under his name, on a Monday; nobody changes or deletes it', async () => {
    const freeze = (by: string, values: Partial<typeof s.ownerWeeklyReviews.$inferInsert> = {}) =>
      withMember(test.app.db, by, (tx) =>
        tx.insert(s.ownerWeeklyReviews).values({
          week: MONDAY,
          snapshot: { week: MONDAY },
          computedBy: by,
          computedAt: new Date('2026-11-16T09:40:00Z'),
          ...values,
        }),
      );
    expect(await failure(freeze(manager))).toMatch(/row-level security/u);
    expect(await failure(freeze(chatter))).toMatch(/row-level security/u);
    expect(await failure(freeze(owner, { computedBy: manager }))).toMatch(/row-level security/u);
    expect(await failure(freeze(owner, { week: '2026-11-10' }))).toMatch(
      /owner_weekly_reviews_monday_check/u,
    );
    expect(await failure(freeze(owner, { snapshot: [] }))).toMatch(/owner_weekly_reviews_snapshot_check/u);
    await freeze(owner);
    expect(await failure(freeze(owner))).toMatch(/owner_weekly_reviews_pkey/u);
    const weeks = (by: string) =>
      withMember(test.app.db, by, (tx) =>
        tx.select({ week: s.ownerWeeklyReviews.week }).from(s.ownerWeeklyReviews),
      );
    expect(await weeks(owner)).toEqual([{ week: MONDAY }]);
    expect(await weeks(manager)).toEqual([]);
    expect(await weeks(chatter)).toEqual([]);
    const hers = await withCreatorAccount(test.app.db, creatorUser, (tx) =>
      tx.select({ week: s.ownerWeeklyReviews.week }).from(s.ownerWeeklyReviews),
    );
    expect(hers).toEqual([]);
    const changed = withMember(test.app.db, owner, (tx) =>
      tx.update(s.ownerWeeklyReviews).set({ snapshot: { week: '2026-11-16' } }),
    );
    expect(await failure(changed)).toMatch(/permission denied/u);
    const removed = withMember(test.app.db, owner, (tx) => tx.delete(s.ownerWeeklyReviews));
    expect(await failure(removed)).toMatch(/permission denied/u);
    const service = withAdmin(test.service.db, (tx) => tx.select().from(s.ownerWeeklyReviews));
    expect(await failure(service)).toMatch(/permission denied/u);
  });
});
