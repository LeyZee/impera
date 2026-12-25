import { randomUUID } from 'node:crypto';

import {
  ConversationIdSchema,
  CreatorIdSchema,
  FanIdSchema,
  newId,
  PlatformAccountIdSchema,
  TeamMemberIdSchema,
  UserIdSchema,
} from '@impera/contracts';
import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';

import {
  withAdmin,
  withCreatorAccount,
  withTenant,
  withTenantJob,
  withTenantMember,
  type Transaction,
} from './client';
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

/** « Demander à la modèle » (ADR 0210): what each side may write, whatever the code does. Invented data (ADR 0010). */
describe('what her team asks her: the policies', () => {
  let test: TestDb;
  const owner = newId(UserIdSchema);
  const chatter = newId(UserIdSchema);
  const other = newId(UserIdSchema);
  const noraUser = newId(UserIdSchema);
  const inesUser = newId(UserIdSchema);
  const nora = newId(CreatorIdSchema);
  const ines = newId(CreatorIdSchema);
  const conversation = newId(ConversationIdSchema);
  const q = s.creatorQuestions;
  const at = new Date('2026-12-01T08:00:00Z');
  const id = randomUUID();
  const row = (rowId: string, creatorId: string, subject = rowId) => ({
    id: rowId,
    creatorId,
    subject,
    question: 'Une question inventée ?',
  });
  const askOf = (questionId: string, askedBy: string, conversationId: string | null = conversation) => ({
    id: randomUUID(),
    questionId,
    conversationId,
    creatorId: nora,
    askedBy,
    askedByName: 'Membre',
  });
  const answered = (by: string) => ({
    state: 'answered',
    answer: 'Oui',
    audience: 'fans',
    lasts: 'always',
    answeredBy: by,
    answeredAt: at,
  });

  beforeAll(async () => {
    test = await createTestDb(inject('pgSuperuserUrl'));
    await withAdmin(test.admin.db, async (tx) => {
      for (const creatorId of [nora, ines])
        await tx
          .insert(s.creators)
          .values({ id: creatorId, nameKey: creatorId, displayName: 'Créatrice', timezone: 'Europe/Paris' });
      for (const [userId, role, creatorIds] of [
        [owner, 'owner', []],
        [chatter, 'operator', [nora]],
        [other, 'operator', [nora]],
        [noraUser, 'creator', [nora]],
        [inesUser, 'creator', [ines]],
      ] as const)
        await tx.insert(s.user).values({
          id: userId,
          name: 'Compte',
          email: `${userId}@example.test`,
          role,
          creatorIds: [...creatorIds],
        });
      for (const userId of [chatter, other])
        await tx.insert(s.teamMembers).values({
          id: newId(TeamMemberIdSchema),
          userId,
          teamRole: 'chatter',
          firstName: 'Prénom',
          lastName: 'Inventé',
          displayName: 'Membre',
          country: 'BJ',
          timeZone: 'Africa/Porto-Novo',
          joinedOn: '2026-10-01',
        });
      const account = newId(PlatformAccountIdSchema);
      const fanId = newId(FanIdSchema);
      await tx
        .insert(s.platformAccounts)
        .values({ id: account, creatorId: nora, platform: 'reveal', handle: 'nora_test' });
      await tx.insert(s.fans).values({
        id: fanId,
        creatorId: nora,
        platformAccountId: account,
        platformFanId: 'f',
        displayName: 'Fan',
      });
      await tx.insert(s.conversations).values({
        id: conversation,
        creatorId: nora,
        platformAccountId: account,
        fanId,
        platformConversationId: 'c',
      });
    });
  }, 120_000);

  afterAll(async () => {
    await test.close();
  });

  it('a member asks in his own name, waiting and without an answer; the subject is written once', async () => {
    await withTenantMember(test.app.db, nora, chatter, (tx) =>
      tx.insert(q).values(row(id, nora, 'tatouage')),
    );
    await withTenantMember(test.app.db, nora, chatter, (tx) =>
      tx.insert(s.creatorQuestionAsks).values(askOf(id, chatter)),
    );
    expect(
      await failure(
        withTenantMember(test.app.db, nora, chatter, (tx) =>
          tx.insert(s.creatorQuestionAsks).values(askOf(id, other, null)),
        ),
      ),
    ).toMatch(/row-level security/u);
    for (const values of [
      row(randomUUID(), ines),
      { ...row(randomUUID(), nora), ...answered(chatter) },
      { ...row(randomUUID(), nora), herself: true },
    ])
      expect(
        await failure(withTenantMember(test.app.db, nora, chatter, (tx) => tx.insert(q).values(values))),
      ).toMatch(/row-level security/u);
    expect(
      await failure(
        withTenantMember(test.app.db, nora, other, (tx) =>
          tx.insert(q).values(row(randomUUID(), nora, 'tatouage')),
        ),
      ),
    ).toMatch(/creator_questions_subject_live_unique/u);
  });

  it('nobody reads it without a person, nor from another creator', async () => {
    expect(await withTenant(test.app.db, nora, (tx) => tx.select().from(q))).toEqual([]);
    expect(await withCreatorAccount(test.app.db, inesUser, (tx) => tx.select().from(q))).toEqual([]);
    expect(await withTenantMember(test.app.db, ines, chatter, (tx) => tx.select().from(q))).toEqual([]);
    expect(await withTenantJob(test.app.db, nora, 'releases', (tx) => tx.select().from(q))).toEqual([]);
    expect(await withCreatorAccount(test.app.db, noraUser, (tx) => tx.select().from(q))).toHaveLength(1);
  });

  it('a chatter never answers in her place; only who asked takes his question back', async () => {
    const update = (by: string, set: object) =>
      withTenantMember(test.app.db, nora, by, (tx) =>
        tx.update(q).set(set).where(eq(q.id, id)).returning({ id: q.id }),
      );
    expect(await failure(update(chatter, answered(chatter)))).toMatch(/row-level security/u);
    expect(await update(other, { state: 'withdrawn' })).toEqual([]);
    expect(await update(other, answered(other))).toEqual([]);
    expect(await update(owner, answered(owner))).toHaveLength(1);
  });

  it('takes back a question of his own only while nobody else waits for it', async () => {
    const mine = randomUUID();
    const back = (by: string) =>
      withTenantMember(test.app.db, nora, by, (tx) =>
        tx.update(q).set({ state: 'withdrawn' }).where(eq(q.id, mine)).returning({ id: q.id }),
      );
    const asks = (by: string) =>
      withTenantMember(test.app.db, nora, by, (tx) =>
        tx.insert(s.creatorQuestionAsks).values(askOf(mine, by, null)),
      );
    await withTenantMember(test.app.db, nora, chatter, (tx) => tx.insert(q).values(row(mine, nora)));
    await asks(chatter);
    await asks(other);
    expect(await back(chatter)).toEqual([]);
    expect(await back(other)).toEqual([]);
    const alone = randomUUID();
    await withTenantMember(test.app.db, nora, chatter, async (tx) => {
      await tx.insert(q).values(row(alone, nora));
      await tx.insert(s.creatorQuestionAsks).values(askOf(alone, chatter, null));
      expect(
        await tx.update(q).set({ state: 'withdrawn' }).where(eq(q.id, alone)).returning({ id: q.id }),
      ).toHaveLength(1);
    });
  });

  it('she never reads who asks, for whom, nor who used her words: two numbers, of her own questions', async () => {
    await withTenantMember(test.app.db, nora, chatter, (tx) =>
      tx.insert(s.creatorQuestionUses).values({
        id: randomUUID(),
        creatorId: nora,
        questionId: id,
        usedBy: chatter,
      }),
    );
    const numbers = async (tx: Transaction) =>
      (
        await tx.execute(
          sql`select public.creator_question_fans(${id}::uuid) as fans, public.creator_question_served(${at.toISOString()}::timestamptz - interval '10 years') as served`,
        )
      ).rows[0];
    await withCreatorAccount(test.app.db, noraUser, async (tx) => {
      expect(await tx.select().from(s.creatorQuestionAsks)).toEqual([]);
      expect(await tx.select().from(s.creatorQuestionUses)).toEqual([]);
      const read = await tx.select().from(q).where(eq(q.id, id));
      expect(read).toHaveLength(1);
      expect(JSON.stringify(read)).not.toMatch(new RegExp(`${chatter}|Membre`, 'u'));
      expect(await numbers(tx)).toEqual({ fans: 1, served: 1 });
    });
    const nothing = { fans: 0, served: 0 };
    expect(await withCreatorAccount(test.app.db, inesUser, numbers)).toEqual(nothing);
    expect(await withTenantMember(test.app.db, nora, chatter, numbers)).toEqual(nothing);
    expect(await withTenant(test.app.db, nora, numbers)).toEqual(nothing);
  });

  it('she signs with herself alone; the job only marks what is late', async () => {
    expect(
      await failure(withCreatorAccount(test.app.db, noraUser, (tx) => tx.update(q).set(answered(owner)))),
    ).toMatch(/row-level security/u);
    const late = randomUUID();
    await withTenantMember(test.app.db, nora, chatter, (tx) => tx.insert(q).values(row(late, nora)));
    const job = (set: object) =>
      withTenantJob(test.app.db, nora, 'creator_questions', (tx) =>
        tx.update(q).set(set).where(eq(q.id, late)).returning({ id: q.id }),
      );
    expect(await failure(job(answered(owner)))).toMatch(/row-level security/u);
    expect(await job({ lateToldAt: at })).toHaveLength(1);
    expect(await job({ lateToldAt: at })).toEqual([]);
  });

  it('only the owner sets how many, only she sets her moments', async () => {
    const settings = (by: string) => ({ creatorId: nora, dailyMax: 2, updatedBy: by });
    expect(
      await failure(
        withTenantMember(test.app.db, nora, chatter, (tx) =>
          tx.insert(s.creatorQuestionSettings).values(settings(chatter)),
        ),
      ),
    ).toMatch(/row-level security/u);
    expect(
      await failure(
        withCreatorAccount(test.app.db, noraUser, (tx) =>
          tx.insert(s.creatorQuestionSettings).values(settings(noraUser)),
        ),
      ),
    ).toMatch(/row-level security/u);
    await withTenantMember(test.app.db, nora, owner, (tx) =>
      tx.insert(s.creatorQuestionSettings).values(settings(owner)),
    );
    const moments = (by: string) => ({ creatorId: nora, moments: [660], updatedBy: by });
    expect(
      await failure(
        withTenantMember(test.app.db, nora, owner, (tx) =>
          tx.insert(s.creatorQuestionMoments).values(moments(owner)),
        ),
      ),
    ).toMatch(/row-level security/u);
    await withCreatorAccount(test.app.db, noraUser, (tx) =>
      tx.insert(s.creatorQuestionMoments).values(moments(noraUser)),
    );
  });

  it('nobody rewrites a question, whom it is for, nor removes anything', async () => {
    for (const run of [
      () => withCreatorAccount(test.app.db, noraUser, (tx) => tx.update(q).set({ question: 'Autre ?' })),
      () => withTenantMember(test.app.db, nora, owner, (tx) => tx.delete(q)),
      () =>
        withTenantMember(test.app.db, nora, chatter, (tx) =>
          tx.update(s.creatorQuestionAsks).set({ askedBy: other }),
        ),
      () => withTenantMember(test.app.db, nora, owner, (tx) => tx.delete(s.creatorQuestionAsks)),
      () => withTenantMember(test.app.db, nora, owner, (tx) => tx.delete(s.creatorQuestionUses)),
      () => withAdmin(test.service.db, (tx) => tx.select().from(q)),
    ])
      expect(await failure(run())).toMatch(/permission denied/u);
  });
});
