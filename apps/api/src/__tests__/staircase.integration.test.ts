import {
  ConversationIdSchema,
  CreatorIdSchema,
  FanIdSchema,
  MessageIdSchema,
  newId,
  PlatformAccountIdSchema,
  SalesLineIdSchema,
  type CreatorId,
  type FanId,
} from '@impera/contracts';
import { eq, schema, sql } from '@impera/db';
import { createTestDb, type TestDb } from '@impera/db/testing';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';

import { createOwner } from '../auth';
import { createApp, type App } from '../composition-root';
import { createLogger } from '../logger';
import { createDrizzleUnitOfWork } from '../modules/conversations/infra/db/unit-of-work';
import { buildServer, type Server } from '../server';

import { testConfig } from './support/config';
import { DASHBOARD_ORIGIN, signIn } from './support/sign-in';

const PASSWORD = 'correct horse battery';

/**
 * The cap at a script's start (ADR 0098, avenant du 27/11/2026): the agency's setting, entered by the owner alone with
 * a recent sign-in and empty until then, and what the agent reads of a fan for it (his biggest paid message).
 * Everything is invented (ADR 0010), the setting too.
 */
describe('PUT /v1/creators/:id/staircase and the fan’s biggest purchase', () => {
  let test: TestDb;
  let app: App;
  let server: Server;
  let creatorId: CreatorId;
  let fanId: FanId;
  const cookies = new Map<'owner' | 'manager', string>();

  const call = (method: 'GET' | 'PUT', who: 'owner' | 'manager', payload?: object) =>
    server.inject({
      method,
      url: `/v1/creators/${creatorId}/staircase`,
      headers: { origin: DASHBOARD_ORIGIN, cookie: cookies.get(who) },
      ...(payload !== undefined && { payload }),
    });

  beforeAll(async () => {
    test = await createTestDb(inject('pgSuperuserUrl'));
    const config = testConfig({ DATABASE_URL: test.appUrl, DATABASE_SERVICE_URL: test.serviceUrl });
    app = await createApp(config, createLogger(config));
    server = await buildServer({
      config,
      logger: createLogger(config),
      routes: app.routes,
      readiness: app.readiness,
    });
    creatorId = newId(CreatorIdSchema);
    const accountId = newId(PlatformAccountIdSchema);
    const conversationId = newId(ConversationIdSchema);
    fanId = newId(FanIdSchema);
    await test.admin.db
      .insert(schema.creators)
      .values({ id: creatorId, nameKey: 'nora', displayName: 'Nora', timezone: 'Europe/Paris' });
    await test.admin.db
      .insert(schema.platformAccounts)
      .values({ id: accountId, creatorId, platform: 'reveal', handle: 'creatrice_test' });
    await test.admin.db.insert(schema.fans).values({
      id: fanId,
      creatorId,
      platformAccountId: accountId,
      platformFanId: 'fan_a',
      displayName: 'Arnaud',
    });
    await test.admin.db.insert(schema.conversations).values({
      id: conversationId,
      creatorId,
      platformAccountId: accountId,
      fanId,
      platformConversationId: 'conv_a',
    });
    // Two paid messages he bought and one he did not: only the bought ones count, the biggest of them.
    const message = (ref: string, priceMinor: number, isPaid: boolean) => ({
      id: newId(MessageIdSchema),
      creatorId,
      platformAccountId: accountId,
      conversationId,
      platformMessageId: ref,
      direction: 'outbound',
      author: 'ai',
      priceMinor,
      currency: 'EUR',
      isPaid,
      platformCreatedAt: new Date(),
    });
    await test.admin.db
      .insert(schema.messages)
      .values([message('m1', 1_300, true), message('m2', 2_100, true), message('m3', 9_900, false)]);
    await createOwner(app.auth, app.db.db, {
      email: 'owner@example.test',
      name: 'Owner',
      password: PASSWORD,
    });
    cookies.set('owner', await signIn(server, 'owner@example.test', PASSWORD));
    const { userId } = await createOwner(app.auth, app.db.db, {
      email: 'manager@example.test',
      name: 'manager',
      password: PASSWORD,
    });
    await test.admin.db
      .update(schema.user)
      .set({ role: 'operator', creatorIds: [creatorId] })
      .where(eq(schema.user.id, userId));
    cookies.set('manager', await signIn(server, 'manager@example.test', PASSWORD));
  });

  afterAll(async () => {
    await server.close();
    await app.shutdown();
    await test.close();
  });

  const fanStats = () =>
    createDrizzleUnitOfWork(test.app.db).inTenant(creatorId, (tx) => tx.messages.fanStats(fanId, new Date()));

  it('reads nothing set at first, and his biggest bought message', async () => {
    const read = await call('GET', 'owner');
    expect(read.statusCode).toBe(200);
    expect(read.json()).toEqual({});
    const stats = await fanStats();
    expect(stats.biggestPurchaseMinor).toBe(2_100);
    expect(stats.staircase).toEqual({});
  });

  it('reads what he bought in her register, refunds and subscriptions left out', async () => {
    expect((await fanStats()).registerBoughtMinor).toBe(0);
    const [account] = await test.admin.db
      .select({ id: schema.platformAccounts.id })
      .from(schema.platformAccounts)
      .where(eq(schema.platformAccounts.creatorId, creatorId));
    if (account === undefined) throw new Error('no account');
    const line = (ref: string, saleType: string, amount: number, event = 'sale') => ({
      id: newId(SalesLineIdSchema),
      creatorId,
      platformAccountId: account.id,
      platform: 'reveal',
      platformSaleId: ref,
      event,
      saleType,
      status: 'paid',
      occurredAt: new Date(Date.now() - 60 * 86_400_000),
      platformModelId: 'model_test_01',
      platformChatterId: null,
      platformFanId: 'fan_a',
      currency: 'EUR',
      grossInclVatMinor: amount,
      grossExclVatMinor: amount,
      netMinor: amount,
      agencyMinor: 0,
      creatorMinor: amount,
      position: `${ref}_${event}`,
      inputsHash: `hash-${ref}-${event}`,
    });
    // His subscription alone: he has paid, and bought nothing from her yet.
    await test.admin.db
      .insert(schema.platformSales)
      .values([line('s1', 'subscription', 700), line('s2', 'renewal', 700)]);
    const subscriber = await fanStats();
    expect(subscriber.registerSpentMinor).toBe(1_400);
    expect(subscriber.registerBoughtMinor).toBe(0);
    await test.admin.db
      .insert(schema.platformSales)
      .values([
        line('s3', 'ppv', 41_000),
        line('s4', 'tip', 2_300),
        line('s5', 'ppv', 9_900),
        line('s5', 'ppv', 9_900, 'refund'),
      ]);
    expect((await fanStats()).registerBoughtMinor).toBe(43_300);
  });

  it('lets the owner alone set it, refuses a multiple not above one, and the agent reads it', async () => {
    const setting = { startCapMultiple: 1.25 };
    expect((await call('PUT', 'manager', setting)).statusCode).toBe(403);
    expect((await call('PUT', 'owner', { startCapMultiple: 1 })).statusCode).toBe(400);
    expect((await call('PUT', 'owner', { other: 1.1 })).statusCode).toBe(400);
    const saved = await call('PUT', 'owner', setting);
    expect(saved.statusCode).toBe(200);
    expect(saved.json()).toEqual(setting);
    expect((await call('GET', 'owner')).json()).toEqual(setting);
    expect((await fanStats()).staircase).toEqual(setting);
  });

  it('asks for a recent sign-in to change it, never to read it', async () => {
    await test.admin.db.execute(
      sql`update "session" set reauthenticated_at = now() - interval '11 minutes' where user_id = (select id from "user" where email = 'owner@example.test')`,
    );
    const stale = await call('PUT', 'owner', {});
    expect([stale.statusCode, stale.json<{ error: { code: string } }>().error.code]).toEqual([
      403,
      'reauthentication_forbidden',
    ]);
    expect((await call('GET', 'owner')).json()).toEqual({ startCapMultiple: 1.25 });
  });
});
