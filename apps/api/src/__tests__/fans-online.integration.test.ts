import {
  ContentDropIdSchema,
  CreatorIdSchema,
  FansOnlineSchema,
  newId,
  PlatformAccountIdSchema,
  ReleaseIdSchema,
  TeamMemberIdSchema,
  type CreatorId,
} from '@impera/contracts';
import { eq, schema, withCreatorAccount } from '@impera/db';
import { createTestDb, type TestDb } from '@impera/db/testing';
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it, vi } from 'vitest';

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
const MODEL = 'model_test_01';
const PARIS = 'Europe/Paris';
const QUARTER = 15 * 60_000;
const DAY = 96 * QUARTER;
/** A Monday at midnight in Paris. */
const MONDAY = new Date('2026-11-01T23:00:00.000Z');
type Who = 'owner' | 'manager' | 'stranger' | 'chatter' | 'nora';

/**
 * « Ses fans en ligne » (Charles, 26/12/2026): the count by the real job, table and adapter on FakeReveal, then her week
 * and who may read it. Every number is invented (ADR 0010).
 */
describe('her fans online', () => {
  let test: TestDb;
  let app: App;
  let server: Server;
  let crm: FakeCrm;
  let logger: ReturnType<typeof createLogger>;
  let config: ReturnType<typeof testConfig>;
  const sink = new LogSink();
  let now = MONDAY;
  const nora: CreatorId = newId(CreatorIdSchema);
  const account = newId(PlatformAccountIdSchema);
  const cookies = new Map<Who, string>();
  const ids = new Map<Who, string>();

  const count = () => app.modules.connectors.jobs.countOnlineFans(logger);
  const rows = () =>
    test.admin.db
      .select({ at: schema.fansOnlineCounts.at, online: schema.fansOnlineCounts.online })
      .from(schema.fansOnlineCounts)
      .orderBy(schema.fansOnlineCounts.at);
  const call = (who: Who, creatorId = nora) =>
    server.inject({
      method: 'GET',
      url: `/v1/creators/${creatorId}/fans-online`,
      headers: { cookie: cookies.get(who) ?? '' },
    });
  const page = async (who: Who = 'owner') => FansOnlineSchema.parse((await call(who)).json());
  /** `days` days counted from that Monday, 40 fans at nine in the evening and 10 otherwise. */
  const counted = (days: number) =>
    test.admin.db.insert(schema.fansOnlineCounts).values(
      Array.from({ length: days * 96 }, (_, index) => ({
        creatorId: nora,
        platformAccountId: account,
        at: new Date(MONDAY.getTime() + index * QUARTER),
        online: Math.floor((index % 96) / 4) === 21 ? 40 : 10,
      })),
    );

  async function person(who: Exclude<Who, 'owner'>, teamRole: 'manager' | 'chatter' | null, hers: boolean) {
    const email = `${who}@example.test`;
    const { userId } = await createOwner(app.auth, app.db.db, { email, name: who, password: PASSWORD });
    await test.admin.db
      .update(schema.user)
      .set({ role: teamRole === null ? 'creator' : 'operator', creatorIds: hers ? [nora] : [] })
      .where(eq(schema.user.id, userId));
    if (teamRole !== null)
      await test.admin.db.insert(schema.teamMembers).values({
        id: newId(TeamMemberIdSchema),
        userId,
        teamRole,
        firstName: 'Prénom',
        lastName: 'Inventé',
        displayName: `Membre ${who}`,
        country: 'BJ',
        timeZone: 'Africa/Porto-Novo',
        joinedOn: '2026-01-01',
      });
    ids.set(who, userId);
    cookies.set(who, await signIn(server, email, PASSWORD));
  }

  beforeAll(async () => {
    test = await createTestDb(inject('pgSuperuserUrl'));
    crm = createFakeCrm();
    config = testConfig({
      DATABASE_URL: test.appUrl,
      DATABASE_SERVICE_URL: test.serviceUrl,
      CREDENTIALS_ENCRYPTION_KEYS: `v1:${Buffer.alloc(32, 9).toString('base64')}`,
      REVEAL_FANS_ONLINE: 'on',
    });
    logger = createLogger(config, sink);
    app = await createApp(config, logger, {
      salesFeeds: { reveal: revealSalesFeed(crm.fetch, FAKE_CRM_BASE_URL) },
      connectorsClock: () => now,
    });
    server = await buildServer({ config, logger, routes: app.routes, readiness: app.readiness });
    const { db } = test.admin;
    await db
      .insert(schema.creators)
      .values({ id: nora, nameKey: nora, displayName: 'Nora', timezone: PARIS });
    await db.insert(schema.platformAccounts).values({
      id: account,
      creatorId: nora,
      platform: 'reveal',
      handle: 'creatrice_test',
      sessionOwner: MODEL,
      sessionState: 'valid',
    });
    await db.insert(schema.salesFeedModels).values({
      platform: 'reveal',
      platformModelId: MODEL,
      platformAccountId: account,
      creatorId: nora,
    });
    const { userId } = await createOwner(app.auth, app.db.db, {
      email: 'owner@example.test',
      name: 'Owner',
      password: PASSWORD,
    });
    ids.set('owner', userId);
    cookies.set('owner', await signIn(server, 'owner@example.test', PASSWORD));
    const connected = await server.inject({
      method: 'PUT',
      url: '/v1/settings/sales-feeds/reveal/key',
      headers: { cookie: cookies.get('owner') ?? '', origin: DASHBOARD_ORIGIN },
      payload: { key: FAKE_CRM_KEY },
    });
    expect(connected.statusCode, connected.body).toBe(200);
    await person('manager', 'manager', true);
    await person('stranger', 'manager', false);
    await person('chatter', 'chatter', true);
    await person('nora', null, true);
  });

  beforeEach(async () => {
    now = MONDAY;
    crm.restore();
    await test.admin.db.delete(schema.fansOnlineCounts);
  });

  afterAll(async () => {
    await server.close();
    await app.shutdown();
    await crm.app.close();
    await test.close();
  });

  it('counts them once a quarter of an hour, every page, and leaves a hole where Reveal did not answer', async () => {
    crm.setOnlineFans(MODEL, 47);
    now = new Date(MONDAY.getTime() + 4_000);
    await count();
    // Run twice in the same quarter: the first count stays.
    crm.setOnlineFans(MODEL, 3);
    await count();
    now = new Date(MONDAY.getTime() + QUARTER);
    crm.rateLimit(1, 30);
    await count();
    now = new Date(MONDAY.getTime() + 2 * QUARTER);
    crm.setOnlineFans(MODEL, 0);
    await count();
    expect(await rows()).toEqual([
      { at: MONDAY, online: 47 },
      { at: new Date(MONDAY.getTime() + 2 * QUARTER), online: 0 },
    ]);
    expect(await page()).toMatchObject({
      since: '2026-11-02',
      answersOn: '2026-11-09',
      weeks: 0,
      days: [],
      refused: false,
    });
    // Never who.
    expect(JSON.stringify(sink.lines)).not.toContain('member_test_');
  });

  it('asks Reveal nothing until the switch is on', async () => {
    const asked = vi.fn(crm.fetch);
    const off = await createApp({ ...config, REVEAL_FANS_ONLINE: 'off' }, logger, {
      salesFeeds: { reveal: revealSalesFeed(asked, FAKE_CRM_BASE_URL) },
      connectorsClock: () => now,
    });
    await off.modules.connectors.jobs.countOnlineFans(logger);
    await off.shutdown();
    expect(asked).not.toHaveBeenCalled();
    expect(await rows()).toEqual([]);
    expect(testConfig({ DATABASE_URL: test.appUrl }).REVEAL_FANS_ONLINE).toBe('off');
  });

  it('says the key is refused, until it counts again', async () => {
    crm.setOnlineFans(MODEL, 5);
    await counted(7);
    now = new Date(MONDAY.getTime() + 7 * DAY);
    crm.revoke();
    await count();
    expect(await page()).toMatchObject({ weeks: 1, refused: true, stoppedOn: null });
    now = new Date(MONDAY.getTime() + 9 * DAY);
    expect(await page()).toMatchObject({ weeks: 1, refused: true, stoppedOn: '2026-11-08' });
    crm.restore();
    await count();
    expect(await page()).toMatchObject({ refused: false, stoppedOn: null });
  });

  it('sets apart the hour after a Mass DM Impera knows went out', async () => {
    await counted(7);
    now = new Date(MONDAY.getTime() + 7 * DAY);
    const { db } = test.admin;
    const dropId = newId(ContentDropIdSchema);
    const releaseId = newId(ReleaseIdSchema);
    await db.insert(schema.contentDrops).values({
      id: dropId,
      creatorId: nora,
      category: 'feed_shoot',
      createdBy: ids.get('owner') ?? '',
    });
    await db.insert(schema.releases).values({
      id: releaseId,
      creatorId: nora,
      sourceDropId: dropId,
      title: 'Séance inventée',
      audience: 'fans',
      day: '2026-11-02',
      context: 'Un contexte inventé',
    });
    // At nine that Monday evening.
    await db.insert(schema.releaseParts).values({
      releaseId,
      creatorId: nora,
      kind: 'mass_dm',
      at: new Date(MONDAY.getTime() + 21 * 4 * QUARTER),
      text: 'Un mot inventé',
      dropId,
      state: 'scheduled',
    });
    expect((await page()).days[0]?.hours[21]).toBe(40);
    await db.update(schema.releaseParts).set({ state: 'online' });
    const { days } = await page();
    expect(days.map((day) => day.hours[21])).toEqual([null, 40, 40, 40, 40, 40, 40]);
    await db.delete(schema.releaseParts);
  });

  it('never counts another model’s fans for her', async () => {
    const own = async (sessionOwner: string) => {
      await test.admin.db.update(schema.platformAccounts).set({ sessionOwner });
    };
    await own('model_test_09');
    await count();
    await own(MODEL);
    expect(await rows()).toEqual([]);
  });

  it('gives her week on her clock, to the owner and her manager only', async () => {
    await counted(14);
    now = new Date(MONDAY.getTime() + 14 * DAY);
    const read = await page();
    expect(read).toMatchObject({ timeZone: PARIS, weeks: 2, answersOn: null });
    expect(read.days.map((day) => day.hours.indexOf(40))).toEqual([21, 21, 21, 21, 21, 21, 21]);
    expect(await page('manager')).toEqual(read);
    for (const who of ['stranger', 'chatter', 'nora'] as const)
      expect((await call(who)).statusCode, who).toBe(403);
    expect((await call('manager', newId(CreatorIdSchema))).statusCode).toBe(403);
    // Not hers to read below the route either.
    const seen = await withCreatorAccount(test.app.db, ids.get('nora') ?? '', (tx) =>
      tx.select().from(schema.fansOnlineCounts),
    );
    expect(seen).toEqual([]);
  });
});
