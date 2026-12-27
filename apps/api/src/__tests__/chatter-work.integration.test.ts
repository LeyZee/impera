import {
  ChatterWorkSchema,
  CreatorIdSchema,
  newId,
  PlatformAccountIdSchema,
  TeamMemberIdSchema,
  type ChatterWork,
  type TeamMemberId,
} from '@impera/contracts';
import { schema, withMember } from '@impera/db';
import { createTestDb, type TestDb } from '@impera/db/testing';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';

import { createOwner } from '../auth';
import { createApp, type App } from '../composition-root';
import { createLogger } from '../logger';
import { revealSalesFeed } from '../modules/connectors';
import { buildServer, type Server } from '../server';

import { createFakeCrm, FAKE_CRM_BASE_URL, FAKE_CRM_KEY, type FakeCrm } from './fake-reveal/crm';
import { testConfig } from './support/config';
import { LogSink } from './support/log-sink';
import { DASHBOARD_ORIGIN, signIn } from './support/sign-in';

const PASSWORD = 'correct horse battery';
const OWNER = { email: 'owner@example.test', name: 'Owner', password: PASSWORD };

/**
 * « Son travail dans Reveal » (ADR 0092, avenant du 24/12/2026) through the real app against FakeReveal: what the hourly
 * reading keeps, and what each reader is given. Every count and the minimum are invented (ADR 0010).
 */
describe('a chatter’s work at the platform', () => {
  let test: TestDb;
  let app: App;
  let server: Server;
  let crm: FakeCrm;
  let owner: string;
  const nora = newId(CreatorIdSchema);
  const ines = newId(CreatorIdSchema);
  const members = {
    theo: newId(TeamMemberIdSchema),
    basile: newId(TeamMemberIdSchema),
    both: newId(TeamMemberIdSchema),
    onlyNora: newId(TeamMemberIdSchema),
    elsewhere: newId(TeamMemberIdSchema),
  };
  type Name = keyof typeof members;

  const line = (modelId: string, fansContacted: number, fansBuyers: number) => ({
    chatterId: 'chatter_test_01',
    modelId,
    fansContacted,
    fansBuyers,
    ppvSent: 40,
    ppvUnlocked: 10,
    messagesSent: 300,
    scriptMessagesSent: 30,
  });
  const run = () =>
    app.modules.connectors.jobs.readDailyStats(createLogger(testConfig({}), new LogSink()), 'job:test');
  const calls = () => crm.calls.filter((call) => call.path === '/v1/chatter-stats').length;
  const get = (cookie: string, memberId: TeamMemberId) =>
    server.inject({ method: 'GET', url: `/v1/team/members/${memberId}/platform-work`, headers: { cookie } });
  const work = async (cookie: string, memberId = members.theo): Promise<ChatterWork> => {
    const answer = await get(cookie, memberId);
    expect(answer.statusCode).toBe(200);
    return ChatterWorkSchema.parse(answer.json());
  };
  const month = async (cookie: string) => {
    const read = await work(cookie);
    const period = read.state === 'read' ? read.periods.find((one) => one.days === 30) : undefined;
    if (period === undefined) throw new Error('not read');
    return period;
  };
  /** A session of one of the invented accounts: the owner’s password hash, so that the sign-in is the real one. */
  const as = (name: Name) => signIn(server, `${name.toLowerCase()}@example.test`, PASSWORD);

  beforeAll(async () => {
    test = await createTestDb(inject('pgSuperuserUrl'));
    crm = createFakeCrm();
    crm.setChatterPeriods(() => [line('model_test_01', 100, 25), line('model_test_02', 50, 5)]);
    const config = testConfig({
      DATABASE_URL: test.appUrl,
      DATABASE_SERVICE_URL: test.serviceUrl,
      CREDENTIALS_ENCRYPTION_KEYS: `v1:${Buffer.alloc(32, 9).toString('base64')}`,
    });
    const logger = createLogger(config, new LogSink());
    app = await createApp(config, logger, {
      salesFeeds: { reveal: revealSalesFeed(crm.fetch, FAKE_CRM_BASE_URL) },
    });
    server = await buildServer({ config, logger, routes: app.routes, readiness: app.readiness });
    await createOwner(app.auth, app.db.db, OWNER);
    owner = await signIn(server, OWNER.email, OWNER.password);
    const db = test.admin.db;
    const [secret] = await db.select().from(schema.account);
    if (secret === undefined) throw new Error('no owner account');
    for (const [creatorId, name, model] of [
      [nora, 'Nora', 'model_test_01'],
      [ines, 'Ines', 'model_test_02'],
    ] as const) {
      const platformAccountId = newId(PlatformAccountIdSchema);
      await db.insert(schema.creators).values({
        id: creatorId,
        nameKey: name.toLowerCase(),
        displayName: name,
        timezone: 'Europe/Paris',
      });
      await db
        .insert(schema.platformAccounts)
        .values({ id: platformAccountId, creatorId, platform: 'reveal', handle: name.toLowerCase() });
      await db
        .insert(schema.salesFeedModels)
        .values({ platform: 'reveal', platformModelId: model, platformAccountId, creatorId });
    }
    const people: [Name, 'manager' | 'chatter', string[]][] = [
      ['theo', 'chatter', [nora, ines]],
      ['basile', 'chatter', [nora]],
      ['both', 'manager', [nora, ines]],
      ['onlyNora', 'manager', [nora]],
      ['elsewhere', 'manager', []],
    ];
    for (const [name, teamRole, creatorIds] of people) {
      const id = `user_${name}`;
      await db.insert(schema.user).values({
        id,
        name,
        email: `${name.toLowerCase()}@example.test`,
        emailVerified: true,
        role: 'operator',
        creatorIds,
      });
      await db.insert(schema.account).values({ ...secret, id: `account_${name}`, accountId: id, userId: id });
      await db.insert(schema.teamMembers).values({
        id: members[name],
        userId: id,
        teamRole,
        firstName: 'Prénom',
        lastName: 'Inventé',
        displayName: name,
        country: 'FR',
        timeZone: 'Europe/Paris',
        joinedOn: '2026-10-01',
      });
    }
    await db.insert(schema.salesFeedChatters).values({
      platform: 'reveal',
      platformChatterId: 'chatter_test_01',
      kind: 'member',
      memberId: members.theo,
    });
    const connected = await server.inject({
      method: 'PUT',
      url: '/v1/settings/sales-feeds/reveal/key',
      headers: { cookie: owner, origin: DASHBOARD_ORIGIN },
      payload: { key: FAKE_CRM_KEY },
    });
    expect(connected.statusCode).toBe(200);
  }, 120_000);

  afterAll(async () => {
    await server.close();
    await app.shutdown();
    await crm.app.close();
    await test.close();
  });

  it('waits for a first reading, and says who is linked to no account', async () => {
    expect(await work(owner)).toEqual({ state: 'waiting', failing: false });
    expect(await work(owner, members.basile)).toEqual({ state: 'unlinked' });
  });

  it('reads the four periods once a day, and again while the platform has not finished', async () => {
    crm.setCountTimeout(true);
    await run();
    expect(calls()).toBe(4);
    expect(await month(owner)).toMatchObject({ buyers: null, reply: { kind: 'not_yet' } });
    await test.admin.db
      .update(schema.salesFeedCursors)
      .set({ chatterPeriodsReadAt: new Date(Date.now() - 60 * 60 * 1000) });
    crm.setCountTimeout(false);
    await run();
    expect(calls()).toBe(8);
    await run();
    expect(calls()).toBe(8);
  });

  it('gives the owner the total and each creator, compared once he set his minimum', async () => {
    expect((await month(owner)).buyersChange).toEqual({ kind: 'none' });
    const put = (cookie: string) =>
      server.inject({
        method: 'PUT',
        url: '/v1/scheduling/chatter-work-sample',
        headers: { cookie, origin: DASHBOARD_ORIGIN },
        payload: { minCount: 7 },
      });
    expect((await put(await as('both'))).statusCode).toBe(403);
    expect((await put(owner)).statusCode).toBe(200);
    expect(await month(owner)).toMatchObject({
      buyers: { part: 30, whole: 150 },
      buyersChange: { kind: 'change', by: 0, before: 20 },
      ppv: { part: 20, whole: 80 },
      reply: { kind: 'measured', seconds: 190, under5MinPct: 64 },
      messages: { sent: 600, fromScripts: 60 },
    });
    expect(await month(owner)).toHaveProperty(
      'creators',
      expect.arrayContaining([
        { creatorId: nora, buyers: { part: 25, whole: 100 }, ppv: { part: 10, whole: 40 } },
      ]),
    );
  });

  it('gives a manager his creators alone, and nothing out of his reach', async () => {
    expect((await month(await as('both'))).buyers).toEqual({ part: 30, whole: 150 });
    const hers = await month(await as('onlyNora'));
    expect(hers).toMatchObject({ buyers: { part: 25, whole: 100 }, reply: { kind: 'hidden' } });
    expect(hers.creators.map((one) => one.creatorId)).toEqual([nora]);
    expect((await get(await as('elsewhere'), members.theo)).statusCode).toBe(404);
    expect((await get(await as('both'), members.onlyNora)).statusCode).toBe(404);
    // The base itself keeps the rest from him, not only the route.
    const rows = await withMember(app.db.db, 'user_onlyNora', async (tx) => ({
      totals: await tx.select().from(schema.platformChatterPeriods),
      accounts: await tx.select().from(schema.platformChatterAccountPeriods),
    }));
    expect(rows.totals).toEqual([]);
    expect(new Set(rows.accounts.map((row) => row.creatorId))).toEqual(new Set([nora]));
  });

  it('gives a chatter his own figures without his messages, never another’s', async () => {
    const theo = await as('theo');
    const own = await month(theo);
    expect(own).toMatchObject({ buyers: { part: 30, whole: 150 }, messages: null });
    const mine = await server.inject({ url: '/v1/team/my-platform-work', headers: { cookie: theo } });
    expect(mine.json()).toEqual(await work(theo));
    expect((await get(theo, members.basile)).statusCode).toBe(404);
    expect((await get(await as('basile'), members.theo)).statusCode).toBe(404);
    const others = await withMember(app.db.db, 'user_basile', async (tx) => [
      ...(await tx.select().from(schema.platformChatterPeriods)),
      ...(await tx.select().from(schema.platformChatterAccountPeriods)),
    ]);
    expect(others).toEqual([]);
    expect((await server.inject({ url: `/v1/team/members/${members.theo}/platform-work` })).statusCode).toBe(
      401,
    );
  });

  it('keeps the last figures when the platform does not answer, and says it', async () => {
    await test.admin.db
      .update(schema.salesFeedCursors)
      .set({ chatterPeriodsComplete: false, chatterPeriodsReadAt: new Date(Date.now() - 60 * 60 * 1000) });
    crm.breakChatterPeriods(1);
    await run();
    expect(await work(owner)).toMatchObject({ state: 'read', failing: true });
    expect((await month(owner)).buyers).toEqual({ part: 30, whole: 150 });
    const [key] = await test.admin.db.select().from(schema.salesFeedCredentials);
    expect(key?.state).toBe('connected');
  });
});
