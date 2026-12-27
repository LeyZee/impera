import { randomBytes } from 'node:crypto';

import {
  AvailabilityIdSchema,
  CreatorAgendaSchema,
  CreatorCustomOrderSchema,
  CreatorCustomOrdersSchema,
  CustomPriceGridViewSchema,
  CreatorIdSchema,
  CustomOrderListSchema,
  CustomOrderViewSchema,
  emptyCustomPriceGrid,
  EVENT_PAYLOADS,
  FanIdSchema,
  newId,
  PlatformAccountIdSchema,
  SalesLineIdSchema,
  TeamMemberIdSchema,
  type CreatorId,
  type FanId,
  type CustomOrderReading,
  type OpenCustomOrder,
} from '@impera/contracts';
import { and, eq, schema, withAdmin, withTenant } from '@impera/db';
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

/**
 * His custom orders as the agency reads and answers them (ADR 0159 § A.3): the owner and a manager who follows her
 * read; the owner alone enters her yes at a price or her no, then each step up to delivery. Invented people, creators,
 * fans and prices only (ADR 0010).
 */
describe('/v1/creators/:creatorId/custom-orders', () => {
  let test: TestDb;
  let app: App;
  let server: Server;
  let nora: CreatorId;
  let ines: CreatorId;
  let fan: FanId;
  let counter = 0;
  const cookies: Record<'owner' | 'manager' | 'chatter' | 'nora', string> = {
    owner: '',
    manager: '',
    chatter: '',
    nora: '',
  };

  const call = (method: 'GET' | 'POST' | 'PUT', path: string, who: keyof typeof cookies, body?: object) =>
    server.inject({
      method,
      url: `/v1/creators/${path}`,
      headers: { cookie: cookies[who], origin: DASHBOARD_ORIGIN },
      ...(body === undefined ? {} : { payload: body }),
    });

  async function account(email: string, set: Partial<typeof schema.user.$inferInsert>) {
    const { userId } = await createOwner(app.auth, app.db.db, { email, name: email, password: PASSWORD });
    await test.admin.db.update(schema.user).set(set).where(eq(schema.user.id, userId));
    return { userId, cookie: await signIn(server, email, PASSWORD) };
  }

  const VIDEO: CustomOrderReading = {
    format: 'video',
    supplements: [],
    minutes: 3,
    details: { what: 'test', when: 'test' },
  };

  const CAM: CustomOrderReading = {
    format: 'video_call_talk',
    supplements: [],
    minutes: 30,
    details: { what: 'test', duration: 'test', availability: 'test' },
  };

  /** The agent's turn opens his order and sends her the card (a video unless said, every essential box filled). */
  async function cardReady(reading: CustomOrderReading = VIDEO): Promise<string> {
    counter += 1;
    const order: OpenCustomOrder | null = null;
    const turn = customOrderTurn({
      asksForService: true,
      reading,
      order,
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
    const listed = CustomOrderListSchema.parse((await call('GET', `${nora}/custom-orders`, 'owner')).json());
    const open = listed.orders.find(
      (one) => one.state === 'awaiting_creator' && one.format === reading.format,
    );
    if (open === undefined) throw new Error('no card');
    return open.id;
  }

  beforeAll(async () => {
    test = await createTestDb(inject('pgSuperuserUrl'));
    const config = testConfig({
      DATABASE_URL: test.appUrl,
      DATABASE_SERVICE_URL: test.serviceUrl,
      CREDENTIALS_ENCRYPTION_KEYS: `v1:${randomBytes(32).toString('base64')}`,
    });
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
    ] as const)
      await test.admin.db
        .insert(schema.creators)
        .values({ id, nameKey: id, displayName: label, timezone: 'Europe/Paris' });
    await createOwner(app.auth, app.db.db, {
      email: 'owner@example.test',
      name: 'Owner',
      password: PASSWORD,
    });
    cookies.owner = await signIn(server, 'owner@example.test', PASSWORD);
    for (const [who, teamRole] of [
      ['manager', 'manager'],
      ['chatter', 'chatter'],
    ] as const) {
      const member = await account(`${who}@example.test`, { role: 'operator', creatorIds: [nora, ines] });
      await test.admin.db.insert(schema.teamMembers).values({
        id: newId(TeamMemberIdSchema),
        userId: member.userId,
        teamRole,
        firstName: 'Prénom',
        lastName: 'Inventé',
        displayName: `Membre ${who}`,
        country: 'BJ',
        timeZone: 'Africa/Porto-Novo',
        joinedOn: '2026-10-01',
      });
      cookies[who] = member.cookie;
    }
    cookies.nora = (await account('nora@example.test', { role: 'creator', creatorIds: [nora] })).cookie;
    // An invented fan of Nora and his order, read by the agent's turn (ADR 0010).
    const accountId = newId(PlatformAccountIdSchema);
    fan = newId(FanIdSchema);
    await withAdmin(test.admin.db, async (tx) => {
      await tx
        .insert(schema.platformAccounts)
        .values({ id: accountId, creatorId: nora, platform: 'reveal', handle: 'nora-demo' });
      await tx.insert(schema.fans).values({
        id: fan,
        creatorId: nora,
        platformAccountId: accountId,
        platformFanId: 'fan-1',
        displayName: 'Basile',
      });
    });
  });

  afterAll(async () => {
    await server.close();
    await app.shutdown();
    await test.close();
  });

  it('the owner and a manager who follows her read the card; a chatter and her own account read nothing', async () => {
    const id = await cardReady();
    for (const who of ['owner', 'manager'] as const) {
      const response = await call('GET', `${nora}/custom-orders`, who);
      expect(response.statusCode, who).toBe(200);
      const [first] = CustomOrderListSchema.parse(response.json()).orders;
      expect(first).toMatchObject({ id, fanName: 'Basile', state: 'awaiting_creator', priceMinor: null });
      expect(first?.card).toMatchObject({ format: 'video', to: 'creator' });
    }
    expect((await call('GET', `${nora}/custom-orders`, 'chatter')).statusCode).toBe(404);
    expect((await call('GET', `${nora}/custom-orders`, 'nora')).statusCode).toBe(403);
  });

  it('her yes at a price sets half of a video as the deposit, then received, then delivered', async () => {
    const id = await cardReady();
    expect(
      (
        await call('POST', `${nora}/custom-orders/${id}/decision`, 'manager', {
          decision: 'yes',
          priceMinor: 5000,
        })
      ).statusCode,
    ).toBe(403);
    const yes = await call('POST', `${nora}/custom-orders/${id}/decision`, 'owner', {
      decision: 'yes',
      priceMinor: 5000,
    });
    expect(yes.statusCode).toBe(200);
    expect(CustomOrderViewSchema.parse(yes.json())).toMatchObject({
      state: 'creator_yes',
      priceMinor: 5000,
      depositMinor: 2500,
    });
    // Answered once: a second answer is refused, not applied.
    expect(
      (await call('POST', `${nora}/custom-orders/${id}/decision`, 'owner', { decision: 'no' })).statusCode,
    ).toBe(409);
    const paid = await call('POST', `${nora}/custom-orders/${id}/advance`, 'owner', { to: 'deposit_paid' });
    expect(CustomOrderViewSchema.parse(paid.json()).state).toBe('deposit_paid');
    const delivered = await call('POST', `${nora}/custom-orders/${id}/advance`, 'owner', { to: 'delivered' });
    expect(CustomOrderViewSchema.parse(delivered.json()).state).toBe('delivered');
    const active = CustomOrderListSchema.parse((await call('GET', `${nora}/custom-orders`, 'owner')).json());
    expect(active.orders.some((one) => one.id === id)).toBe(false);
    const all = CustomOrderListSchema.parse(
      (await call('GET', `${nora}/custom-orders?scope=all`, 'owner')).json(),
    );
    expect(all.orders.find((one) => one.id === id)?.state).toBe('delivered');
  });

  it('never books a cam in another creator’s dispo cam (ADR 0159 § 5)', async () => {
    const [someone] = await test.admin.db.select({ id: schema.user.id }).from(schema.user).limit(1);
    if (someone === undefined) throw new Error('no user');
    const hour = 3_600_000;
    const opens = new Date(Math.ceil((Date.now() + 2 * hour) / hour) * hour);
    // Ines opens a dispo cam; Nora has none.
    await test.admin.db.insert(schema.creatorAvailabilities).values({
      id: newId(AvailabilityIdSchema),
      creatorId: ines,
      kind: 'once',
      startsAt: opens,
      endsAt: new Date(opens.getTime() + 2 * hour),
      opensTo: 'cam',
      createdBy: someone.id,
    });
    const id = await cardReady(CAM);
    await call('POST', `${nora}/custom-orders/${id}/decision`, 'owner', {
      decision: 'yes',
      priceMinor: 5000,
    });
    const paid = await call('POST', `${nora}/custom-orders/${id}/advance`, 'owner', { to: 'deposit_paid' });
    expect(CustomOrderViewSchema.parse(paid.json())).toMatchObject({ state: 'deposit_paid', cam: null });
    // Delivered, so the next test starts with no cam of Nora's booked.
    await call('POST', `${nora}/custom-orders/${id}/advance`, 'owner', { to: 'delivered' });
  });

  it('a video call paid in full takes its slot in her dispo cam, the next one waits its margin (ADR 0159 § 5)', async () => {
    const hour = 3_600_000;
    const opens = new Date(Math.ceil((Date.now() + 2 * hour) / hour) * hour);
    const dispo = await server.inject({
      method: 'POST',
      url: '/v1/creator-space/availabilities',
      headers: { cookie: cookies.nora, origin: DASHBOARD_ORIGIN },
      payload: {
        id: newId(AvailabilityIdSchema),
        when: {
          kind: 'once',
          startsAt: opens.toISOString(),
          endsAt: new Date(opens.getTime() + 2 * hour).toISOString(),
        },
        opensTo: 'cam',
      },
    });
    expect(dispo.statusCode).toBe(200);
    // Her cam delays not typed yet: no slot is proposed nor booked, a person fixes the hour (règle 8 bis).
    const untyped = await cardReady(CAM);
    await call('POST', `${nora}/custom-orders/${untyped}/decision`, 'owner', {
      decision: 'yes',
      priceMinor: 5000,
    });
    expect((await app.modules.customOrders.camProposal(nora, fan, new Date()))?.slot).toBeNull();
    const unbooked = await call('POST', `${nora}/custom-orders/${untyped}/advance`, 'owner', {
      to: 'deposit_paid',
    });
    expect(CustomOrderViewSchema.parse(unbooked.json()).cam).toBeNull();
    await call('POST', `${nora}/custom-orders/${untyped}/advance`, 'owner', { to: 'delivered' });
    // Charles types them (invented values, never the agency's).
    const empty = emptyCustomPriceGrid();
    const typed = await call('PUT', `${nora}/custom-prices`, 'owner', {
      baseVersion: 0,
      grid: {
        ...empty,
        delays: { ...empty.delays, camNoticeMinutes: 11, camMarginMinutes: 10, camSoonMinutes: 53 },
      },
    });
    expect(typed.statusCode).toBe(200);
    const paidCam = async (): Promise<unknown> => {
      const id = await cardReady(CAM);
      // Before her yes, no slot exists for him: no hour can reach him (Charles, 26/11).
      expect(await app.modules.customOrders.camProposal(nora, fan, new Date())).toBeNull();
      const yes = await call('POST', `${nora}/custom-orders/${id}/decision`, 'owner', {
        decision: 'yes',
        priceMinor: 5000,
      });
      // A video call is paid in full first.
      expect(CustomOrderViewSchema.parse(yes.json())).toMatchObject({ depositMinor: 5000, cam: null });
      // Her yes given: the slot the code would book, the one the agent proposes.
      const proposal = await app.modules.customOrders.camProposal(nora, fan, new Date());
      expect(proposal?.cam).toEqual({ orderId: id, camKind: 'talk', minutes: 30, startsAt: null });
      const paid = await call('POST', `${nora}/custom-orders/${id}/advance`, 'owner', { to: 'deposit_paid' });
      const booked = CustomOrderViewSchema.parse(paid.json()).cam;
      expect(booked?.startsAt).toBe(proposal?.slot?.startsAt.toISOString());
      // Paid: nothing left to propose.
      expect(await app.modules.customOrders.camProposal(nora, fan, new Date())).toBeNull();
      return booked;
    };
    const at = (minutes: number): string => new Date(opens.getTime() + minutes * 60_000).toISOString();
    expect(await paidCam()).toEqual({ startsAt: at(0), endsAt: at(30) });
    expect(await paidCam()).toEqual({ startsAt: at(40), endsAt: at(70) });
    // Her agenda shows both cams, when and with whom, never the price (Charles, 27/11).
    const day = opens.toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' });
    const agenda = await server.inject({
      method: 'GET',
      url: `/v1/creator-space/agenda?from=${day}&to=${day}`,
      headers: { cookie: cookies.nora, origin: DASHBOARD_ORIGIN },
    });
    expect(agenda.statusCode).toBe(200);
    expect(CreatorAgendaSchema.parse(agenda.json()).cams).toEqual([
      { startsAt: at(0), endsAt: at(30), fanName: 'Basile' },
      { startsAt: at(40), endsAt: at(70), fanName: 'Basile' },
    ]);
  });

  it('« heure convenue »: the owner sets a paid cam where no dispo had room, moves it, and is told why not', async () => {
    const id = await cardReady(CAM);
    const time = (body: object, who: keyof typeof cookies = 'owner', creator = nora, order = id) =>
      call('POST', `${creator}/custom-orders/${order}/cam-time`, who, body);
    const minute = 60_000;
    const start = Math.ceil(Date.now() / minute) * minute + 10 * 24 * 60 * minute;
    const at = (minutes: number): string => new Date(start + minutes * minute).toISOString();
    // No hour before her yes nor before he paid.
    expect((await time({ startsAt: at(0) })).json()).toMatchObject({
      error: { code: 'custom_order_move_conflict' },
    });
    await call('POST', `${nora}/custom-orders/${id}/decision`, 'owner', {
      decision: 'yes',
      priceMinor: 5000,
    });
    expect((await time({ startsAt: at(0) })).statusCode).toBe(409);
    await call('POST', `${nora}/custom-orders/${id}/advance`, 'owner', { to: 'deposit_paid' });
    // Whatever room the tests above left in her dispos: as when none had any.
    await test.admin.db
      .update(schema.customOrders)
      .set({ camStartsAt: null, camEndsAt: null })
      .where(eq(schema.customOrders.id, id));

    for (const who of ['manager', 'chatter', 'nora'] as const)
      expect((await time({ startsAt: at(0) }, who)).statusCode).toBe(403);
    expect((await time({ startsAt: at(0) }, 'owner', ines)).statusCode).toBe(404);
    expect((await time({ startsAt: 'demain soir' })).statusCode).toBe(400);
    expect((await time({ startsAt: new Date(Date.now() - minute).toISOString() })).json()).toMatchObject({
      error: { code: 'custom_order_cam_time_conflict', details: { why: 'past' } },
    });

    const set = await time({ startsAt: at(0) });
    expect(set.statusCode).toBe(200);
    expect(CustomOrderViewSchema.parse(set.json())).toMatchObject({
      state: 'deposit_paid',
      cam: { startsAt: at(0), endsAt: at(30) },
    });
    // Moved by a quarter of an hour: its own slot is never in its way.
    expect(CustomOrderViewSchema.parse((await time({ startsAt: at(15) })).json()).cam).toEqual({
      startsAt: at(15),
      endsAt: at(45),
    });

    // Her phone says each hour once: she did not choose it.
    const told = await test.admin.db
      .select({ key: schema.notificationDeliveries.objectKey })
      .from(schema.notificationDeliveries);
    expect(told.map((row) => row.key).filter((key) => key.startsWith(`cam_hour:${id}`))).toEqual(
      expect.arrayContaining([`cam_hour:${id}:${at(0)}`, `cam_hour:${id}:${at(15)}`]),
    );

    // Another paid cam of hers never falls on it.
    const other = await cardReady(CAM);
    await call('POST', `${nora}/custom-orders/${other}/decision`, 'owner', {
      decision: 'yes',
      priceMinor: 5000,
    });
    await call('POST', `${nora}/custom-orders/${other}/advance`, 'owner', { to: 'deposit_paid' });
    expect((await time({ startsAt: at(0) }, 'owner', nora, other)).json()).toMatchObject({
      error: { details: { why: 'taken' } },
    });

    // Her agenda and her own list show the hour, and the audit says who, never when.
    const day = new Date(start).toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' });
    const next = new Date(start + 24 * 60 * minute).toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' });
    const agenda = await server.inject({
      method: 'GET',
      url: `/v1/creator-space/agenda?from=${day}&to=${next}`,
      headers: { cookie: cookies.nora, origin: DASHBOARD_ORIGIN },
    });
    expect(CreatorAgendaSchema.parse(agenda.json()).cams).toContainEqual({
      startsAt: at(15),
      endsAt: at(45),
      fanName: 'Basile',
    });
    const audit = await test.admin.db
      .select({ details: schema.auditLog.details })
      .from(schema.auditLog)
      .where(and(eq(schema.auditLog.action, 'custom_order.cam_time'), eq(schema.auditLog.entityId, id)));
    expect(audit.map((row) => row.details)).toEqual(
      expect.arrayContaining([{ moved: false }, { moved: true }]),
    );

    // Nobody writes to him any more: the cam is paused, no hour is agreed (Charles 18/12/2026).
    const [paid] = await test.admin.db
      .select({ fanId: schema.customOrders.fanId })
      .from(schema.customOrders)
      .where(eq(schema.customOrders.id, id));
    const flagged = (flags: object) =>
      test.admin.db
        .update(schema.fans)
        .set({ flags })
        .where(eq(schema.fans.id, paid?.fanId ?? ''));
    await flagged({ doNotContact: true });
    expect((await time({ startsAt: at(120) })).json()).toMatchObject({
      error: { details: { why: 'paused' } },
    });
    const list = CustomOrderListSchema.parse((await call('GET', `${nora}/custom-orders`, 'owner')).json());
    expect(list.orders.find((order) => order.id === id)?.paused).toBe(true);
    await flagged({});
    for (const order of [id, other])
      await call('POST', `${nora}/custom-orders/${order}/advance`, 'owner', { to: 'cancelled' });
  });

  it('her no closes the order; a price out of bounds is refused', async () => {
    const id = await cardReady();
    expect(
      (
        await call('POST', `${nora}/custom-orders/${id}/decision`, 'owner', {
          decision: 'yes',
          priceMinor: 50,
        })
      ).statusCode,
    ).toBe(400);
    const no = await call('POST', `${nora}/custom-orders/${id}/decision`, 'owner', { decision: 'no' });
    expect(CustomOrderViewSchema.parse(no.json()).state).toBe('creator_no');
  });

  it('an order of another creator reads as none', async () => {
    const id = await cardReady();
    expect(
      (await call('POST', `${ines}/custom-orders/${id}/decision`, 'owner', { decision: 'no' })).statusCode,
    ).toBe(404);
    const listed = CustomOrderListSchema.parse((await call('GET', `${ines}/custom-orders`, 'owner')).json());
    expect(listed.orders).toEqual([]);
  });
  it('her own app lists her orders and takes her answer, never another creator’s (maquette « Commandes de fans »)', async () => {
    const space = (method: 'GET' | 'POST', path: string, who: keyof typeof cookies, body?: object) =>
      server.inject({
        method,
        url: `/v1/creator-space/${path}`,
        headers: { cookie: cookies[who], origin: DASHBOARD_ORIGIN },
        ...(body === undefined ? {} : { payload: body }),
      });
    // Her « Temps pour répondre », typed by the owner (an invented value).
    const grid = CustomPriceGridViewSchema.parse(
      (await call('GET', `${nora}/custom-prices`, 'owner')).json(),
    );
    const saved = await call('PUT', `${nora}/custom-prices`, 'owner', {
      baseVersion: grid.version,
      grid: { ...grid.grid, delays: { ...grid.grid.delays, answerHours: 5 } },
    });
    expect(saved.statusCode).toBe(200);
    // What he paid her: a tip and a refunded one, invented.
    const [own] = await test.admin.db
      .select({ id: schema.platformAccounts.id })
      .from(schema.platformAccounts)
      .where(eq(schema.platformAccounts.creatorId, nora));
    if (own === undefined) throw new Error('no account');
    const line = (event: 'sale' | 'refund', platformSaleId: string, grossMinor: number) => ({
      id: newId(SalesLineIdSchema),
      creatorId: nora,
      platformAccountId: own.id,
      platform: 'reveal' as const,
      platformSaleId,
      event,
      saleType: 'tip' as const,
      status: event === 'sale' ? ('paid' as const) : ('refunded' as const),
      occurredAt: new Date(),
      platformModelId: 'model-demo',
      platformFanId: 'fan-1',
      currency: 'EUR' as const,
      grossInclVatMinor: grossMinor,
      grossExclVatMinor: grossMinor,
      netMinor: grossMinor,
      agencyMinor: 0,
      creatorMinor: grossMinor,
      position: `p-${platformSaleId}-${event}`,
      inputsHash: `h-${platformSaleId}-${event}`,
    });
    await withAdmin(test.admin.db, (tx) =>
      tx
        .insert(schema.platformSales)
        .values([line('sale', 'her-1', 4200), line('sale', 'her-2', 1000), line('refund', 'her-2', 1000)]),
    );

    const id = await cardReady();
    const listed = await space('GET', 'custom-orders', 'nora');
    expect(listed.statusCode).toBe(200);
    const mine = CreatorCustomOrdersSchema.parse(listed.json()).orders.find((one) => one.id === id);
    expect(mine).toMatchObject({ fanName: 'Basile', step: 'decide', priceMinor: null });
    expect(mine?.fanSpentMinor).toBeGreaterThanOrEqual(4200);
    expect(mine?.answerBy).toBe(
      mine === undefined ? null : new Date(new Date(mine.updatedAt).getTime() + 5 * 3_600_000).toISOString(),
    );
    // The agency's side stays the agency's: her app never opens the agency's list, the agency never opens hers.
    expect((await space('GET', 'custom-orders', 'owner')).statusCode).toBe(403);

    const yes = await space('POST', `custom-orders/${id}/decision`, 'nora', {
      decision: 'yes',
      priceMinor: 6000,
    });
    expect(yes.statusCode).toBe(200);
    expect(CreatorCustomOrderSchema.parse(yes.json())).toMatchObject({
      step: 'payment',
      priceMinor: 6000,
      answerBy: null,
    });
    const [audit] = await test.admin.db
      .select({ details: schema.auditLog.details, userId: schema.auditLog.userId })
      .from(schema.auditLog)
      .where(eq(schema.auditLog.entityId, id));
    expect(audit?.details).toMatchObject({ from: 'awaiting_creator', to: 'creator_yes', by: 'creator' });
    expect(JSON.stringify(audit?.details)).not.toContain('6000');
    // Answered once: a second answer is refused.
    expect((await space('POST', `custom-orders/${id}/decision`, 'nora', { decision: 'no' })).statusCode).toBe(
      409,
    );

    // An order of Ines is invisible to Nora, by list and by id.
    const inesFan = newId(FanIdSchema);
    const inesAccount = newId(PlatformAccountIdSchema);
    await withAdmin(test.admin.db, async (tx) => {
      await tx
        .insert(schema.platformAccounts)
        .values({ id: inesAccount, creatorId: ines, platform: 'reveal', handle: 'ines-demo' });
      await tx.insert(schema.fans).values({
        id: inesFan,
        creatorId: ines,
        platformAccountId: inesAccount,
        platformFanId: 'fan-1',
        displayName: 'Autre',
      });
    });
    const turn = customOrderTurn({
      asksForService: true,
      reading: VIDEO,
      order: null,
      stop: 'none',
      chatterOnShift: false,
      grid: null,
    });
    await withTenant(test.app.db, ines, (tx) =>
      orderStore.record(tx, {
        creatorId: ines,
        fanId: inesFan,
        inboundMessageId: 'm-ines',
        turn,
        at: new Date(),
      }),
    );
    const [theirs] = await test.admin.db
      .select({ id: schema.customOrders.id })
      .from(schema.customOrders)
      .where(eq(schema.customOrders.creatorId, ines));
    if (theirs === undefined) throw new Error('no order of Ines');
    const hers = CreatorCustomOrdersSchema.parse((await space('GET', 'custom-orders', 'nora')).json()).orders;
    expect(hers.some((one) => one.id === theirs.id)).toBe(false);
    expect(
      (
        await space('POST', `custom-orders/${theirs.id}/decision`, 'nora', {
          decision: 'yes',
          priceMinor: 6000,
        })
      ).statusCode,
    ).toBe(404);
    expect(
      (await space('POST', `custom-orders/${theirs.id}/cam-outcome`, 'nora', { outcome: 'no_show' }))
        .statusCode,
    ).toBe(404);
    expect((await space('POST', `custom-orders/${theirs.id}/late`, 'nora')).statusCode).toBe(404);
  });

  it('her cam once started: « C’est fait » closes it, « Il n’est pas venu » frees it, then loses it past her reports', async () => {
    const space = (path: string, body: object) =>
      server.inject({
        method: 'POST',
        url: `/v1/creator-space/${path}`,
        headers: { cookie: cookies.nora, origin: DASHBOARD_ORIGIN },
        payload: body,
      });
    // One report allowed (an invented count, never the agency's).
    const grid = CustomPriceGridViewSchema.parse(
      (await call('GET', `${nora}/custom-prices`, 'owner')).json(),
    );
    await call('PUT', `${nora}/custom-prices`, 'owner', {
      baseVersion: grid.version,
      grid: { ...grid.grid, delays: { ...grid.grid.delays, camReschedules: 1 } },
    });
    /** A cam paid in full, its slot set by hand at `startsAt` (the code books only ahead). */
    const paidCamAt = async (startsAt: Date): Promise<string> => {
      const id = await cardReady(CAM);
      await call('POST', `${nora}/custom-orders/${id}/decision`, 'owner', {
        decision: 'yes',
        priceMinor: 5000,
      });
      await call('POST', `${nora}/custom-orders/${id}/advance`, 'owner', { to: 'deposit_paid' });
      await test.admin.db
        .update(schema.customOrders)
        .set({ camStartsAt: startsAt, camEndsAt: new Date(startsAt.getTime() + 30 * 60_000) })
        .where(eq(schema.customOrders.id, id));
      return id;
    };
    const past = new Date(Date.now() - 10 * 60_000);
    const held = async (id: string) =>
      (
        await test.admin.db
          .select({ payload: schema.domainEvents.payload })
          .from(schema.domainEvents)
          .where(eq(schema.domainEvents.type, 'custom_order_held'))
      )
        .map((row) => row.payload)
        .filter((payload) => EVENT_PAYLOADS.custom_order_held.safeParse(payload).data?.orderId === id);

    // Not started yet: nothing to say.
    const coming = await paidCamAt(new Date(Date.now() + 3_600_000));
    expect((await space(`custom-orders/${coming}/cam-outcome`, { outcome: 'done' })).statusCode).toBe(409);

    // Still on: not made yet (he may be seen missing, below).
    const running = await paidCamAt(past);
    expect((await space(`custom-orders/${running}/cam-outcome`, { outcome: 'done' })).statusCode).toBe(409);

    const made = await paidCamAt(new Date(Date.now() - 40 * 60_000));
    const done = await space(`custom-orders/${made}/cam-outcome`, { outcome: 'done' });
    expect(done.statusCode).toBe(200);
    expect(CreatorCustomOrderSchema.parse(done.json())).toMatchObject({ state: 'delivered', step: 'done' });

    const missed = await paidCamAt(past);
    const first = await space(`custom-orders/${missed}/cam-outcome`, { outcome: 'no_show' });
    expect(CreatorCustomOrderSchema.parse(first.json())).toMatchObject({ state: 'deposit_paid', cam: null });
    expect(await held(missed)).toEqual([{ orderId: missed, why: 'no_show' }]);
    // Placed again by the agency, missed again: past her one report, the cam is lost, never refunded.
    await test.admin.db
      .update(schema.customOrders)
      .set({ camStartsAt: past, camEndsAt: new Date(past.getTime() + 30 * 60_000) })
      .where(eq(schema.customOrders.id, missed));
    const second = await space(`custom-orders/${missed}/cam-outcome`, { outcome: 'no_show' });
    expect(CreatorCustomOrderSchema.parse(second.json())).toMatchObject({ state: 'cancelled', cam: null });
    expect(await held(missed)).toEqual([
      { orderId: missed, why: 'no_show' },
      { orderId: missed, why: 'lost' },
    ]);
    // Said already: the order is no longer a cam to tell.
    expect((await space(`custom-orders/${made}/cam-outcome`, { outcome: 'no_show' })).statusCode).toBe(409);
  });

  it('her video to make: due her delivery delay after payment, « pas à temps » told once, never for a cam', async () => {
    const say = (path: string) =>
      server.inject({
        method: 'POST',
        url: `/v1/creator-space/${path}`,
        headers: { cookie: cookies.nora, origin: DASHBOARD_ORIGIN },
      });
    // Two days to deliver (an invented delay, never the agency's).
    const grid = CustomPriceGridViewSchema.parse(
      (await call('GET', `${nora}/custom-prices`, 'owner')).json(),
    );
    await call('PUT', `${nora}/custom-prices`, 'owner', {
      baseVersion: grid.version,
      grid: { ...grid.grid, delays: { ...grid.grid.delays, deliveryDays: 2 } },
    });
    const video = await cardReady(VIDEO);
    await call('POST', `${nora}/custom-orders/${video}/decision`, 'owner', {
      decision: 'yes',
      priceMinor: 5000,
    });
    // Not hers to do before he pays.
    expect((await say(`custom-orders/${video}/late`)).statusCode).toBe(409);
    await call('POST', `${nora}/custom-orders/${video}/advance`, 'owner', { to: 'deposit_paid' });
    const [paid] = await test.admin.db
      .select({ at: schema.customOrders.updatedAt })
      .from(schema.customOrders)
      .where(eq(schema.customOrders.id, video));
    if (paid === undefined) throw new Error('no video');
    const listed = CreatorCustomOrdersSchema.parse(
      (
        await server.inject({
          method: 'GET',
          url: '/v1/creator-space/custom-orders',
          headers: { cookie: cookies.nora },
        })
      ).json(),
    ).orders.find((one) => one.id === video);
    expect(listed).toMatchObject({
      step: 'todo',
      lateTold: false,
      deliverBy: new Date(paid.at.getTime() + 2 * 24 * 3_600_000).toISOString(),
    });

    const told = await say(`custom-orders/${video}/late`);
    expect(told.statusCode).toBe(200);
    expect(CreatorCustomOrderSchema.parse(told.json())).toMatchObject({
      lateTold: true,
      state: 'deposit_paid',
    });
    // Said again: nothing more.
    expect((await say(`custom-orders/${video}/late`)).statusCode).toBe(200);
    const late = await test.admin.db
      .select({ payload: schema.domainEvents.payload })
      .from(schema.domainEvents)
      .where(eq(schema.domainEvents.type, 'custom_order_late'));
    expect(late.map((row) => row.payload)).toEqual([{ orderId: video, by: 'creator' }]);

    // A cam is never a video to deliver.
    const cam = await cardReady(CAM);
    await call('POST', `${nora}/custom-orders/${cam}/decision`, 'owner', {
      decision: 'yes',
      priceMinor: 5000,
    });
    await call('POST', `${nora}/custom-orders/${cam}/advance`, 'owner', { to: 'deposit_paid' });
    expect((await say(`custom-orders/${cam}/late`)).statusCode).toBe(409);
  });
});
