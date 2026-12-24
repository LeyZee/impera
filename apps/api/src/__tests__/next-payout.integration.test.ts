import { CreatorIdSchema, newId, NextPayoutSchema, PlatformAccountIdSchema } from '@impera/contracts';
import { eq, schema } from '@impera/db';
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

const OWNER = { email: 'owner@example.test', name: 'Owner', password: 'correct horse battery' };
const OPERATOR = { email: 'operator@example.test', name: 'Operator', password: 'staple battery horse' };
const MINUTE = 60_000;

/** « Prochain virement » (ADR 0204) through the real app, on invented sales of FakeReveal. */
describe('next payout (ADR 0204)', () => {
  let test: TestDb;
  let app: App;
  let server: Server;
  let crm: FakeCrm;
  let owner: string;
  let operator: string;
  let jobLogger: ReturnType<typeof createLogger>;
  let now = new Date('2026-12-24T09:00:00.000Z');

  const read = () => app.modules.connectors.jobs.readSales(jobLogger, 'test', true);
  const ask = (cookie: string) =>
    server.inject({
      method: 'GET',
      url: '/v1/settings/sales-feeds/reveal/next-payout',
      headers: { cookie, origin: DASHBOARD_ORIGIN },
    });
  const next = async () => {
    const answer = await ask(owner);
    expect(answer.statusCode).toBe(200);
    return NextPayoutSchema.parse(answer.json());
  };
  const sell = (id: string, day: string, agencyRevenue: number, modelId = 'model_test_01') =>
    crm.sell({
      id,
      modelId,
      createdAt: `${day}T12:00:00.000Z`,
      agencyRevenue,
      modelRevenue: agencyRevenue,
      amountHt: agencyRevenue * 3,
      amountTtc: agencyRevenue * 4,
    });
  const salesCalls = () => crm.calls.filter((call) => call.path === '/v1/sales').length;
  const later = (minutes: number) => {
    now = new Date(now.getTime() + minutes * MINUTE);
  };

  beforeAll(async () => {
    test = await createTestDb(inject('pgSuperuserUrl'));
    crm = createFakeCrm();
    const config = testConfig({
      DATABASE_URL: test.appUrl,
      DATABASE_SERVICE_URL: test.serviceUrl,
      CREDENTIALS_ENCRYPTION_KEYS: `v1:${Buffer.alloc(32, 9).toString('base64')}`,
    });
    const logger = createLogger(config, new LogSink());
    jobLogger = logger;
    app = await createApp(config, logger, {
      salesFeeds: { reveal: revealSalesFeed(crm.fetch, FAKE_CRM_BASE_URL) },
      connectorsClock: () => now,
    });
    server = await buildServer({ config, logger, routes: app.routes, readiness: app.readiness });
    await createOwner(app.auth, app.db.db, OWNER);
    const { userId } = await createOwner(app.auth, app.db.db, OPERATOR);
    await test.admin.db.update(schema.user).set({ role: 'operator' }).where(eq(schema.user.id, userId));
    owner = await signIn(server, OWNER.email, OWNER.password);
    operator = await signIn(server, OPERATOR.email, OPERATOR.password);
    const creator = newId(CreatorIdSchema);
    await test.admin.db.insert(schema.creators).values({
      id: creator,
      nameKey: 'creatrice_test',
      displayName: 'Créatrice test',
      timezone: 'Europe/Paris',
    });
    await test.admin.db.insert(schema.platformAccounts).values({
      id: newId(PlatformAccountIdSchema),
      creatorId: creator,
      platform: 'reveal',
      handle: 'creatrice_test',
    });
  });

  afterAll(async () => {
    await server.close();
    await app.shutdown();
    await crm.app.close();
    await test.close();
  });

  it('is the owner’s alone, and estimates nothing without a key', async () => {
    expect((await ask('')).statusCode).toBe(401);
    expect((await ask(operator)).statusCode).toBe(403);
    expect(await next()).toEqual({ payout: null, reading: 'current', lastReadAt: null });
    expect(salesCalls()).toBe(0);
  });

  it('adds every creator’s sales up, an unlinked model’s too, and takes the refunds off', async () => {
    const connected = await server.inject({
      method: 'PUT',
      url: '/v1/settings/sales-feeds/reveal/key',
      headers: { cookie: owner, origin: DASHBOARD_ORIGIN },
      payload: { key: FAKE_CRM_KEY },
    });
    expect(connected.statusCode).toBe(200);
    sell('sale_paid', '2026-11-21', 30_000);
    sell('sale_paid_back', '2026-11-22', 1_200);
    sell('sale_linked', '2026-12-01', 20_000);
    sell('sale_unlinked', '2026-12-02', 5_000, 'model_test_02');
    sell('sale_asked', '2026-12-03', 800);
    sell('sale_refunded', '2026-12-04', 1_800);
    sell('sale_waits', '2026-12-20', 700);
    crm.refund('sale_refunded', '2026-12-10T09:00:00.000Z');
    crm.refund('sale_paid_back', '2026-12-20T09:00:00.000Z');
    await read();

    expect(await next()).toMatchObject({
      reading: 'current',
      lastReadAt: now.toISOString(),
      payout: {
        on: '2027-01-01',
        previousOn: '2026-12-14',
        amountMinor: 20_000 + 5_000 + 800 - 1_200,
        sales: { count: 4, amountMinor: 27_600 },
        refundedBefore: { count: 1, amountMinor: 1_800 },
        refundAsked: { count: 0 },
        refundedAfter: { count: 1, amountMinor: 1_200, saleDay: '2026-11-22' },
        following: { on: '2027-01-14', amountMinor: 700 },
      },
    });
  });

  it('reads the refunds being decided again, which the register does not carry, at most every ten minutes', async () => {
    crm.askRefund('sale_asked', true);
    const before = salesCalls();
    expect((await next()).payout?.refundAsked?.count).toBe(0);
    expect(salesCalls()).toBe(before);
    later(11);
    const [one, two] = await Promise.all([next(), next()]);
    expect(one.payout?.refundAsked).toEqual({ count: 1, amountMinor: 800 });
    expect(two).toEqual(one);
    expect(one.payout?.amountMinor).toBe(23_800);
    expect(salesCalls()).toBe(before + 1);
    crm.askRefund('sale_asked', false);
    later(11);
    expect((await next()).payout?.amountMinor).toBe(24_600);
  });

  it('says what Reveal did not answer rather than counting it as nothing', async () => {
    later(11);
    crm.rateLimit(1, 30);
    expect((await next()).payout).toMatchObject({ refundAsked: null, amountMinor: 24_600 });
    later(2);
    expect((await next()).payout?.refundAsked).toEqual({ count: 0, amountMinor: 0 });
  });

  it('keeps the last sales read when the reading is late or the key refused, and says which', async () => {
    const readAt = (await next()).lastReadAt;
    later(25 * 60);
    expect(await next()).toMatchObject({ reading: 'late', lastReadAt: readAt });
    crm.revoke();
    later(11);
    await read();
    expect(await next()).toMatchObject({
      reading: 'refused',
      lastReadAt: readAt,
      payout: { refundAsked: null, amountMinor: 24_600 },
    });
  });
});
