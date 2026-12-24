import {
  calendarDayAt,
  CreatorIdSchema,
  FanBoostIdSchema,
  FanSourcesReadSchema,
  newId,
  PlatformAccountIdSchema,
  RedirectLinkIdSchema,
  TeamMemberIdSchema,
  type FanSourcesRead,
} from '@impera/contracts';
import { eq, schema, sql, withTenantMember } from '@impera/db';
import { createTestDb, type TestDb } from '@impera/db/testing';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { z } from 'zod';

import { createOwner } from '../auth';
import { createApp, type App } from '../composition-root';
import { createLogger } from '../logger';
import { addDays } from '../modules/connectors/domain/daily-stats';
import { createDrizzleLinkHourStore } from '../modules/connectors/infra/db/link-hours-store';
import { buildServer, type Server } from '../server';

import { testConfig } from './support/config';
import { LogSink } from './support/log-sink';
import { DASHBOARD_ORIGIN, signIn } from './support/sign-in';

const OWNER = { email: 'owner@example.test', name: 'Owner', password: 'correct horse battery' };

/**
 * « D'où viennent les fans » (ADR 0207) through the real app: what the owner reads and notes, and that nobody else
 * does. People, links, amounts and settings are invented (ADR 0010).
 */
describe('fan sources (ADR 0207)', () => {
  let test: TestDb;
  let app: App;
  let server: Server;
  let owner: string;
  let ownerId: string;
  const nora = newId(CreatorIdSchema);
  const ines = newId(CreatorIdSchema);
  const noraAccount = newId(PlatformAccountIdSchema);
  const inesAccount = newId(PlatformAccountIdSchema);
  const story = newId(RedirectLinkIdSchema);
  const inesStory = newId(RedirectLinkIdSchema);
  const boostId = newId(FanBoostIdSchema);
  const today = calendarDayAt(new Date(), 'Europe/Paris');
  const yesterday = addDays(today, -1);
  const members = { manager: 'user_manager', chatter: 'user_chatter', creator: 'user_creator' };

  const call = (
    method: 'GET' | 'PUT' | 'PATCH' | 'DELETE',
    path: string,
    body?: object,
    options: { cookie?: string; creatorId?: string } = {},
  ) =>
    server.inject({
      method,
      url: `/v1/creators/${options.creatorId ?? nora}/fan-sources${path}`,
      headers: { cookie: options.cookie ?? owner, origin: DASHBOARD_ORIGIN },
      ...(body !== undefined && { payload: body }),
    });
  const read = async (days = 30): Promise<FanSourcesRead> => {
    const response = await call('GET', `?days=${String(days)}`);
    expect(response.statusCode, response.body).toBe(200);
    return FanSourcesReadSchema.parse(response.json());
  };
  const codeOf = (body: string) =>
    z.object({ error: z.object({ code: z.string() }) }).parse(JSON.parse(body)).error.code;

  beforeAll(async () => {
    test = await createTestDb(inject('pgSuperuserUrl'));
    const config = testConfig({ DATABASE_URL: test.appUrl, DATABASE_SERVICE_URL: test.serviceUrl });
    const logger = createLogger(config, new LogSink());
    app = await createApp(config, logger);
    server = await buildServer({ config, logger, routes: app.routes, readiness: app.readiness });
    ({ userId: ownerId } = await createOwner(app.auth, app.db.db, OWNER));
    owner = await signIn(server, OWNER.email, OWNER.password);
    const { db } = test.admin;
    await db.insert(schema.creators).values([
      { id: nora, nameKey: 'nora', displayName: 'Nora', timezone: 'Europe/Paris' },
      { id: ines, nameKey: 'ines', displayName: 'Ines', timezone: 'Europe/Paris' },
    ]);
    await db.insert(schema.platformAccounts).values([
      { id: noraAccount, creatorId: nora, platform: 'reveal', handle: 'creatrice_test' },
      { id: inesAccount, creatorId: ines, platform: 'reveal', handle: 'creatrice_test_2' },
    ]);
    for (const [id, role, teamRole] of [
      [members.manager, 'operator', 'manager'],
      [members.chatter, 'operator', 'chatter'],
      [members.creator, 'creator', null],
    ] as const) {
      await db
        .insert(schema.user)
        .values({ id, name: id, email: `${id}@example.test`, role, creatorIds: [nora] });
      if (teamRole !== null)
        await db.insert(schema.teamMembers).values({
          id: newId(TeamMemberIdSchema),
          userId: id,
          teamRole,
          firstName: 'Prénom',
          lastName: 'Inventé',
          displayName: id,
          country: 'FR',
          timeZone: 'Europe/Paris',
          joinedOn: '2026-10-01',
        });
    }
    const readAt = new Date();
    const link = (platformLinkId: string, creatorId: string, platformAccountId: string) => ({
      platform: 'reveal',
      platformLinkId,
      creatorId,
      platformAccountId,
      name: platformLinkId,
      linkCreatedAt: new Date('2026-01-01T00:00:00.000Z'),
      clicks: 900,
      newSubscribers: 50,
      paidSubscribers: 5,
      revenueInclVat: 20_000,
      revenueNet: 10_000,
      readAt,
    });
    await db
      .insert(schema.platformTrackingLinks)
      .values([
        link('link_a', nora, noraAccount),
        link('link_b', nora, noraAccount),
        link('link_ines', ines, inesAccount),
      ]);
    const day = (platformLinkId: string, creatorId: string, on: string, newSubscribers: number) => ({
      platform: 'reveal',
      platformLinkId,
      creatorId,
      day: on,
      clicks: 40,
      newSubscribers,
      revenueInclVat: 9000,
      revenueNet: 6000,
      readAt,
    });
    await db
      .insert(schema.platformTrackingLinkDays)
      .values([
        day('link_a', nora, addDays(today, -40), 5),
        day('link_a', nora, yesterday, 12),
        day('link_b', nora, yesterday, 8),
        day('link_ines', ines, yesterday, 500),
      ]);
    await db.insert(schema.platformDailyStats).values(
      (
        [
          [nora, noraAccount, yesterday, 30],
          [nora, noraAccount, addDays(yesterday, -7), 10],
          [ines, inesAccount, yesterday, 700],
        ] as const
      ).map(([creatorId, platformAccountId, on, newSubscribers]) => ({
        platform: 'reveal',
        platformAccountId,
        creatorId,
        day: on,
        newSubscribers,
        activeSubscribers: 100,
        ppvPurchased: 0,
        readAt,
      })),
    );
    await db.insert(schema.redirectLinks).values([
      {
        id: story,
        creatorId: nora,
        name: 'Story',
        url: 'https://liens.example/story',
        placement: 'story_daily',
      },
      {
        id: inesStory,
        creatorId: ines,
        name: 'Story',
        url: 'https://liens.example/ines',
        placement: 'story_daily',
      },
    ]);
    await db.insert(schema.redirectLinkHours).values({
      id: newId(z.uuid().brand<'HourId'>()),
      creatorId: nora,
      linkId: story,
      hour: new Date(`${yesterday}T10:00:00.000Z`),
      pageviews: 90,
      clicks: 60,
      robots: 3,
      closed: false,
      readAt,
    });
  }, 120_000);

  afterAll(async () => {
    await server.close();
    await app.shutdown();
    await test.close();
  });

  it('asks for a place first: nothing is attributed to a link without one', async () => {
    const before = await read();
    expect(before.answer).toEqual({ state: 'unplaced' });
    expect(before).toMatchObject({ totalFans: 40, unlinkedFans: 40, sources: [] });
    expect(before.links.map((one) => one.platformLinkId).sort()).toEqual(['link_a', 'link_b']);
    // Another creator's figures never come in, and the bonus counts every link of hers.
    expect(before.visibility).toMatchObject({ fans: 20, percent: 20, fansToNext: 10 });
  });

  it('names the best source once the places, the minimum and the hours are there', async () => {
    expect((await call('PUT', '/links/reveal/link_a', { placement: 'instagram' })).statusCode).toBe(204);
    expect((await call('PUT', '/links/reveal/link_b', { placement: 'x' })).statusCode).toBe(204);
    expect((await read()).answer).toEqual({ state: 'minimum_missing' });
    expect((await call('PATCH', '/settings', { minimumFans: 3 })).statusCode).toBe(204);
    expect((await read()).answer).toEqual({ state: 'hours_missing', sources: ['instagram', 'x'] });
    const hours = [
      { source: 'instagram', minutesPerWeek: 600 },
      { source: 'x', minutesPerWeek: 60 },
    ];
    expect((await call('PUT', '/hours', { hours })).statusCode).toBe(204);
    const { answer, sources, unlinkedFans } = await read(7);
    expect(answer).toEqual({ state: 'ready', ranking: ['x', 'instagram'] });
    expect(sources.map((one) => [one.source, one.fans, one.netPerHourMinor])).toEqual([
      ['instagram', 12, 600],
      ['x', 8, 6000],
    ]);
    expect(unlinkedFans).toBe(10);
    // Taken back, one alone: the other keeps his.
    await call('PUT', '/hours', { hours: [{ source: 'x', minutesPerWeek: null }] });
    expect((await read()).answer).toEqual({ state: 'hours_missing', sources: ['x'] });
  });

  it('keeps the place through the settings’ partial writes, and refuses a day to come', async () => {
    const discover = { rank: 14, day: yesterday };
    expect((await call('PATCH', '/settings', { discover, lastPublicPostOn: today })).statusCode).toBe(204);
    expect((await read()).settings).toEqual({ minimumFans: 3, lastPublicPostOn: today, discover });
    await call('PATCH', '/settings', { discover: null });
    expect((await read()).settings).toEqual({ minimumFans: 3, lastPublicPostOn: today, discover: null });
    const refused = await call('PATCH', '/settings', { lastPublicPostOn: addDays(today, 1) });
    expect([refused.statusCode, codeOf(refused.body)]).toEqual([422, 'fan_sources_day_unprocessable']);
    expect((await call('PATCH', '/settings', {})).statusCode).toBe(400);
  });

  it('notes a boost once however often it is sent, corrects it, and takes it back', async () => {
    const boost = { kind: 'feed', day: yesterday, paidMinor: 4000 };
    for (let sent = 0; sent < 2; sent += 1)
      expect((await call('PUT', `/boosts/${boostId}`, boost)).statusCode).toBe(204);
    expect((await read()).boosts).toEqual([
      {
        id: boostId,
        ...boost,
        result: { fans: 30, usualFans: 10, weeks: 1, extraFans: 20, costPerFanMinor: 200 },
      },
    ]);
    await call('PUT', `/boosts/${boostId}`, { ...boost, paidMinor: 6000 });
    expect((await read()).boosts[0]?.result?.costPerFanMinor).toBe(300);
    // The same id in another creator is another boost: hers is not touched.
    expect((await call('PUT', `/boosts/${boostId}`, boost, { creatorId: ines })).statusCode).toBe(204);
    expect((await call('DELETE', `/boosts/${boostId}`)).statusCode).toBe(204);
    expect((await read()).boosts).toEqual([]);
    expect(codeOf((await call('DELETE', `/boosts/${boostId}`)).body)).toBe('fan_boost_not_found');
    const kept = await test.admin.db.select().from(schema.fanBoosts);
    expect(kept.map((row) => row.creatorId)).toEqual([ines]);
  });

  it('follows a redirect link to its tracking link, hers only', async () => {
    const store = createDrizzleLinkHourStore(app.db.db, test.admin.db);
    expect(await store.trackingAddresses(ines)).toEqual([
      { platform: 'reveal', platformLinkId: 'link_ines', url: null },
    ]);
    const leadsTo = {
      kind: 'tracking_link',
      link: { platform: 'reveal', platformLinkId: 'link_a' },
    } as const;
    expect((await read()).redirects[0]?.leadsTo).toBeNull();
    // Written under one creator, never on another's link.
    await store.recordTrail(ines, story, {
      direct: true,
      end: { kind: 'telegram' },
      fed: false,
      relays: false,
    });
    expect((await read()).redirects[0]?.leadsTo).toBeNull();
    await store.recordTrail(nora, story, { direct: false, end: leadsTo, fed: false, relays: false });
    const { redirects, lanes, sources, days } = await read();
    expect(redirects).toEqual([
      {
        id: story,
        name: 'Story',
        enabled: true,
        placement: 'story_daily',
        leadsTo,
        read: { from: yesterday, visits: 90, clicks: 60 },
      },
    ]);
    expect(
      lanes.map((one) => [one.source, one.places, one.visits, one.clicks, one.arrivedSinceRead]),
    ).toEqual([
      ['instagram', ['story_daily'], 90, 60, 40],
      ['x', [], null, null, null],
    ]);
    // Ten in the morning, UTC: the day and the hour are the platform's.
    const hour = Number(
      new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', hour: 'numeric', hourCycle: 'h23' })
        .formatToParts(new Date(`${yesterday}T10:00:00.000Z`))
        .find((part) => part.type === 'hour')?.value,
    );
    expect(
      sources[0]?.clicksByHour?.map((clicks, i) => (clicks > 0 ? i : null)).filter((i) => i !== null),
    ).toEqual([hour]);
    expect(days.at(-2)?.visits).toEqual([{ place: 'story_daily', visits: 90 }]);
    // A direct link has no button: its visits, robots left out, are its clicks.
    await store.recordTrail(nora, story, { direct: true, end: leadsTo, fed: false, relays: false });
    expect((await read()).redirects[0]?.read).toEqual({ from: yesterday, visits: 90, clicks: 90 });
    // Telegram stands between the two: nothing is compared.
    await store.recordTrail(nora, story, {
      direct: false,
      end: { kind: 'telegram' },
      fed: false,
      relays: false,
    });
    const telegram = await read();
    expect(telegram.redirects[0]?.leadsTo).toEqual({ kind: 'telegram' });
    expect(telegram.lanes.map((one) => [one.end, one.visits])).toEqual([
      ['platform', null],
      ['platform', null],
      ['telegram', 90],
    ]);
    expect(codeOf((await call('PUT', '/links/reveal/link_ines', { placement: 'x' })).body)).toBe(
      'tracking_link_not_found',
    );
  });

  it('is closed to everybody else, by the routes and by the base', async () => {
    for (const cookie of ['', 'not-a-session'])
      expect((await call('GET', '', undefined, { cookie })).statusCode).toBe(401);
    expect((await call('GET', '', undefined, { creatorId: newId(CreatorIdSchema) })).statusCode).toBe(403);
    for (const [email, role] of [
      ['refus.manager@example.test', 'operator'],
      ['refus.creatrice@example.test', 'creator'],
    ] as const) {
      const { userId } = await createOwner(app.auth, app.db.db, { ...OWNER, email });
      await test.admin.db
        .update(schema.user)
        .set({ role, creatorIds: [nora] })
        .where(eq(schema.user.id, userId));
      const cookie = await signIn(server, email, OWNER.password);
      expect((await call('GET', '', undefined, { cookie })).statusCode).toBe(403);
      expect((await call('DELETE', `/boosts/${boostId}`, undefined, { cookie })).statusCode).toBe(403);
    }
    const tables = ['fan_boosts', 'fan_source_hours', 'fan_source_settings'];
    const seen = (userId: string, creatorId: string) =>
      withTenantMember(app.db.db, creatorId, userId, async (tx) => {
        const counts: number[] = [];
        for (const table of tables) {
          const { rows } = await tx.execute<{ n: number }>(
            sql`select count(*)::int as n from ${sql.identifier(table)}`,
          );
          counts.push(rows[0]?.n ?? -1);
        }
        return counts;
      });
    expect(await seen(ownerId, nora)).toEqual([0, 2, 1]);
    expect(await seen(ownerId, ines)).toEqual([1, 0, 0]);
    for (const userId of Object.values(members)) {
      expect(await seen(userId, nora)).toEqual([0, 0, 0]);
      expect(await seen(userId, ines)).toEqual([0, 0, 0]);
      const placed = await withTenantMember(app.db.db, nora, userId, (tx) =>
        tx.update(schema.platformTrackingLinks).set({ placement: 'other' }).returning(),
      );
      expect(placed).toEqual([]);
    }
  });
});
