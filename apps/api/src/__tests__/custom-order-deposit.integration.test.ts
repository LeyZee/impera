import {
  ConversationIdSchema,
  CreatorIdSchema,
  CustomOrderListSchema,
  CustomOrderViewSchema,
  EventIdSchema,
  FanIdSchema,
  JOB_PAYLOADS,
  newId,
  PlatformAccountIdSchema,
  SalesLineIdSchema,
  type CreatorId,
  type CustomOrderReading,
  type FanId,
  type JobPayload,
  type PlatformAccountId,
} from '@impera/contracts';
import { and, eq, schema, sql, withAdmin, withTenant } from '@impera/db';
import { createTestDb, type TestDb } from '@impera/db/testing';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';

import { createOwner } from '../auth';
import { createApp, type App } from '../composition-root';
import { createLogger } from '../logger';
import { customOrderTurn } from '../modules/custom-orders';
import { createDrizzleCustomOrderStore } from '../modules/custom-orders/infra/db/order-store';
import { buildServer, type Server } from '../server';

import { testConfig } from './support/config';
import { DASHBOARD_ORIGIN, signIn } from './support/sign-in';

const PASSWORD = 'correct horse battery';
const orderStore = createDrizzleCustomOrderStore();
const MINUTE = 60_000;

/**
 * « Acompte reçu » read on his tip (ADR 0159 § 5, Charles 06/12/2026), with the conditions of Sécurité: one order of
 * his she said yes to, a tip after her yes, in euros, that covers the deposit, a fan without a flag, one tip for one
 * order; a refund is told, never moved by itself; only the code's deposit may be undone. Invented creators, fans,
 * prices and tips only (ADR 0010).
 */
describe('custom_orders.deposit', () => {
  let test: TestDb;
  let app: App;
  let server: Server;
  let nora: CreatorId;
  let account: PlatformAccountId;
  let owner = '';
  let manager = '';
  let counter = 0;

  const VIDEO: CustomOrderReading = {
    format: 'video',
    supplements: [],
    minutes: 3,
    details: { what: 'test', when: 'test' },
  };

  const call = (method: 'GET' | 'POST', path: string, cookie: string, body?: object) =>
    server.inject({
      method,
      url: `/v1/creators/${nora}/${path}`,
      headers: { cookie, origin: DASHBOARD_ORIGIN },
      ...(body === undefined ? {} : { payload: body }),
    });

  /** A fan of Nora, invented, with the flags given. */
  async function aFan(flags: object = {}): Promise<{ readonly id: FanId; readonly platformFanId: string }> {
    counter += 1;
    const id = newId(FanIdSchema);
    const platformFanId = `fan-${String(counter)}`;
    await withAdmin(test.admin.db, (tx) =>
      tx.insert(schema.fans).values({
        id,
        creatorId: nora,
        platformAccountId: account,
        platformFanId,
        displayName: `Fan ${String(counter)}`,
        flags,
      }),
    );
    return { id, platformFanId };
  }

  /** His order, opened by the agent's turn then answered yes at `priceMinor` by the owner (a video: half as deposit). */
  async function saidYes(fan: FanId, priceMinor = 6000): Promise<string> {
    counter += 1;
    const turn = customOrderTurn({
      asksForService: true,
      reading: VIDEO,
      order: null,
      stop: 'none',
      chatterOnShift: false,
      grid: null,
    });
    await withTenant(test.app.db, nora, (tx) =>
      orderStore.record(tx, {
        creatorId: nora,
        fanId: fan,
        inboundMessageId: `m-${String(counter)}`,
        turn,
        at: new Date(),
      }),
    );
    const listed = CustomOrderListSchema.parse((await call('GET', 'custom-orders', owner)).json());
    const open = listed.orders.find((one) => one.fanId === fan && one.state === 'awaiting_creator');
    if (open === undefined) throw new Error('no card');
    const yes = await call('POST', `custom-orders/${open.id}/decision`, owner, {
      decision: 'yes',
      priceMinor,
    });
    expect(yes.statusCode).toBe(200);
    return open.id;
  }

  /** A tip of his in the register, and the job's payload for it. */
  async function aTip(
    platformFanId: string,
    tip: {
      readonly grossMinor: number;
      readonly at?: Date;
      readonly currency?: 'EUR' | 'USD';
      readonly event?: 'sale' | 'refund';
      readonly platformSaleId?: string;
      readonly creatorId?: CreatorId;
      readonly accountId?: PlatformAccountId;
    },
  ): Promise<JobPayload<'custom_orders.deposit'>> {
    const creatorId = tip.creatorId ?? nora;
    const accountId = tip.accountId ?? account;
    counter += 1;
    const saleId = newId(SalesLineIdSchema);
    const at = tip.at ?? new Date();
    const event = tip.event ?? 'sale';
    const platformSaleId = tip.platformSaleId ?? `sale-${String(counter)}`;
    const currency = tip.currency ?? 'EUR';
    await withAdmin(test.admin.db, (tx) =>
      tx.insert(schema.platformSales).values({
        id: saleId,
        creatorId,
        platformAccountId: accountId,
        platform: 'reveal',
        platformSaleId,
        event,
        saleType: 'tip',
        status: event === 'sale' ? 'paid' : 'refunded',
        occurredAt: at,
        platformModelId: 'model-demo',
        platformFanId,
        currency,
        grossInclVatMinor: tip.grossMinor,
        grossExclVatMinor: tip.grossMinor,
        netMinor: tip.grossMinor,
        agencyMinor: 0,
        creatorMinor: tip.grossMinor,
        position: `p-${String(counter)}`,
        inputsHash: `h-${String(counter)}`,
      }),
    );
    return JOB_PAYLOADS['custom_orders.deposit'].parse({
      creatorId,
      platformAccountId: accountId,
      platformFanId,
      saleId,
      platformSaleId,
      event,
      grossInclVatMinor: tip.grossMinor,
      currency,
      occurredAt: at.toISOString(),
      correlationId: `test-${String(counter)}`,
    });
  }

  /** A conversation of his whose journal holds these hand events, in this order (ADR 0178 § 2). */
  async function handEvents(
    fan: FanId,
    events: readonly {
      readonly type: 'handoff_requested' | 'takeover_started' | 'takeover_ended';
      readonly cause?: string;
    }[],
  ): Promise<void> {
    counter += 1;
    const conversationId = newId(ConversationIdSchema);
    await withAdmin(test.admin.db, async (tx) => {
      await tx.insert(schema.conversations).values({
        id: conversationId,
        creatorId: nora,
        platformAccountId: account,
        fanId: fan,
        platformConversationId: `c-${String(counter)}`,
      });
      let seq = 0;
      for (const event of events) {
        seq += 1;
        await tx.insert(schema.conversationEvents).values({
          id: newId(EventIdSchema),
          creatorId: nora,
          conversationId,
          seq,
          type: event.type,
          payload: { conversationId, ...(event.cause === undefined ? {} : { cause: event.cause }) },
          actor: 'ai',
          correlationId: 'deposit-test',
        });
      }
    });
  }

  const deposit = (payload: JobPayload<'custom_orders.deposit'>) =>
    app.modules.customOrders.deposit(payload, new Date());

  async function stateOf(orderId: string) {
    const listed = CustomOrderListSchema.parse((await call('GET', 'custom-orders?scope=all', owner)).json());
    const order = listed.orders.find((one) => one.id === orderId);
    if (order === undefined) throw new Error('order not listed');
    return order;
  }

  const eventsOf = (type: string) =>
    test.admin.db
      .select({ payload: schema.domainEvents.payload })
      .from(schema.domainEvents)
      .where(and(eq(schema.domainEvents.creatorId, nora), eq(schema.domainEvents.type, type)));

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
    nora = newId(CreatorIdSchema);
    await test.admin.db
      .insert(schema.creators)
      .values({ id: nora, nameKey: nora, displayName: 'Nora', timezone: 'Europe/Paris' });
    account = newId(PlatformAccountIdSchema);
    await withAdmin(test.admin.db, (tx) =>
      tx
        .insert(schema.platformAccounts)
        .values({ id: account, creatorId: nora, platform: 'reveal', handle: 'nora-demo' }),
    );
    await createOwner(app.auth, app.db.db, {
      email: 'owner@example.test',
      name: 'Owner',
      password: PASSWORD,
    });
    owner = await signIn(server, 'owner@example.test', PASSWORD);
    const { userId } = await createOwner(app.auth, app.db.db, {
      email: 'manager@example.test',
      name: 'Manager',
      password: PASSWORD,
    });
    await test.admin.db
      .update(schema.user)
      .set({ role: 'operator', creatorIds: [nora] })
      .where(eq(schema.user.id, userId));
    manager = await signIn(server, 'manager@example.test', PASSWORD);
  });

  afterAll(async () => {
    await server.close();
    await app.shutdown();
    await test.close();
  });

  it('a tip that covers the deposit, after her yes, moves his one order to « Acompte reçu », once', async () => {
    const fan = await aFan();
    const orderId = await saidYes(fan.id);
    const tip = await aTip(fan.platformFanId, { grossMinor: 3000 });
    expect(await deposit(tip)).toBe('recognized');
    expect(await stateOf(orderId)).toMatchObject({ state: 'deposit_paid', depositByTip: true });
    // The audit says the code did it on a tip, never the amount.
    const [audit] = await test.admin.db
      .select()
      .from(schema.auditLog)
      .where(and(eq(schema.auditLog.entityId, orderId), eq(schema.auditLog.action, 'custom_order.move')))
      .orderBy(schema.auditLog.createdAt)
      .then((rows) => rows.slice(-1));
    expect(audit).toMatchObject({
      userId: null,
      details: { from: 'creator_yes', to: 'deposit_paid', by: 'tip' },
    });
    expect(JSON.stringify(audit?.details)).not.toContain('3000');
    expect((await eventsOf('custom_order_deposit_recognized')).map((row) => row.payload)).toContainEqual({
      orderId,
    });
    // The same tip read again changes nothing.
    expect(await deposit(tip)).toBe('already_taken');
  });

  it('leaves the order to a person when the tip is too low, before her yes, or in another currency', async () => {
    const fan = await aFan();
    const orderId = await saidYes(fan.id);
    expect(await deposit(await aTip(fan.platformFanId, { grossMinor: 2999 }))).toBe('too_low');
    expect(
      await deposit(
        await aTip(fan.platformFanId, { grossMinor: 3000, at: new Date(Date.now() - 60 * MINUTE) }),
      ),
    ).toBe('before_her_yes');
    expect(await deposit(await aTip(fan.platformFanId, { grossMinor: 9000, currency: 'USD' }))).toBe(
      'other_currency',
    );
    expect((await stateOf(orderId)).state).toBe('creator_yes');
  });

  it('never moves an order of a fan with a flag, nor one of two orders she said yes to', async () => {
    const frozen = await aFan({ salesFrozen: { reason: 'money_trouble', since: new Date().toISOString() } });
    const frozenOrder = await saidYes(frozen.id);
    expect(await deposit(await aTip(frozen.platformFanId, { grossMinor: 5000 }))).toBe('fan_flagged');
    expect((await stateOf(frozenOrder)).state).toBe('creator_yes');

    const twice = await aFan();
    const first = await saidYes(twice.id);
    const second = await saidYes(twice.id);
    expect(await deposit(await aTip(twice.platformFanId, { grossMinor: 5000 }))).toBe('several_orders');
    expect((await stateOf(first)).state).toBe('creator_yes');
    expect((await stateOf(second)).state).toBe('creator_yes');
  });

  it('does nothing for a fan nobody knows or a fan without an order she said yes to', async () => {
    expect(await deposit(await aTip('fan-unknown', { grossMinor: 5000 }))).toBe('no_fan');
    const fan = await aFan();
    expect(await deposit(await aTip(fan.platformFanId, { grossMinor: 5000 }))).toBe('no_order');
  });

  it('tells the agency of a refunded deposit and moves nothing', async () => {
    const fan = await aFan();
    const orderId = await saidYes(fan.id);
    const tip = await aTip(fan.platformFanId, { grossMinor: 3000 });
    expect(await deposit(tip)).toBe('recognized');
    const refund = await aTip(fan.platformFanId, {
      grossMinor: 3000,
      event: 'refund',
      platformSaleId: tip.platformSaleId,
    });
    expect(await deposit(refund)).toBe('refund_told');
    expect((await stateOf(orderId)).state).toBe('deposit_paid');
    expect((await eventsOf('custom_order_deposit_refunded')).map((row) => row.payload)).toContainEqual({
      orderId,
    });
    // A refund of a tip that paid nothing is no deposit's.
    const other = await aTip(fan.platformFanId, { grossMinor: 500 });
    expect(
      await deposit(
        await aTip(fan.platformFanId, {
          grossMinor: 500,
          event: 'refund',
          platformSaleId: other.platformSaleId,
        }),
      ),
    ).toBe('refund_not_a_deposit');
  });

  it('« Ce n’était pas ça »: the owner undoes the code’s deposit only, never a person’s', async () => {
    const fan = await aFan();
    const orderId = await saidYes(fan.id);
    expect(await deposit(await aTip(fan.platformFanId, { grossMinor: 3000 }))).toBe('recognized');
    expect((await call('POST', `custom-orders/${orderId}/undo-deposit`, manager)).statusCode).toBe(403);
    const undone = await call('POST', `custom-orders/${orderId}/undo-deposit`, owner);
    expect(undone.statusCode).toBe(200);
    expect(CustomOrderViewSchema.parse(undone.json())).toMatchObject({
      state: 'creator_yes',
      depositByTip: false,
      cam: null,
    });
    // Undone once: a second undo is refused.
    expect((await call('POST', `custom-orders/${orderId}/undo-deposit`, owner)).statusCode).toBe(409);

    const byHand = await saidYes((await aFan()).id);
    await call('POST', `custom-orders/${byHand}/advance`, owner, { to: 'deposit_paid' });
    expect((await call('POST', `custom-orders/${byHand}/undo-deposit`, owner)).statusCode).toBe(409);
    expect((await stateOf(byHand)).state).toBe('deposit_paid');
  });
  it('moves nothing when his refund was read before his tip (revue Sécurité du 06/12)', async () => {
    const fan = await aFan();
    const orderId = await saidYes(fan.id);
    const tip = await aTip(fan.platformFanId, { grossMinor: 3000 });
    const refund = await aTip(fan.platformFanId, {
      grossMinor: 3000,
      event: 'refund',
      platformSaleId: tip.platformSaleId,
    });
    // The refund's job runs first: the tip paid no order yet.
    expect(await deposit(refund)).toBe('refund_not_a_deposit');
    expect(await deposit(tip)).toBe('refunded');
    expect((await stateOf(orderId)).state).toBe('creator_yes');
  });

  it('tells a refunded deposit once, however often its job is replayed', async () => {
    const fan = await aFan();
    const orderId = await saidYes(fan.id);
    const tip = await aTip(fan.platformFanId, { grossMinor: 3000 });
    expect(await deposit(tip)).toBe('recognized');
    const refund = await aTip(fan.platformFanId, {
      grossMinor: 3000,
      event: 'refund',
      platformSaleId: tip.platformSaleId,
    });
    expect(await deposit(refund)).toBe('refund_told');
    expect(await deposit(refund)).toBe('refund_already_told');
    const told = (await eventsOf('custom_order_deposit_refunded')).filter(
      (row) => JSON.stringify(row.payload) === JSON.stringify({ orderId }),
    );
    expect(told).toHaveLength(1);
  });

  it('never moves an order of a fan whose conversation is held for his age, until the hand is taken back', async () => {
    const held = await aFan();
    const heldOrder = await saidYes(held.id);
    await handEvents(held.id, [{ type: 'handoff_requested', cause: 'minor' }]);
    expect(await deposit(await aTip(held.platformFanId, { grossMinor: 3000 }))).toBe('age_hold');
    expect((await stateOf(heldOrder)).state).toBe('creator_yes');

    // Another cause of handoff, or a hand a person took then gave back, holds nothing.
    const other = await aFan();
    const otherOrder = await saidYes(other.id);
    await handEvents(other.id, [
      { type: 'handoff_requested', cause: 'minor' },
      { type: 'takeover_started' },
      { type: 'takeover_ended' },
    ]);
    await handEvents(other.id, [{ type: 'handoff_requested', cause: 'custom_alert' }]);
    expect(await deposit(await aTip(other.platformFanId, { grossMinor: 3000 }))).toBe('recognized');
    expect((await stateOf(otherOrder)).state).toBe('deposit_paid');
  });

  it('a tip on another creator’s account never touches her orders, even from a fan of the same id', async () => {
    const fan = await aFan();
    const orderId = await saidYes(fan.id);
    const lina = newId(CreatorIdSchema);
    await test.admin.db
      .insert(schema.creators)
      .values({ id: lina, nameKey: lina, displayName: 'Lina', timezone: 'Europe/Paris' });
    const linaAccount = newId(PlatformAccountIdSchema);
    await withAdmin(test.admin.db, (tx) =>
      tx
        .insert(schema.platformAccounts)
        .values({ id: linaAccount, creatorId: lina, platform: 'reveal', handle: 'lina-demo' }),
    );
    const theirs = await aTip(fan.platformFanId, {
      grossMinor: 3000,
      creatorId: lina,
      accountId: linaAccount,
    });
    expect(await deposit(theirs)).toBe('no_fan');
    // Her job naming a line of the other account finds no line of hers.
    expect(
      await deposit(
        JOB_PAYLOADS['custom_orders.deposit'].parse({
          ...theirs,
          creatorId: nora,
          platformAccountId: account,
        }),
      ),
    ).toBe('no_line');
    expect((await stateOf(orderId)).state).toBe('creator_yes');
    const [count] = await test.admin.db
      .select({ n: sql<number>`count(*)::int` })
      .from(schema.customOrders)
      .where(eq(schema.customOrders.creatorId, lina));
    expect(count?.n).toBe(0);
  });
});
