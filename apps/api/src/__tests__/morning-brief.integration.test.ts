import { randomBytes } from 'node:crypto';

import {
  CreatorIdSchema,
  CreatorMorningReadSchema,
  CreatorMorningSettingsReadSchema,
  MorningBriefReadSchema,
  MorningBriefSettingsSchema,
  newId,
  PlatformAccountIdSchema,
  SalesLineIdSchema,
} from '@impera/contracts';
import { encryptSecret, eq, parseEncryptionKeys, schema, withMember } from '@impera/db';
import { createTestDb, type TestDb } from '@impera/db/testing';
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';

import { createOwner } from '../auth';
import { createApp, type App } from '../composition-root';
import { createLogger } from '../logger';
import { buildServer, type Server } from '../server';

import { testConfig } from './support/config';
import { DASHBOARD_ORIGIN, signIn } from './support/sign-in';
import { giveTeamPlace } from './support/team-place';

const PASSWORD = 'correct horse battery';
const BRIEF = '/v1/morning-brief';
/** Monday 21 December, 10:00 in Paris: yesterday is Sunday 20 December. */
const NOW = new Date('2026-12-21T09:00:00Z');
const KEYS = `v1:${randomBytes(32).toString('base64')}`;
const ON = { enabled: true, hour: 9, silentFromDays: 2 };

/** « Ton point du matin » (ADR 0202) through the real app. Invented people and figures only (ADR 0010). */
describe('/v1/morning-brief', () => {
  let test: TestDb;
  let app: App;
  let server: Server;
  let now = NOW;
  let ownerId = '';
  let otherId = '';
  let linaId = '';
  let mayaId = '';
  const lina = newId(CreatorIdSchema);
  const maya = newId(CreatorIdSchema);
  const cookies = { owner: '', other: '', manager: '', creator: '', maya: '' };

  const call = (method: 'GET' | 'PUT', url: string, who: keyof typeof cookies, body?: object) =>
    server.inject({
      method,
      url,
      headers: { cookie: cookies[who], origin: DASHBOARD_ORIGIN },
      ...(body === undefined ? {} : { payload: body }),
    });
  const brief = async (who: keyof typeof cookies = 'owner') => {
    const response = await call('GET', BRIEF, who);
    expect(response.statusCode, response.body).toBe(200);
    return MorningBriefReadSchema.parse(response.json()).brief;
  };
  const set = async (settings: object, who: keyof typeof cookies = 'owner') => {
    expect((await call('PUT', `${BRIEF}/settings`, who, settings)).statusCode).toBe(200);
  };

  async function account(email: string, patch: Partial<typeof schema.user.$inferInsert>) {
    const { userId } = await createOwner(app.auth, app.db.db, { email, name: email, password: PASSWORD });
    await test.admin.db.update(schema.user).set(patch).where(eq(schema.user.id, userId));
    if (patch.role === 'operator') await giveTeamPlace(test.admin.db, userId);
    return { userId, cookie: await signIn(server, email, PASSWORD) };
  }

  let position = 0;
  async function sale(creatorId: typeof lina, at: string, gross: number, chatter: string | null = null) {
    position += 1;
    const id = `sale_${String(position)}`;
    const [accountRow] = await test.admin.db
      .select()
      .from(schema.platformAccounts)
      .where(eq(schema.platformAccounts.creatorId, creatorId));
    if (accountRow === undefined) throw new Error('no account');
    await test.admin.db.insert(schema.platformSales).values({
      id: newId(SalesLineIdSchema),
      creatorId,
      platformAccountId: accountRow.id,
      platform: 'reveal',
      platformSaleId: id,
      event: 'sale',
      saleType: 'ppv',
      status: 'paid',
      occurredAt: new Date(at),
      platformModelId: `model_${creatorId}`,
      platformChatterId: chatter,
      platformFanId: 'fan_test_01',
      currency: 'EUR',
      grossInclVatMinor: gross,
      grossExclVatMinor: gross,
      netMinor: gross,
      agencyMinor: 0,
      creatorMinor: gross,
      position: String(position).padStart(6, '0'),
      inputsHash: `hash-${id}`,
    });
  }
  const readAt = (at: string, state: 'connected' | 'needs_reconnect' = 'connected') =>
    Promise.all([
      test.admin.db
        .insert(schema.salesFeedCursors)
        .values({ platform: 'reveal', readAt: new Date(at) })
        .onConflictDoUpdate({ target: schema.salesFeedCursors.platform, set: { readAt: new Date(at) } }),
      test.admin.db
        .insert(schema.salesFeedCredentials)
        .values({
          platform: 'reveal',
          keyCiphertext: encryptSecret('invented-key', parseEncryptionKeys(KEYS), 'sales_feed:reveal'),
          keyVersion: 'v1',
          state,
          verifiedAt: new Date('2026-12-01T00:00:00Z'),
        })
        .onConflictDoUpdate({ target: schema.salesFeedCredentials.platform, set: { state } }),
    ]);

  beforeAll(async () => {
    test = await createTestDb(inject('pgSuperuserUrl'));
    const config = testConfig({
      DATABASE_URL: test.appUrl,
      DATABASE_SERVICE_URL: test.serviceUrl,
      // Push on, so that the notice is asked; no device: it is only kept in the inbox.
      CREDENTIALS_ENCRYPTION_KEYS: KEYS,
    });
    app = await createApp(config, createLogger(config), { briefClock: () => now });
    server = await buildServer({
      config,
      logger: createLogger(config),
      routes: app.routes,
      readiness: app.readiness,
    });
    for (const [id, name] of [
      [lina, 'Lina Test'],
      [maya, 'Maya Démo'],
    ] as const) {
      const accountId = newId(PlatformAccountIdSchema);
      await test.admin.db
        .insert(schema.creators)
        .values({ id, nameKey: id, displayName: name, timezone: 'Europe/Paris' });
      await test.admin.db
        .insert(schema.platformAccounts)
        .values({ id: accountId, creatorId: id, platform: 'reveal', handle: name });
      await test.admin.db.insert(schema.salesFeedModels).values({
        platform: 'reveal',
        platformModelId: `model_${id}`,
        platformAccountId: accountId,
        creatorId: id,
      });
    }
    await test.admin.db
      .insert(schema.salesFeedChatters)
      .values({ platform: 'reveal', platformChatterId: 'agent_test', kind: 'agent' });
    // Two Sundays before, then the week: Maya sells on two days, not yesterday.
    await sale(lina, '2026-12-06T12:00:00Z', 2_000);
    await sale(lina, '2026-12-13T12:00:00Z', 4_000);
    await sale(maya, '2026-12-15T12:00:00Z', 1_500);
    await sale(maya, '2026-12-17T12:00:00Z', 1_500);
    // Yesterday in Paris from 23:00 UTC the evening before to 22:59 UTC: one at each end, one of the agent.
    await sale(lina, '2026-12-19T23:30:00Z', 1_000, 'agent_test');
    await sale(lina, '2026-12-20T22:30:00Z', 6_000);
    // Since midnight.
    await sale(lina, '2026-12-20T23:30:00Z', 700, 'agent_test');

    ({ userId: ownerId, cookie: cookies.owner } = await account('owner@example.test', { role: 'owner' }));
    ({ userId: otherId, cookie: cookies.other } = await account('other@example.test', { role: 'owner' }));
    cookies.manager = (
      await account('manager@example.test', { role: 'operator', creatorIds: [lina, maya] })
    ).cookie;
    ({ userId: linaId, cookie: cookies.creator } = await account('lina@example.test', {
      role: 'creator',
      creatorIds: [lina],
    }));
    ({ userId: mayaId, cookie: cookies.maya } = await account('maya@example.test', {
      role: 'creator',
      creatorIds: [maya],
    }));
  });

  beforeEach(async () => {
    now = NOW;
    await test.admin.db.delete(schema.morningBriefSettings);
    await test.admin.db.delete(schema.notificationDeliveries);
    await readAt('2026-12-21T08:50:00Z');
  });

  afterAll(async () => {
    await server.close();
    await app.shutdown();
    await test.close();
  });

  it('is off for everyone at the start: no card, no notice', async () => {
    const settings = await call('GET', `${BRIEF}/settings`, 'owner');
    expect(MorningBriefSettingsSchema.parse(settings.json())).toEqual({
      enabled: false,
      hour: 9,
      silentFromDays: null,
    });
    expect(await brief()).toBeNull();
    expect(await app.modules.morningBrief.jobs.announce(NOW)).toEqual({ kind: 'rung', asked: 0 });
  });

  it('gives yesterday from the register, in the sales’ zone', async () => {
    await set(ON);
    const read = await brief();
    expect(read).toMatchObject({
      day: '2026-12-20',
      reading: { complete: true, stopped: false },
      totalMinor: 7_000,
      usual: { averageMinor: 3_000, weeks: 2 },
      pace: null,
      since: { revenueMinor: 700, agent: { sales: 1, creatorIds: [lina] } },
    });
    expect(
      read?.creators.map((one) => [one.name, one.revenueMinor, one.sales, one.agentSales, one.silent]),
    ).toEqual([
      ['Maya Démo', 0, 0, 0, true],
      ['Lina Test', 7_000, 2, 1, false],
    ]);
    expect(JSON.stringify(read)).not.toMatch(/fan_test|agent_test/u);
  });

  it('reads the objective of the month on the same figures as the Dashboard', async () => {
    const url = `/v1/dashboard/agency/objectives/${lina}/2026-12-01`;
    expect((await call('PUT', url, 'owner', { amountMinor: 24_000 })).statusCode).toBeLessThan(300);
    await set(ON);
    // 240 € less Lina's 130 € at the end of yesterday, over the 11 days left.
    expect((await brief())?.pace).toEqual({ month: '2026-12-01', perDayMinor: 1_000 });
    await test.admin.db.delete(schema.creatorRevenueObjectives);
  });

  it('says a late or stopped reading rather than a creator without sales', async () => {
    await set(ON);
    await readAt('2026-12-20T20:40:00Z');
    const late = await brief();
    expect(late?.reading).toMatchObject({ complete: false, stopped: false });
    expect(late?.creators.some((one) => one.silent)).toBe(false);
    await readAt('2026-12-20T20:40:00Z', 'needs_reconnect');
    expect((await brief())?.reading.stopped).toBe(true);
  });

  it('waits for his hour, and goes with « C’est vu » until the next morning, for him alone', async () => {
    await set(ON);
    await set(ON, 'other');
    now = new Date('2026-12-21T07:59:00Z');
    expect(await brief()).toBeNull();
    now = NOW;
    expect((await call('PUT', `${BRIEF}/seen`, 'owner', { day: '2026-12-21' })).statusCode).toBe(422);
    expect((await call('PUT', `${BRIEF}/seen`, 'owner', { day: '2026-12-20' })).statusCode).toBe(204);
    // Replayed, or an older card on another device: nothing comes back.
    expect((await call('PUT', `${BRIEF}/seen`, 'owner', { day: '2026-12-19' })).statusCode).toBe(204);
    expect(await brief()).toBeNull();
    expect(await brief('other')).not.toBeNull();
    // Changing a setting does not bring it back.
    await set({ ...ON, hour: 8 });
    expect(await brief()).toBeNull();
    now = new Date('2026-12-22T09:00:00Z');
    expect((await brief())?.day).toBe('2026-12-21');
  });

  it('rings once, by its title alone, only for the owner who turned it on', async () => {
    await set(ON);
    const run = (at: string) => app.modules.morningBrief.jobs.announce(new Date(at));
    expect(await run('2026-12-21T07:02:00Z')).toEqual({ kind: 'rung', asked: 0 });
    expect(await run('2026-12-21T08:02:00Z')).toEqual({ kind: 'rung', asked: 1 });
    await run('2026-12-21T09:02:00Z');
    const told = await test.admin.db.select().from(schema.notificationDeliveries);
    expect(told.map((one) => [one.userId, one.objectKey, one.title, one.url])).toEqual([
      [ownerId, 'morning_brief:2026-12-21', 'Ton point du matin est prêt', '/'],
    ]);
    // Closed before its hour ran again, or long after it: silence.
    await call('PUT', `${BRIEF}/seen`, 'owner', { day: '2026-12-20' });
    expect(await run('2026-12-21T10:02:00Z')).toEqual({ kind: 'rung', asked: 0 });
    expect(await run('2026-12-22T19:02:00Z')).toEqual({ kind: 'rung', asked: 0 });
  });

  it('is the owner’s alone, and each owner’s row his own', async () => {
    for (const who of ['manager', 'creator'] as const) {
      expect((await call('GET', BRIEF, who)).statusCode).toBe(403);
      expect((await call('GET', `${BRIEF}/settings`, who)).statusCode).toBe(403);
      expect((await call('PUT', `${BRIEF}/settings`, who, ON)).statusCode).toBe(403);
      expect((await call('PUT', `${BRIEF}/seen`, who, { day: '2026-12-20' })).statusCode).toBe(403);
    }
    await set(ON);
    expect(
      await withMember(app.db.db, otherId, (tx) => tx.select().from(schema.morningBriefSettings)),
    ).toEqual([]);
  });

  it('refuses a setting out of its bounds', async () => {
    for (const wrong of [
      { ...ON, hour: 24 },
      { ...ON, silentFromDays: 0 },
      { ...ON, silentFromDays: 8 },
    ])
      expect((await call('PUT', `${BRIEF}/settings`, 'owner', wrong)).statusCode).toBe(400);
  });

  describe('« Ton matin », hers', () => {
    const MORNING = '/v1/creator-space/morning';
    const morning = async (who: 'creator' | 'maya' = 'creator') => {
      const response = await call('GET', MORNING, who);
      expect(response.statusCode, response.body).toBe(200);
      return CreatorMorningReadSchema.parse(response.json()).morning;
    };
    const kept = () =>
      test.admin.db
        .select()
        .from(schema.notificationDeliveries)
        .where(eq(schema.notificationDeliveries.reason, 'creator_morning'));

    it('gives her own yesterday at 9, without her asking, and nothing of anyone else', async () => {
      const read = await morning();
      expect(read).toMatchObject({
        day: '2026-12-20',
        complete: true,
        currency: 'EUR',
        creatorMinor: 7_000,
        sold: [{ saleType: 'ppv', count: 2 }],
        usualMinor: 3_000,
        sinceMidnightMinor: 700,
      });
      // Neither the seller, nor the fan, nor the agency's part.
      expect(JSON.stringify(read)).not.toMatch(/agent_test|fan_test|agency|chatter/u);
      expect((await morning('maya'))?.creatorMinor).toBe(0);
      now = new Date('2026-12-21T07:30:00Z');
      expect(await morning()).toBeNull();
    });

    it('leaves once seen, on her account alone, and refuses a day not over', async () => {
      const seen = (day: string) => call('PUT', `${MORNING}/seen`, 'creator', { day });
      expect((await seen('2026-12-21')).statusCode).toBe(422);
      expect((await seen('2026-12-20')).statusCode).toBe(204);
      expect(await morning()).toBeNull();
      expect(await morning('maya')).not.toBeNull();
      // Seeing a card changes nothing of her settings.
      const settings = await call('GET', `${MORNING}/settings`, 'creator');
      expect(CreatorMorningSettingsReadSchema.parse(settings.json())).toEqual({
        enabled: true,
        hour: 9,
        nextAt: '2026-12-22T08:00:00.000Z',
      });
      now = new Date('2026-12-22T08:30:00Z');
      expect((await morning())?.day).toBe('2026-12-21');
    });

    it('rings each creator once at her hour, her part only, and nobody who has nothing to hear', async () => {
      const { jobs } = app.modules.morningBrief;
      expect(await jobs.announceCreators(new Date('2026-12-21T07:02:00Z'))).toMatchObject({ asked: 0 });
      // Maya: no sale, no story asked of her yet.
      const run = await jobs.announceCreators(NOW);
      expect(run).toMatchObject({ kind: 'rung', failed: 0, waiting: 0 });
      await jobs.announceCreators(NOW);
      const rows = await kept();
      const hers = rows.filter((row) => row.userId === linaId);
      expect(hers).toHaveLength(1);
      expect(hers[0]).toMatchObject({ decision: 'rang', url: '/', objectKey: 'creator_morning:2026-12-21' });
      expect(`${hers[0]?.title ?? ''} ${hers[0]?.body ?? ''}`).toMatch(/70/u);
      expect(rows.some((row) => row.userId === ownerId)).toBe(false);
      const maya1 = rows.find((row) => row.userId === mayaId);
      expect(maya1?.title ?? 'Un jour calme hier').toBe('Un jour calme hier');
    });

    it('waits for the sales to be read, and gives no figure when they never are', async () => {
      const { jobs } = app.modules.morningBrief;
      await readAt('2026-12-20T20:40:00Z');
      expect(await jobs.announceCreators(new Date('2026-12-21T08:02:00Z'))).toMatchObject({
        asked: 0,
        waiting: 2,
      });
      await jobs.announceCreators(new Date('2026-12-21T10:02:00Z'));
      for (const row of await kept()) expect(row.title).toBe('Ton bilan d’hier arrive');
      expect(await morning()).toMatchObject({ complete: false, usualMinor: null, bestOfMonth: false });
    });

    it('rings at the hour she chose, or not at all, the card there either way', async () => {
      const { jobs } = app.modules.morningBrief;
      const choose = (body: object) => call('PUT', `${MORNING}/settings`, 'creator', body);
      expect((await choose({ enabled: false, hour: 7 })).statusCode).toBe(200);
      await jobs.announceCreators(NOW);
      expect((await kept()).filter((row) => row.userId === linaId)).toHaveLength(0);
      expect(await morning()).not.toBeNull();
      expect((await choose({ enabled: true, hour: 24 })).statusCode).toBe(400);
    });

    it('is a creator’s alone', async () => {
      for (const who of ['owner', 'manager'] as const) {
        expect((await call('GET', MORNING, who)).statusCode).toBe(403);
        expect((await call('GET', `${MORNING}/settings`, who)).statusCode).toBe(403);
      }
      expect((await call('GET', BRIEF, 'creator')).statusCode).toBe(403);
    });
  });
});
