import { randomUUID } from 'node:crypto';

import {
  CreatorIdSchema,
  EventIdSchema,
  LlmCallIdSchema,
  newId,
  PlatformAccountIdSchema,
  TimeWasterBodySchema,
  TimeWasterMeasureViewSchema,
  type ConversationId,
  type CreatorId,
  type PlatformAccountId,
  type SendResult,
  type TimeWasterSetting,
} from '@impera/contracts';
import { eq, schema } from '@impera/db';
import { createTestDb, type TestDb } from '@impera/db/testing';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';

import { createOwner } from '../auth';
import { createApp, type App } from '../composition-root';
import { createLogger } from '../logger';
import {
  createConversationsModule,
  type ConversationsModule,
  type OutboundSender,
} from '../modules/conversations';
import { createFansModule } from '../modules/fans';
import { buildServer, type Server } from '../server';

import { testConfig } from './support/config';
import { DASHBOARD_ORIGIN, signIn } from './support/sign-in';

const PASSWORD = 'correct horse battery';
const PASS_GUARD = {
  forCreator: () => Promise.resolve({ check: () => ({ isBlocked: false, codes: [] }) }),
};
const NO_LOG = { info: () => undefined, warn: () => undefined };
const DAY = 86_400_000;
// Invented values: the agency's own are entered in the CRM, never written in the repository.
const RULE: TimeWasterSetting = {
  minUnenteredScripts: 2,
  provenHours: 100,
  slowedDelayMinutes: { min: 30, max: 90 },
  dormantDelayMinutes: { min: 300, max: 700 },
  slowedRepliesPerDay: 3,
  dormantRepliesPerDay: 1,
  measure: { controlPercent: 25, minFansPerGroup: 2, stopPoints: 7, goneAfterDays: 9 },
};

class FakeSender implements OutboundSender {
  sendText(): Promise<SendResult> {
    return Promise.reject(new Error('not used'));
  }
  sendMedia(): Promise<SendResult> {
    return Promise.reject(new Error('not used'));
  }
  sendStep(): Promise<SendResult> {
    return Promise.reject(new Error('not used'));
  }
  verifySent(): Promise<{ status: 'not_found' }> {
    return Promise.resolve({ status: 'not_found' });
  }
}

/**
 * The measure of her time-waster rule against its control group (ADR 0135 § E, avenant du 10/12/2026), through the
 * real app: the owner alone sets the rule and reads the measure, the reader finds each fan's entry, purchase, last
 * message and AI spend in her records, and the daily job stops a rule whose treated fans leave. Everything is invented
 * (ADR 0010).
 */
describe('the time-waster rule measured against its control group', () => {
  let test: TestDb;
  let app: App;
  let server: Server;
  let conversations: ConversationsModule;
  let creatorId: CreatorId;
  let accountId: PlatformAccountId;
  let counter = 0;
  const cookies = new Map<'owner' | 'manager', string>();
  const enteredAt = new Date(Date.now() - 65 * DAY);
  const after = (days: number) => new Date(enteredAt.getTime() + days * DAY);

  const call = (who: 'owner' | 'manager', method: 'GET' | 'PUT', path: string, payload?: object) =>
    server.inject({
      method,
      url: `/v1/creators/${creatorId}/${path}`,
      headers: { origin: DASHBOARD_ORIGIN, cookie: cookies.get(who) },
      ...(payload !== undefined && { payload }),
    });

  /** A fan who wrote once at `at`, and his entry into the rule in `group`. */
  async function fanEntered(name: string, group: 'treated' | 'control', at: Date): Promise<ConversationId> {
    counter += 1;
    const { conversationId } = await conversations.ingestMessage({
      creatorId,
      platformAccountId: accountId,
      platformConversationId: name,
      platformFanId: `fan-${name}`,
      fanDisplayName: 'Théo',
      message: {
        ref: { platform: 'reveal', id: `tw-${String(counter)}` },
        conversationRef: { platform: 'reveal', id: name },
        direction: 'inbound',
        text: 'Coucou',
        media: [],
        priceMinor: null,
        currency: null,
        isPaid: false,
        createdAt: at.toISOString(),
      },
      correlationId: 'test',
    });
    await test.admin.db.insert(schema.conversationEvents).values({
      id: newId(EventIdSchema),
      creatorId,
      conversationId,
      seq: 10_000,
      type: 'fan_time_waster_changed',
      payload: { from: null, to: 'slowed', group },
      actor: 'system',
      correlationId: 'seed',
      createdAt: enteredAt,
    });
    return conversationId;
  }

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
    accountId = newId(PlatformAccountIdSchema);
    await test.admin.db
      .insert(schema.creators)
      .values({ id: creatorId, nameKey: 'lea', displayName: 'Léa', timezone: 'Europe/Paris' });
    await test.admin.db
      .insert(schema.platformAccounts)
      .values({ id: accountId, creatorId, platform: 'reveal', handle: 'creatrice_mesure' });
    conversations = createConversationsModule({
      db: test.app.db,
      adminDb: test.service.db,
      fans: createFansModule({ db: test.app.db, adminDb: test.service.db }),
      sender: new FakeSender(),
      requireRole: () => () => Promise.resolve(),
      recentLogin: () => Promise.resolve(),
      voice: { voicePrompt: 'voice@test', voiceModel: 'model-test' },
      guard: PASS_GUARD,
      everyCreator: () => Promise.resolve([creatorId]),
    });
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

    // Treated: one gone (his only message before entering), one who stayed and bought on his fifth day.
    await fanEntered('gone', 'treated', new Date(enteredAt.getTime() - 5 * DAY));
    await fanEntered('buyer', 'treated', after(25));
    await test.admin.db.insert(schema.platformSales).values({
      id: randomUUID(),
      creatorId,
      platformAccountId: accountId,
      platform: 'reveal',
      platformSaleId: 'vente-inventee-tw',
      event: 'sale',
      saleType: 'other',
      status: 'paid',
      occurredAt: after(5),
      platformModelId: 'modele-invente',
      platformFanId: 'fan-buyer',
      currency: 'EUR',
      grossInclVatMinor: 2_000,
      grossExclVatMinor: 1_700,
      netMinor: 1_200,
      agencyMinor: 600,
      creatorMinor: 600,
      position: '1',
      inputsHash: 'hash-invente',
    });
    // Control: both stayed; the AI spent on one of them within his month.
    const spent = await fanEntered('control-a', 'control', after(26));
    await fanEntered('control-b', 'control', after(27));
    await test.admin.db.insert(schema.llmCalls).values({
      id: newId(LlmCallIdSchema),
      creatorId,
      conversationId: spent,
      role: 'voice',
      provider: 'xai',
      model: 'modele-invente',
      promptHash: 'hash-invente',
      latencyMs: 900,
      status: 'ok',
      costMicroUsd: 5_000,
      createdAt: after(2),
    });
  });

  afterAll(async () => {
    await server.close();
    await app.shutdown();
    await test.close();
  });

  it('measures nothing before the owner sets a rule with its measure', async () => {
    const read = await call('owner', 'GET', 'time-waster/measure');
    expect(read.statusCode, read.body).toBe(200);
    const view = TimeWasterMeasureViewSchema.parse(read.json());
    expect(view.measured).toBe(false);
    expect(TimeWasterBodySchema.parse((await call('owner', 'GET', 'time-waster')).json())).toEqual({
      settings: null,
    });
  });

  it('lets the owner alone set the rule and read its measure', async () => {
    expect((await call('manager', 'PUT', 'time-waster', { settings: RULE })).statusCode).toBe(403);
    expect((await call('manager', 'GET', 'time-waster/measure')).statusCode).toBe(403);
    const set = await call('owner', 'PUT', 'time-waster', { settings: RULE });
    expect(set.statusCode, set.body).toBe(200);

    const view = TimeWasterMeasureViewSchema.parse(
      (await call('owner', 'GET', 'time-waster/measure')).json(),
    );
    expect(view).toMatchObject({ measured: true, enough: true, stoppedAt: null });
    expect(view.treated).toMatchObject({
      fans: 2,
      firstPurchase7: 50,
      firstPurchase30: 50,
      gone30: 50,
      revenuePerFan60: 1_000,
      aiCostPerFan30MicroUsd: 0,
    });
    expect(view.treated.daysToFirstPurchase).toBe(5);
    expect(view.control).toMatchObject({
      fans: 2,
      firstPurchase30: 0,
      gone30: 0,
      aiCostPerFan30MicroUsd: 2_500,
    });
  });

  it('stops a rule whose treated fans leave, once, until the owner saves it again', async () => {
    await conversations.jobs.measureTimeWaster(NO_LOG);
    const view = TimeWasterMeasureViewSchema.parse(
      (await call('owner', 'GET', 'time-waster/measure')).json(),
    );
    expect(view.stoppedAt).not.toBeNull();
    const rule = TimeWasterBodySchema.parse((await call('owner', 'GET', 'time-waster')).json());
    expect(rule.settings?.stoppedAt).toBe(view.stoppedAt);
    expect(rule.settings?.minUnenteredScripts).toBe(RULE.minUnenteredScripts);

    await conversations.jobs.measureTimeWaster(NO_LOG);
    const again = TimeWasterMeasureViewSchema.parse(
      (await call('owner', 'GET', 'time-waster/measure')).json(),
    );
    expect(again.stoppedAt).toBe(view.stoppedAt);

    // A stop typed by hand is never kept: only the measure writes it.
    expect(
      (await call('owner', 'PUT', 'time-waster', { settings: { ...RULE, stoppedAt: view.stoppedAt } }))
        .statusCode,
    ).toBe(200);
    const saved = TimeWasterMeasureViewSchema.parse(
      (await call('owner', 'GET', 'time-waster/measure')).json(),
    );
    expect(saved.stoppedAt).toBeNull();
  });
});
