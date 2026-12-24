import {
  ContentDropIdSchema,
  CreatorIdSchema,
  newId,
  ReleaseIdSchema,
  TeamMemberIdSchema,
  UserIdSchema,
} from '@impera/contracts';
import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';

import { withAdmin, withCreatorAccount, withTenant, withTenantJob, withTenantMember } from './client';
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

/** Her releases (ADR 0205) in the base. Invented people and creators only (ADR 0010). */
describe('her releases (ADR 0205): prepared by the code, moved by the agency, taken back by her', () => {
  let test: TestDb;
  const owner = newId(UserIdSchema);
  const manager = newId(UserIdSchema);
  const elsewhere = newId(UserIdSchema);
  const chatter = newId(UserIdSchema);
  const nora = newId(CreatorIdSchema);
  const ines = newId(CreatorIdSchema);
  const noraUser = newId(UserIdSchema);
  const inesUser = newId(UserIdSchema);
  const drops = { nora: newId(ContentDropIdSchema), ines: newId(ContentDropIdSchema) };
  const release = newId(ReleaseIdSchema);

  const r = s.releases;
  const p = s.releaseParts;
  const row = (id: string, creatorId: string, sourceDropId: string) => ({
    id,
    creatorId,
    sourceDropId,
    title: 'la robe rouge',
    audience: 'fans',
    day: '2026-01-10',
    context: 'Une robe rouge inventée.',
  });
  const part = (kind: string) => ({
    releaseId: release,
    creatorId: nora,
    kind,
    at: new Date('2026-01-10T18:00:00Z'),
    text: 'Un texte inventé.',
    dropId: drops.nora,
  });
  type Work<T> = Parameters<typeof withTenantJob<T>>[3];
  const preparing = <T>(creatorId: string, fn: Work<T>) =>
    withTenantJob(test.app.db, creatorId, 'releases', fn);
  const asNora = <T>(fn: Work<T>) => withCreatorAccount(test.app.db, noraUser, fn);
  const asTeam = <T>(userId: string, fn: Work<T>) => withTenantMember(test.app.db, nora, userId, fn);
  const kinds = { kind: p.kind };
  const set =
    (kind: string, values: Partial<typeof p.$inferInsert>): Work<{ kind: string }[]> =>
    (tx) =>
      tx
        .update(p)
        .set(values)
        .where(and(eq(p.releaseId, release), eq(p.kind, kind)))
        .returning(kinds);

  beforeAll(async () => {
    test = await createTestDb(inject('pgSuperuserUrl'));
    await withAdmin(test.admin.db, async (tx) => {
      for (const [label, id] of [
        ['Nora', nora],
        ['Inès', ines],
      ] as const)
        await tx
          .insert(s.creators)
          .values({ id, nameKey: id, displayName: `Créatrice ${label}`, timezone: 'Europe/Paris' });
      for (const [id, role, creatorIds] of [
        [owner, 'owner', []],
        [manager, 'operator', [nora]],
        [elsewhere, 'operator', [ines]],
        [chatter, 'operator', [nora]],
        [noraUser, 'creator', [nora]],
        [inesUser, 'creator', [ines]],
      ] as const)
        await tx.insert(s.user).values({
          id,
          name: `Compte ${role}`,
          email: `${id}@example.test`,
          role,
          creatorIds: [...creatorIds],
        });
      for (const [userId, teamRole] of [
        [manager, 'manager'],
        [elsewhere, 'manager'],
        [chatter, 'chatter'],
      ] as const)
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
      await tx.insert(s.contentDrops).values([
        { id: drops.nora, creatorId: nora, category: 'feed_shoot', state: 'ready', createdBy: noraUser },
        { id: drops.ines, creatorId: ines, category: 'feed_shoot', state: 'ready', createdBy: inesUser },
      ]);
    });
  }, 120_000);

  afterAll(async () => {
    await test.close();
  });

  it('the code that prepares writes in the creator it prepares for, once per drop, from her own drop', async () => {
    await preparing(nora, async (tx) => {
      await tx.insert(r).values(row(release, nora, drops.nora));
      await tx.insert(p).values([part('story'), part('post'), part('mass_dm')]);
    });
    const other = () => newId(ReleaseIdSchema);
    expect(
      await failure(preparing(nora, (tx) => tx.insert(r).values(row(other(), ines, drops.ines)))),
    ).toMatch(/row-level security/u);
    expect(
      await failure(preparing(nora, (tx) => tx.insert(r).values(row(other(), nora, drops.nora)))),
    ).toMatch(/releases_drop_unique/u);
    expect(
      await failure(preparing(nora, (tx) => tx.insert(r).values(row(other(), nora, drops.ines)))),
    ).toMatch(/releases_drop_fk/u);
    for (const run of [
      () => withTenant(test.app.db, nora, (tx) => tx.insert(r).values(row(other(), nora, drops.nora))),
      () => asTeam(owner, (tx) => tx.insert(r).values(row(other(), nora, drops.nora))),
      () => asNora((tx) => tx.insert(r).values(row(other(), nora, drops.nora))),
    ])
      expect(await failure(run())).toMatch(/row-level security/u);
  });

  it('the owner, a manager and she read it; a chatter, another creator and an unnamed session read none', async () => {
    for (const read of [
      () => asTeam(owner, (tx) => tx.select(kinds).from(p)),
      () => asTeam(manager, (tx) => tx.select(kinds).from(p)),
      () => asNora((tx) => tx.select(kinds).from(p)),
    ])
      expect(await read()).toHaveLength(3);
    for (const table of [r, p])
      for (const read of [
        () => asTeam(chatter, (tx) => tx.select().from(table)),
        // A manager whose list does not hold her: refused by the base, whatever the code asks.
        () => asTeam(elsewhere, (tx) => tx.select().from(table)),
        () => withCreatorAccount(test.app.db, inesUser, (tx) => tx.select().from(table)),
        () => withTenant(test.app.db, nora, (tx) => tx.select().from(table)),
        () => withTenantMember(test.app.db, ines, owner, (tx) => tx.select().from(table)),
      ])
        expect(await read()).toEqual([]);
    for (const member of [chatter, elsewhere])
      expect(await asTeam(member, set('post', { state: 'approved' }))).toEqual([]);
    expect(await withCreatorAccount(test.app.db, inesUser, set('post', { herWords: 'Autre' }))).toEqual([]);
    expect(await preparing(nora, set('post', { state: 'approved' }))).toEqual([]);
  });

  it('she proposes her words and takes a part back, and touches nothing else', async () => {
    expect(await asNora(set('post', { herWords: 'Mes mots.' }))).toHaveLength(1);
    const said = { saidBy: noraUser, saidAt: new Date('2026-01-10T19:00:00Z') };
    for (const values of [
      { state: 'approved' },
      { text: 'Autre texte.' },
      { at: new Date('2026-01-11T18:00:00Z') },
      { wasOnline: true },
      { state: 'removed', removalReason: 'post_not_online' },
      said,
    ])
      expect(await failure(asNora(set('post', values)))).toMatch(/takes a part back or proposes her words/u);
    expect(await asTeam(manager, set('post', { state: 'scheduled' }))).toHaveLength(1);
    // In Reveal already: to delete there, never out on her word alone.
    expect(await failure(asNora(set('post', { state: 'removed', removalReason: 'withdrawn' })))).toMatch(
      /to delete there first/u,
    );
    expect(await asNora(set('post', { state: 'removal_due', removalReason: 'withdrawn' }))).toHaveLength(1);
    expect(await failure(asNora(set('post', { state: 'removed' })))).toMatch(/to delete there first/u);
  });

  it('a part she took back never goes out again, whoever writes', async () => {
    const refused = /never goes out again/u;
    expect(await failure(asTeam(owner, set('post', { state: 'scheduled', removalReason: null })))).toMatch(
      refused,
    );
    expect(await asTeam(manager, set('post', { state: 'removed' }))).toHaveLength(1);
    expect(await failure(asTeam(owner, set('post', { state: 'removal_due' })))).toMatch(refused);
    expect(await failure(asTeam(owner, set('post', { state: 'approved', removalReason: null })))).toMatch(
      refused,
    );
  });

  it('nobody removes a release nor changes what it is made of, and a state is whole', async () => {
    for (const run of [
      () => asTeam(owner, (tx) => tx.delete(p)),
      () => asTeam(owner, (tx) => tx.delete(r)),
      () => asTeam(owner, set('story', { dropId: drops.ines })),
      () => asTeam(owner, (tx) => tx.update(r).set({ audience: 'everyone' })),
    ])
      expect(await failure(run())).toMatch(/permission denied/u);
    // She reads her release, its context included, but the row is the agency's to change.
    expect(await asNora((tx) => tx.update(r).set({ context: 'Autre' }).returning({ id: r.id }))).toEqual([]);
    expect(await failure(asTeam(owner, set('story', { state: 'removal_due' })))).toMatch(
      /release_parts_removal_check/u,
    );
    expect(await failure(asTeam(owner, set('story', { saidBy: owner })))).toMatch(
      /release_parts_said_check/u,
    );
  });
});
