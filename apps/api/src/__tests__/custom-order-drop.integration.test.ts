import { randomUUID } from 'node:crypto';

import {
  ContentDropFileIdSchema,
  ContentDropIdSchema,
  ContentStockSchema,
  CreatorContentSchema,
  CreatorCustomOrdersSchema,
  CreatorIdSchema,
  CustomOrderIdSchema,
  CustomOrderListSchema,
  emptyCustomPriceGrid,
  FanIdSchema,
  newId,
  PlatformAccountIdSchema,
  TeamMemberIdSchema,
  type CreatorId,
  type CustomOrderId,
  type FanId,
} from '@impera/contracts';
import { eq, schema, sql } from '@impera/db';
import { createTestDb, type TestDb } from '@impera/db/testing';
import { runOnce } from 'graphile-worker';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';

import { createOwner } from '../auth';
import { createApp, type App } from '../composition-root';
import { createLogger } from '../logger';
import { createDrizzleReceiptStore } from '../modules/content-drops/infra/db/store';
import { createCreatorNoticeSource } from '../modules/notifications/infra/db/creator-notices';
import { createTeamNoticeSource } from '../modules/notifications/infra/db/team-notices';
import { buildServer, type Server } from '../server';

import { testConfig } from './support/config';
import { DASHBOARD_ORIGIN, signIn } from './support/sign-in';

const PASSWORD = 'correct horse battery';
const HOUR = 3_600_000;

/**
 * What she makes for a fan's order, bound to it (audit des workflows, 24/12/2026): dropped from the order, told to the
 * agency, asked again whole, out with « Marquer envoyée », and never anybody else's. Invented data only (ADR 0010).
 */
describe('a drop that answers a fan’s order', () => {
  let test: TestDb;
  let app: App;
  let server: Server;
  let nora: CreatorId;
  let ines: CreatorId;
  const fans = new Map<CreatorId, FanId>();
  const cookies: Record<'owner' | 'manager' | 'nora' | 'ines', string> = {
    owner: '',
    manager: '',
    nora: '',
    ines: '',
  };

  const call = (method: 'GET' | 'POST' | 'PATCH', path: string, who: keyof typeof cookies, body?: object) =>
    server.inject({
      method,
      url: `/v1/${path}`,
      headers: { cookie: cookies[who], origin: DASHBOARD_ORIGIN },
      ...(body === undefined ? {} : { payload: body }),
    });

  async function account(email: string, set: Partial<typeof schema.user.$inferInsert>) {
    const { userId } = await createOwner(app.auth, app.db.db, { email, name: email, password: PASSWORD });
    await test.admin.db.update(schema.user).set(set).where(eq(schema.user.id, userId));
    return { userId, cookie: await signIn(server, email, PASSWORD) };
  }

  /** An invented order of hers, paid unless said. */
  async function order(
    over: Partial<typeof schema.customOrders.$inferInsert> = {},
    creatorId = nora,
  ): Promise<CustomOrderId> {
    const id = newId(CustomOrderIdSchema);
    await test.admin.db.insert(schema.customOrders).values({
      id,
      creatorId,
      fanId: fans.get(creatorId) ?? '',
      state: 'deposit_paid',
      format: 'video',
      priceMinor: 20_000,
      depositMinor: 10_000,
      decidedAt: new Date(Date.now() - HOUR),
      lastInboundMessageId: `m-${id}`,
      ...over,
    });
    return id;
  }

  const dropFor = (customOrderId: string | null, over: object = {}) => ({
    id: newId(ContentDropIdSchema),
    category: 'custom_order',
    customOrderId,
    files: [{ id: newId(ContentDropFileIdSchema), mime: 'video/mp4', bytes: 40_000_000 }],
    ...over,
  });
  const send = (body: object, who: 'nora' | 'ines' = 'nora') =>
    call('POST', 'creator-space/drops', who, body);

  /** The receipt of its one file, called by hand as the job would: an invented medium kept, or refused. */
  async function receive(body: ReturnType<typeof dropFor>, outcome: 'kept' | 'refused' = 'kept') {
    const receipts = createDrizzleReceiptStore(test.service.db);
    for (const file of body.files) {
      const sha256 = randomUUID().replaceAll('-', '').padEnd(64, '0');
      await receipts.settle(file.id, { state: 'received' }, new Date(), 'test');
      await receipts.settle(
        file.id,
        outcome === 'refused'
          ? { state: 'refused', refusal: 'Vidéo illisible' }
          : {
              state: 'kept',
              media: {
                kind: 'video',
                mime: 'video/mp4',
                bytes: 40_000_000,
                sha256,
                storageKey: `media/${nora}/${sha256}.mp4`,
                durationMs: 180_000,
                uploaded: true,
              },
            },
        new Date(),
        'test',
      );
    }
  }

  const hers = async (id: string) => {
    const response = await call('GET', 'creator-space/custom-orders', 'nora');
    return CreatorCustomOrdersSchema.parse(response.json()).orders.find((one) => one.id === id);
  };
  const agencys = async (id: string) => {
    const response = await call('GET', `creators/${nora}/custom-orders`, 'manager');
    return CustomOrderListSchema.parse(response.json()).orders.find((one) => one.id === id);
  };
  const dropRow = async (id: string) =>
    (await test.admin.db.select().from(schema.contentDrops).where(eq(schema.contentDrops.id, id)))[0];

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
    ines = newId(CreatorIdSchema);
    for (const [id, label] of [
      [nora, 'Nora'],
      [ines, 'Ines'],
    ] as const) {
      await test.admin.db
        .insert(schema.creators)
        .values({ id, nameKey: id, displayName: label, timezone: 'Europe/Paris' });
      const platformAccountId = newId(PlatformAccountIdSchema);
      const fan = newId(FanIdSchema);
      await test.admin.db
        .insert(schema.platformAccounts)
        .values({ id: platformAccountId, creatorId: id, platform: 'reveal', handle: `demo-${label}` });
      await test.admin.db.insert(schema.fans).values({
        id: fan,
        creatorId: id,
        platformAccountId,
        platformFanId: `fan-${label}`,
        displayName: 'Fan inventé',
      });
      fans.set(id, fan);
    }
    await createOwner(app.auth, app.db.db, {
      email: 'owner@example.test',
      name: 'Owner',
      password: PASSWORD,
    });
    cookies.owner = await signIn(server, 'owner@example.test', PASSWORD);
    const manager = await account('manager@example.test', { role: 'operator', creatorIds: [nora] });
    await test.admin.db.insert(schema.teamMembers).values({
      id: newId(TeamMemberIdSchema),
      userId: manager.userId,
      teamRole: 'manager',
      firstName: 'Prénom',
      lastName: 'Inventé',
      displayName: 'Membre manager',
      country: 'BJ',
      timeZone: 'Africa/Porto-Novo',
      joinedOn: '2026-10-01',
    });
    cookies.manager = manager.cookie;
    cookies.nora = (await account('nora@example.test', { role: 'creator', creatorIds: [nora] })).cookie;
    cookies.ines = (await account('ines@example.test', { role: 'creator', creatorIds: [ines] })).cookie;
  });

  afterAll(async () => {
    await server.close();
    await app.shutdown();
    await test.close();
  });

  it('goes from her phone to « Marquer envoyée », which closes both', async () => {
    const id = await order();
    const body = dropFor(id);
    const sent = await send(body);
    expect(sent.statusCode, sent.body).toBe(200);
    // Still going up: the agency reads it on its way, and she has nothing else to drop.
    expect((await hers(id))?.drop).toMatchObject({ id: body.id, ready: false });
    await receive(body);
    expect((await hers(id))?.drop).toMatchObject({ id: body.id, ready: true });
    expect((await agencys(id))?.drop).toMatchObject({ id: body.id, ready: true });

    // Out only from the order, never beside it.
    const beside = await call('POST', `creators/${nora}/drops/${body.id}/export/confirm`, 'owner', {});
    expect(beside.statusCode, beside.body).toBe(422);
    expect(beside.json()).toMatchObject({ error: { code: 'content_drop_order_unprocessable' } });

    const delivered = await call('POST', `creators/${nora}/custom-orders/${id}/advance`, 'owner', {
      to: 'delivered',
    });
    expect(delivered.statusCode, delivered.body).toBe(200);
    expect(delivered.json()).toMatchObject({ state: 'delivered', drop: { id: body.id } });
    expect((await dropRow(body.id))?.exportedAt).not.toBeNull();
  });

  it('takes one live drop, replayed as often as her phone wants', async () => {
    const id = await order();
    const body = dropFor(id);
    expect((await send(body)).statusCode).toBe(200);
    expect((await send(body)).statusCode).toBe(200);
    const second = await send(dropFor(id));
    expect(second.statusCode, second.body).toBe(422);
    expect(second.json()).toMatchObject({ error: { code: 'content_drop_order_unprocessable' } });
  });

  it('is refused for an order not hers, not to do, a cam, none, or under another category', async () => {
    const refused = [
      dropFor(await order({}, ines)),
      dropFor(await order({ state: 'awaiting_creator', priceMinor: null, depositMinor: null })),
      // Her yes, but a deposit he has not paid.
      dropFor(await order({ state: 'creator_yes' })),
      dropFor(await order({ format: 'video_call_talk' })),
      dropFor(newId(CustomOrderIdSchema)),
      dropFor(null),
      dropFor(await order(), { category: 'feed_shoot' }),
    ];
    for (const body of refused) {
      const response = await send(body);
      expect(response.statusCode, response.body).toBe(422);
      expect(response.json()).toMatchObject({ error: { code: 'content_drop_order_unprocessable' } });
    }
    // Paid at its delivery: hers to make from her yes on.
    const atDelivery = await order({ state: 'creator_yes', format: 'photo', depositMinor: null });
    const taken = await send(
      dropFor(atDelivery, {
        files: [{ id: newId(ContentDropFileIdSchema), mime: 'image/jpeg', bytes: 1000 }],
      }),
    );
    expect(taken.statusCode, taken.body).toBe(200);
  });

  it('comes back to her whole with the agency’s sentence, or when nothing could be kept', async () => {
    const id = await order();
    const first = dropFor(id);
    await send(first);
    await receive(first);
    const file = first.files[0]?.id ?? '';
    const byFile = await call('POST', `creators/${nora}/drops/${first.id}/files/${file}/redo`, 'owner', {
      sentence: 'Une phrase inventée',
    });
    expect(byFile.statusCode, byFile.body).toBe(422);
    const redone = await call('POST', `creators/${nora}/drops/${first.id}/redo`, 'manager', {
      sentence: 'Une phrase inventée',
    });
    expect(redone.statusCode, redone.body).toBe(204);
    expect(await hers(id)).toMatchObject({ step: 'todo', drop: null, redo: 'Une phrase inventée' });
    expect((await agencys(id))?.drop).toBeNull();
    // Said on the order alone, never a second time in « À tourner ».
    const content = CreatorContentSchema.parse((await call('GET', 'creator-space/content', 'nora')).json());
    expect(content.redone).toEqual([]);

    const unreadable = dropFor(id);
    expect((await send(unreadable)).statusCode).toBe(200);
    await receive(unreadable, 'refused');
    expect((await hers(id))?.drop).toBeNull();
    expect((await hers(id))?.redo).not.toBeNull();
    const last = dropFor(id);
    expect((await send(last)).statusCode).toBe(200);
    await receive(last);
    expect(await hers(id)).toMatchObject({ drop: { id: last.id, ready: true }, redo: null });
  });

  it('is one fan’s alone: no stock, no other category, no description asked', async () => {
    const id = await order();
    const body = dropFor(id);
    await send(body);
    await receive(body);
    const stock = ContentStockSchema.parse((await call('GET', `creators/${nora}/stock`, 'owner')).json());
    expect(JSON.stringify(stock)).not.toContain(body.id);
    const moved = await call('PATCH', `creators/${nora}/drops/${body.id}`, 'owner', {
      category: 'sale_video',
    });
    expect(moved.statusCode, moved.body).toBe(422);
    const jobs = await test.admin.db.execute(
      sql`select task_identifier from graphile_worker.jobs where task_identifier = 'content_drops.describe_file'`,
    );
    expect(jobs.rows).toEqual([]);
  });

  it('is told to the agency as an order to send, to her as an order to make again', async () => {
    const id = await order();
    const body = dropFor(id);
    const from = new Date(Date.now() - 1000);
    await send(body);
    await receive(body);
    const to = () => new Date(Date.now() + 1000);
    const team = createTeamNoticeSource(test.service.db, () => Promise.resolve('Europe/Paris'));
    expect((await team.between(from, to())).map((notice) => notice.subject.kind)).toContain('order_drop');
    await call('POST', `creators/${nora}/drops/${body.id}/redo`, 'owner', { sentence: 'Une phrase' });
    const { waiting } = await createCreatorNoticeSource(test.service.db).waitingOn(nora, from, to());
    expect(waiting.redo.ofOrders).toBe(true);
    expect(waiting.redo.photos + waiting.redo.videos + waiting.redo.contents).toBeGreaterThan(0);
  });

  it('is never late once it reached the agency', async () => {
    const updatedAt = new Date(Date.now() - 90 * 24 * HOUR);
    const dropped = await order({ updatedAt });
    const waiting = await order({ updatedAt });
    const grid = emptyCustomPriceGrid();
    await test.admin.db.insert(schema.customPriceGrids).values({
      creatorId: nora,
      version: 1,
      grid: { ...grid, delays: { ...grid.delays, deliveryDays: 7 } },
    });
    const body = dropFor(dropped);
    await send(body);
    await receive(body);
    await test.admin.db.execute(sql`select graphile_worker.add_job('custom_orders.unanswered', '{}'::json)`);
    await runOnce({
      pgPool: test.admin.pool,
      taskList: { 'custom_orders.unanswered': app.tasks['custom_orders.unanswered'] },
    });
    const late = await test.admin.db
      .select({ payload: schema.domainEvents.payload })
      .from(schema.domainEvents)
      .where(eq(schema.domainEvents.type, 'custom_order_late'));
    const told = late.map((event) => event.payload);
    expect(told).toContainEqual({ orderId: waiting, by: 'overdue' });
    expect(told).not.toContainEqual({ orderId: dropped, by: 'overdue' });
  });
});
