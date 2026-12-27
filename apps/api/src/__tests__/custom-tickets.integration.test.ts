import { randomBytes, randomUUID } from 'node:crypto';

import {
  AvailabilityIdSchema,
  ConversationIdSchema,
  CreatorCustomOrderSchema,
  CreatorCustomOrdersSchema,
  CreatorIdSchema,
  CustomOrderListSchema,
  CustomOrderViewSchema,
  CustomPriceGridViewSchema,
  CustomTicketSchema,
  emptyCustomPriceGrid,
  EVENT_PAYLOADS,
  EventIdSchema,
  FanIdSchema,
  MessageIdSchema,
  MyTicketsSchema,
  newId,
  PlatformAccountIdSchema,
  SalesLineIdSchema,
  ShiftIdSchema,
  TeamMemberIdSchema,
  TeamTicketSchema,
  TeamTicketsSchema,
  TicketQuoteSchema,
  TicketSlotsSchema,
  type ConversationId,
  type CreatorId,
  type FanId,
} from '@impera/contracts';
import { eq, schema, withTenant } from '@impera/db';
import { createTestDb, type TestDb } from '@impera/db/testing';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { z } from 'zod';

import { createOwner } from '../auth';
import { createApp, type App } from '../composition-root';
import { createLogger } from '../logger';
import { customOrderTurn } from '../modules/custom-orders';
import { hourWords } from '../modules/custom-orders/domain/ticket';
import { createDrizzleCustomOrderStore } from '../modules/custom-orders/infra/db/order-store';
import { buildServer, type Server } from '../server';

import { testConfig } from './support/config';
import { DASHBOARD_ORIGIN, signIn } from './support/sign-in';

const PASSWORD = 'correct horse battery';
const MINUTE = 60_000;
type Who = 'owner' | 'stranger' | 'first' | 'second' | 'off' | 'nora' | 'ines';

/** Tomorrow evening: every hour of the test is to come for the server too, whatever the hour it runs at. */
const TOMORROW = new Date(Date.now() + 24 * 60 * MINUTE).toISOString().slice(0, 10);
const at = (hour: string): string => `${TOMORROW}T${hour}:00.000Z`;

/**
 * « Pour lui seul » (ADR 0211) through the real app: a chatter writes for her what a fan wants, she answers it as she
 * does Lyah's, and the hour she agreed to is the one booked. Invented people, prices, words and delays only (ADR 0010).
 */
describe('a ticket a chatter writes for her (ADR 0211)', () => {
  let test: TestDb;
  let app: App;
  let server: Server;
  const nora: CreatorId = newId(CreatorIdSchema);
  const ines: CreatorId = newId(CreatorIdSchema);
  const account = newId(PlatformAccountIdSchema);
  const cookies = new Map<Who, string>();
  const users = new Map<Who, string>();
  let now = new Date(at('17:00'));

  const call = (method: 'GET' | 'POST' | 'PUT', url: string, who: Who, body?: object) =>
    server.inject({
      method,
      url: `/v1/${url}`,
      headers: { cookie: cookies.get(who) ?? '', origin: DASHBOARD_ORIGIN },
      ...(body === undefined ? {} : { payload: body }),
    });
  const codeOf = (response: { json: () => unknown }): string =>
    z.object({ error: z.object({ code: z.string() }) }).parse(response.json()).error.code;
  const base = `creators/${nora}/tickets`;
  const team = async (who: Who, conversationId: string) =>
    TeamTicketsSchema.parse((await call('GET', `${base}?conversationId=${conversationId}`, who)).json());
  const slots = async (minutes: number, who: Who = 'first') =>
    TicketSlotsSchema.parse((await call('GET', `${base}/slots?minutes=${String(minutes)}`, who)).json());
  const hers = async () =>
    CreatorCustomOrdersSchema.parse((await call('GET', 'creator-space/custom-orders', 'nora')).json()).orders;
  const her = (id: string, gesture: string, body: object, who: Who = 'nora') =>
    call('POST', `creator-space/custom-orders/${id}/${gesture}`, who, body);

  const cam = (startsAt: string, more: object = {}) => ({
    kind: 'cam',
    minutes: 60,
    startsAt,
    tone: 'talk',
    story: 'Il veut lui montrer ses plantes',
    outfit: null,
    main: null,
    ...more,
  });
  const PHOTO = {
    kind: 'photo',
    count: 2,
    tone: 'soft',
    pose: 'Assise près de la fenêtre',
    outfit: null,
    place: null,
    when: 'week',
  };
  const bodyOf = (conversationId: string, content: object, more: object = {}) => ({
    id: randomUUID(),
    conversationId,
    content,
    messageIds: [],
    cleared: [],
    payNow: false,
    ...more,
  });
  const sent = async (conversationId: string, content: object, more: object = {}, who: Who = 'first') => {
    const response = await call('POST', base, who, bodyOf(conversationId, content, more));
    expect(response.statusCode, response.body).toBe(200);
    return TeamTicketSchema.parse(response.json());
  };

  async function person(who: Who, set: Partial<typeof schema.user.$inferInsert>): Promise<string> {
    const email = `${who}@example.test`;
    const { userId } = await createOwner(app.auth, app.db.db, { email, name: who, password: PASSWORD });
    await test.admin.db.update(schema.user).set(set).where(eq(schema.user.id, userId));
    users.set(who, userId);
    cookies.set(who, await signIn(server, email, PASSWORD));
    return userId;
  }

  async function chatter(who: Who, creatorId: CreatorId, onShift: boolean) {
    const userId = await person(who, { role: 'operator', creatorIds: [creatorId] });
    const memberId = newId(TeamMemberIdSchema);
    await test.admin.db.insert(schema.teamMembers).values({
      id: memberId,
      userId,
      teamRole: 'chatter',
      firstName: 'Prénom',
      lastName: 'Inventé',
      displayName: `Membre ${who}`,
      country: 'BJ',
      timeZone: 'Africa/Porto-Novo',
      joinedOn: '2026-10-01',
    });
    if (!onShift) return;
    const shiftAccount = newId(PlatformAccountIdSchema);
    await test.admin.db
      .insert(schema.platformAccounts)
      .values({ id: shiftAccount, creatorId, platform: 'reveal', handle: `shift-${who}` });
    const start = Math.floor(Date.now() / MINUTE) * MINUTE;
    await test.admin.db.insert(schema.shifts).values({
      id: newId(ShiftIdSchema),
      creatorId,
      platformAccountId: shiftAccount,
      memberId,
      startsAt: new Date(start - 10 * MINUTE),
      endsAt: new Date(start + 90 * MINUTE),
      createdBy: users.get('owner') ?? '',
      updatedBy: users.get('owner') ?? '',
    });
  }

  let fans = 0;
  async function fan(flags: object = {}): Promise<{ fanId: FanId; conversationId: ConversationId }> {
    fans += 1;
    const fanId = newId(FanIdSchema);
    const conversationId = newId(ConversationIdSchema);
    await test.admin.db.insert(schema.fans).values({
      id: fanId,
      creatorId: nora,
      platformAccountId: account,
      platformFanId: `fan_${String(fans)}`,
      displayName: `Fan inventé ${String(fans)}`,
      flags,
    });
    await test.admin.db.insert(schema.conversations).values({
      id: conversationId,
      creatorId: nora,
      platformAccountId: account,
      fanId,
      platformConversationId: `conv_${String(fans)}`,
    });
    return { fanId, conversationId };
  }

  async function message(conversationId: ConversationId, author: 'fan' | 'human', text: string) {
    const id = newId(MessageIdSchema);
    await test.admin.db.insert(schema.messages).values({
      id,
      creatorId: nora,
      platformAccountId: account,
      conversationId,
      platformMessageId: randomUUID(),
      direction: author === 'fan' ? 'inbound' : 'outbound',
      author,
      text,
      platformCreatedAt: new Date(),
    });
    return id;
  }

  /** How many times her phone rang under a key. */
  const rung = async (prefix: string): Promise<number> => {
    const rows = await test.admin.db
      .select({ key: schema.notificationDeliveries.objectKey })
      .from(schema.notificationDeliveries)
      .where(eq(schema.notificationDeliveries.userId, users.get('nora') ?? ''));
    return rows.filter((row) => row.key.includes(prefix)).length;
  };

  /** Lyah's turn reads a whole video order in what he writes. */
  const lyahTurn = (fanId: FanId, whole: boolean) =>
    withTenant(test.app.db, nora, (tx) =>
      createDrizzleCustomOrderStore().record(tx, {
        creatorId: nora,
        fanId,
        inboundMessageId: randomUUID(),
        turn: customOrderTurn({
          asksForService: true,
          reading: {
            format: 'video',
            supplements: [],
            minutes: whole ? 3 : null,
            details: whole ? { what: 'test', when: 'test' } : { what: 'test' },
          },
          order: null,
          stop: 'none',
          chatterOnShift: false,
          grid: null,
        }),
        at: new Date(),
      }),
    );
  const ordersOf = (fanId: FanId) =>
    test.admin.db.select().from(schema.customOrders).where(eq(schema.customOrders.fanId, fanId));

  beforeAll(async () => {
    test = await createTestDb(inject('pgSuperuserUrl'));
    const config = testConfig({
      DATABASE_URL: test.appUrl,
      DATABASE_SERVICE_URL: test.serviceUrl,
      // Push on, without a device: nothing leaves, each delivery is recorded.
      CREDENTIALS_ENCRYPTION_KEYS: `v1:${randomBytes(32).toString('base64')}`,
    });
    const logger = createLogger(config);
    app = await createApp(config, logger, { questionsClock: () => now });
    server = await buildServer({ config, logger, routes: app.routes, readiness: app.readiness });
    for (const [id, label] of [
      [nora, 'Nora'],
      [ines, 'Ines'],
    ] as const)
      await test.admin.db
        .insert(schema.creators)
        .values({ id, nameKey: id, displayName: label, timezone: 'Europe/Paris' });
    await test.admin.db
      .insert(schema.platformAccounts)
      .values({ id: account, creatorId: nora, platform: 'reveal', handle: 'nora_test' });
    const owner = await person('owner', { role: 'owner' });
    await chatter('first', nora, true);
    await chatter('second', nora, true);
    await chatter('off', nora, false);
    await chatter('stranger', ines, true);
    await person('nora', { role: 'creator', creatorIds: [nora] });
    await person('ines', { role: 'creator', creatorIds: [ines] });
    await test.admin.db.insert(schema.creatorAvailabilities).values({
      id: newId(AvailabilityIdSchema),
      creatorId: nora,
      kind: 'once',
      startsAt: new Date(at('19:00')),
      endsAt: new Date(at('23:00')),
      opensTo: 'cam',
      createdBy: owner,
    });
  });

  afterAll(async () => {
    await server.close();
    await app.shutdown();
    await test.close();
  });

  it('offers no hour until the agency typed her cam delays, then her real free hours alone', async () => {
    expect(await slots(60)).toEqual({ set: false, days: [] });
    const empty = emptyCustomPriceGrid();
    const typed = await call('PUT', `creators/${nora}/custom-prices`, 'owner', {
      baseVersion: 0,
      grid: {
        ...empty,
        formats: empty.formats.map((line) =>
          line.format === 'photo'
            ? { ...line, priceMinor: 700 }
            : line.format === 'video_call_sexual'
              ? { ...line, offered: false }
              : line,
        ),
        delays: {
          ...empty.delays,
          answerHours: 160,
          camNoticeMinutes: 11,
          camMarginMinutes: 10,
          camSoonMinutes: 53,
        },
        askHim: { story: 'Tu imagines quoi, au juste ?' },
      },
    });
    expect(typed.statusCode, typed.body).toBe(200);
    expect(await slots(120)).toEqual({
      set: true,
      days: [
        {
          from: at('19:00'),
          to: at('23:00'),
          starts: ['19:00', '19:30', '20:00', '20:30', '21:00'].map(at),
        },
      ],
    });
    // Later in the evening, a cam that long has no hour left, never one that overflows.
    now = new Date(at('20:00'));
    expect((await slots(180)).days).toEqual([]);
    now = new Date(at('17:00'));
  });

  it('gives the price of her grid alone, never the grid, and says when she does not do it', async () => {
    const quote = async (query: string) =>
      TicketQuoteSchema.parse((await call('GET', `${base}/quote?${query}`, 'first')).json());
    expect(await quote('kind=photo&tone=soft&count=3')).toEqual({ declined: false, quoteMinor: 2100 });
    expect(await quote('kind=cam&tone=sexual&minutes=30')).toEqual({ declined: true, quoteMinor: null });
  });

  it('is open to a chatter on shift only, and to nobody of another creator', async () => {
    const { conversationId } = await fan();
    const url = `${base}?conversationId=${conversationId}`;
    expect(codeOf(await call('GET', url, 'off'))).toBe('ticket_shift_forbidden');
    expect(codeOf(await call('GET', url, 'stranger'))).toBe('creator_forbidden');
    expect((await call('GET', url, 'nora')).statusCode).toBe(403);
    expect(codeOf(await call('POST', base, 'off', bodyOf(conversationId, PHOTO)))).toBe(
      'ticket_shift_forbidden',
    );
    // Her own team, another creator's door: the conversation is not found there.
    expect(
      (await call('GET', `creators/${ines}/tickets?conversationId=${conversationId}`, 'stranger')).statusCode,
    ).toBe(404);
  });

  it('sends her a photo ticket with his words, once whatever the taps, and one at a time for a fan', async () => {
    const { conversationId } = await fan();
    const other = await fan();
    const his = await message(conversationId, 'fan', 'Une photo rien que pour moi ?');
    const ours = await message(conversationId, 'human', 'Dis-moi tout');
    const elsewhere = await message(other.conversationId, 'fan', 'Autre conversation');
    const body = bodyOf(conversationId, PHOTO, { messageIds: [his, ours, elsewhere] });
    const first = TeamTicketSchema.parse((await call('POST', base, 'first', body)).json());
    expect(first).toMatchObject({
      id: body.id,
      state: 'awaiting_creator',
      askedBy: 'Membre first',
      mine: true,
      // The fan's own words in this conversation, and no others.
      ticket: { said: ['Une photo rien que pour moi ?'], quoteMinor: 1400, urgent: false, hits: [] },
    });
    expect(TeamTicketSchema.parse((await call('POST', base, 'first', body)).json())).toEqual(first);
    expect(codeOf(await call('POST', base, 'second', bodyOf(conversationId, PHOTO)))).toBe(
      'ticket_waiting_conflict',
    );
    // Whoever has the fan reads it; the agency's phrases come with it.
    expect(await team('second', conversationId)).toMatchObject({
      waiting: true,
      asks: { story: 'Tu imagines quoi, au juste ?' },
      tickets: [{ id: first.id, mine: false, askedBy: 'Membre first' }],
    });
    // Hers says the ticket and the price, never who asked.
    const order = (await hers()).find((one) => one.id === first.id);
    expect(order).toMatchObject({ step: 'decide', suggestedMinor: 1400, ticket: { content: PHOTO } });
    expect(JSON.stringify(order)).not.toContain('Membre');
    // She chose no moment yet: her phone rings as for Lyah's orders, once whatever the taps.
    expect(await rung(first.id)).toBe(1);
    // Taken back by the one who asked, and by nobody else.
    expect(codeOf(await call('POST', `${base}/${first.id}/withdraw`, 'second', {}))).toBe(
      'ticket_moved_conflict',
    );
    for (let i = 0; i < 2; i += 1)
      expect((await call('POST', `${base}/${first.id}/withdraw`, 'first', {})).statusCode).toBe(204);
    expect(await team('first', conversationId)).toMatchObject({ waiting: false, tickets: [] });
  });

  it('lets one ticket through when two chatters send at the same time', async () => {
    const { conversationId, fanId } = await fan();
    const both = await Promise.all(
      (['first', 'second'] as const).map((who) => call('POST', base, who, bodyOf(conversationId, PHOTO))),
    );
    expect(both.map((response) => response.statusCode).sort()).toEqual([200, 409]);
    expect(await ordersOf(fanId)).toHaveLength(1);
  });

  it('reads her limits again when it is sent: every word is answered for, and she sees them', async () => {
    const stop = { id: randomUUID(), what: 'Fumer' };
    expect((await call('POST', 'creator-space/stops', 'nora', stop)).statusCode).toBeLessThan(300);
    const { conversationId } = await fan();
    const content = { ...PHOTO, pose: 'Elle va fumer au balcon', place: 'Là où elle aime fumer' };
    const refused = await call('POST', base, 'first', bodyOf(conversationId, content));
    expect(codeOf(refused)).toBe('ticket_limit_conflict');
    const one = [{ box: 'pose', word: 'fumer' }];
    expect(codeOf(await call('POST', base, 'first', bodyOf(conversationId, content, { cleared: one })))).toBe(
      'ticket_limit_conflict',
    );
    const both = [...one, { box: 'place', word: 'fumer' }];
    const ticket = await sent(conversationId, content, { cleared: both });
    expect((await hers()).find((order) => order.id === ticket.id)?.ticket?.hits).toMatchObject(both);
  });

  it('refuses what she does not do, a fan nobody writes to, and an hour that is not hers', async () => {
    const { conversationId } = await fan();
    const paused = await fan({ doNotContact: true });
    const tried = async (id: string, content: object) =>
      codeOf(await call('POST', base, 'first', bodyOf(id, content)));
    expect(await tried(conversationId, cam(at('20:00'), { tone: 'sexual' }))).toBe(
      'ticket_declined_conflict',
    );
    expect(await tried(paused.conversationId, PHOTO)).toBe('ticket_fan_conflict');
    expect(await tried(conversationId, cam(at('16:00')))).toBe('ticket_slot_conflict');
    expect(await tried(conversationId, cam(at('22:30')))).toBe('ticket_slot_conflict');
    expect(await tried(randomUUID(), PHOTO)).toBe('ticket_not_found');
    const hole = { ...cam(at('20:00')), minutes: undefined };
    expect((await call('POST', base, 'first', bodyOf(conversationId, hole))).statusCode).toBe(400);
  });

  it('takes the place of what Lyah was gathering, and Lyah never touches it', async () => {
    const { conversationId, fanId } = await fan();
    await lyahTurn(fanId, false);
    expect((await ordersOf(fanId)).map((row) => row.state)).toEqual(['gathering']);
    const ticket = await sent(conversationId, PHOTO);
    const before = await ordersOf(fanId);
    expect(before.map((row) => row.state).sort()).toEqual(['awaiting_creator', 'cancelled']);
    await lyahTurn(fanId, true);
    expect(await ordersOf(fanId)).toEqual(before);
    expect((await team('first', conversationId)).tickets.map((one) => one.id)).toEqual([ticket.id]);
  });

  it('she asks for what she misses, and whoever has the fan answers it', async () => {
    const { conversationId } = await fan();
    const { id } = await sent(conversationId, PHOTO);
    const question = { question: 'Plutôt de jour ou de nuit ?' };
    expect((await her(id, 'info', question, 'ines')).statusCode).toBe(404);
    const limit = async () => (await hers()).find((one) => one.id === id)?.answerBy;
    expect(await limit()).not.toBeNull();
    expect((await her(id, 'info', question)).statusCode).toBe(204);
    // Nothing presses her while she waits for what she asked.
    expect(await limit()).toBeNull();
    // The same tap twice, then another before the first is answered.
    expect((await her(id, 'info', question)).statusCode).toBe(204);
    expect(codeOf(await her(id, 'info', { question: 'Et la robe ?' }))).toBe('ticket_moved_conflict');
    const answer = { answer: 'De nuit' };
    for (let i = 0; i < 2; i += 1) {
      const told = await call('POST', `${base}/${id}/info`, 'second', answer);
      expect(TeamTicketSchema.parse(told.json()).ticket.infos).toEqual([{ ...question, ...answer }]);
    }
    expect(codeOf(await call('POST', `${base}/${id}/info`, 'second', { answer: 'Autre' }))).toBe(
      'ticket_moved_conflict',
    );
    expect((await hers()).find((one) => one.id === id)?.ticket?.infos).toEqual([{ ...question, ...answer }]);
  });

  it('rings her at the moments she chose, once for all that waits, and at once only for a cam of tonight', async () => {
    // 17:00 UTC is 18:00 in Paris in winter, 19:00 in summer.
    const local = Number(
      now
        .toLocaleTimeString('fr-FR', { timeZone: 'Europe/Paris', hour: '2-digit', hour12: false })
        .slice(0, 2),
    );
    expect(
      (await call('PUT', 'creator-space/questions/moments', 'nora', { moments: [local * 60] })).statusCode,
    ).toBe(204);
    // What rang at once while she had chosen no moment is not asked again: only what waited for it.
    expect((await app.modules.creatorQuestions.tick(now)).rang).toBe(0);
    const waits = await fan();
    expect(await rung((await sent(waits.conversationId, PHOTO)).id)).toBe(0);
    expect((await app.modules.creatorQuestions.tick(now)).rang).toBe(1);
    await app.modules.creatorQuestions.tick(new Date(now.getTime() + 5 * MINUTE));
    expect(await rung('creator-questions:')).toBe(1);

    // Her next moment is tomorrow: a cam of tonight would be read once over, so it does not leave.
    const calm = await fan();
    expect(codeOf(await call('POST', base, 'first', bodyOf(calm.conversationId, cam(at('19:00')))))).toBe(
      'ticket_late_conflict',
    );
    // With another moment before that hour, it waits for it without ringing.
    expect(
      (
        await call('PUT', 'creator-space/questions/moments', 'nora', {
          moments: [local * 60, (local + 1) * 60],
        })
      ).statusCode,
    ).toBe(204);
    const later = await sent(calm.conversationId, cam(at('19:00')));
    expect(later.ticket.urgent).toBe(false);
    expect(await rung(later.id)).toBe(0);
    expect((await call('POST', `${base}/${later.id}/withdraw`, 'first', {})).statusCode).toBe(204);

    const hurried = await fan();
    const tonight = await sent(hurried.conversationId, cam(at('19:00')), { payNow: true });
    expect(tonight.ticket.urgent).toBe(true);
    expect(await rung(tonight.id)).toBe(1);
    // What she missed of it rings like the cam did, once an answer, whatever the taps.
    for (const [answers, detail] of ['Au piano', 'Sans micro'].entries()) {
      expect((await her(tonight.id, 'info', { question: `Et le détail ${detail} ?` })).statusCode).toBe(204);
      for (let i = 0; i < 2; i += 1)
        expect(
          (await call('POST', `${base}/${tonight.id}/info`, 'first', { answer: detail })).statusCode,
        ).toBe(200);
      expect(await rung(`fan_order_info:${tonight.id}`)).toBe(answers + 1);
    }
    expect((await call('POST', `${base}/${tonight.id}/withdraw`, 'first', {})).statusCode).toBe(204);
  });

  it('books the very hour he asked once it is paid, and gives it to nobody else', async () => {
    const { conversationId, fanId } = await fan();
    const { id } = await sent(conversationId, cam(at('20:00')));
    const yes = await her(id, 'decision', { decision: 'yes', priceMinor: 5000 });
    expect(CreatorCustomOrderSchema.parse(yes.json())).toMatchObject({
      state: 'creator_yes',
      priceMinor: 5000,
    });
    // What Lyah may propose is that hour, not her first free one.
    const proposal = await app.modules.customOrders.camProposal(nora, fanId, now);
    expect(proposal?.slot?.startsAt.toISOString()).toBe(at('20:00'));
    const paid = await call('POST', `creators/${nora}/custom-orders/${id}/advance`, 'owner', {
      to: 'deposit_paid',
    });
    expect(CustomOrderViewSchema.parse(paid.json()).cam).toEqual({
      startsAt: at('20:00'),
      endsAt: at('21:00'),
    });
    // Its hour and her margin around it are out of what a chatter is shown.
    expect((await slots(30)).days.flatMap((day) => day.starts)).toEqual(
      ['19:00', '21:15', '21:45', '22:15'].map(at),
    );
    const next = await fan();
    expect(codeOf(await call('POST', base, 'first', bodyOf(next.conversationId, cam(at('20:00')))))).toBe(
      'ticket_slot_conflict',
    );
  });

  it('says yes to another hour: hers is the one kept and booked', async () => {
    const { conversationId } = await fan();
    const { id, readAt } = await sent(conversationId, cam(at('21:15'), { minutes: 30 }));
    // It reaches her at the next moment she chose, later that evening.
    expect(Date.parse(readAt ?? '')).toBeGreaterThan(now.getTime());
    // Her answer is of no use once his cam has started, whatever the time she has to answer.
    expect((await hers()).find((one) => one.id === id)?.answerBy).toBe(at('21:15'));
    const taken = await her(id, 'decision', { decision: 'yes', priceMinor: 4000, startsAt: at('20:30') });
    expect(taken.statusCode).toBe(409);
    const yes = await her(id, 'decision', { decision: 'yes', priceMinor: 4000, startsAt: at('22:15') });
    expect(yes.statusCode, yes.body).toBe(200);
    const [ticket] = (await team('second', conversationId)).tickets;
    expect(ticket).toMatchObject({
      state: 'creator_yes',
      priceMinor: 4000,
      ticket: { herStartsAt: at('22:15'), content: { startsAt: at('21:15') } },
    });
    // The agency's card, which reads the order in short, says her hour too.
    const [card] = CustomOrderListSchema.parse(
      (await call('GET', `creators/${nora}/custom-orders?scope=active`, 'owner')).json(),
    ).orders.filter((order) => order.id === id);
    expect(card?.details.availability).toContain(hourWords(new Date(at('22:15')), 'Europe/Paris'));
    // Answered: nothing to ask nor to take back any more.
    expect(codeOf(await her(id, 'info', { question: 'Encore ?' }))).toBe('ticket_moved_conflict');
    expect(codeOf(await call('POST', `${base}/${id}/withdraw`, 'first', {}))).toBe('ticket_moved_conflict');
    const paid = await call('POST', `creators/${nora}/custom-orders/${id}/advance`, 'owner', {
      to: 'deposit_paid',
    });
    expect(CustomOrderViewSchema.parse(paid.json()).cam).toEqual({
      startsAt: at('22:15'),
      endsAt: at('22:45'),
    });
    // His « Aujourd'hui » holds it with its fan; a colleague's holds nothing of it.
    const mine = async (who: Who) =>
      MyTicketsSchema.parse((await call('GET', `${base}/mine`, who)).json()).tickets.map((one) => one.id);
    const waits = await sent((await fan()).conversationId, PHOTO);
    expect(await mine('first')).toContain(waits.id);
    expect(await mine('second')).not.toContain(waits.id);
    expect((await call('GET', `${base}/mine`, 'off')).statusCode).toBe(403);
    now = new Date(at('17:10'));
    expect((await team('second', conversationId)).tickets[0]?.cam?.startsAt).toBe(at('22:15'));
  });

  it('never lets two fans pay for the same hour, and tells the agency of one who paid too late', async () => {
    const tip = async (fanId: FanId, grossMinor: number) => {
      const [paying] = await test.admin.db.select().from(schema.fans).where(eq(schema.fans.id, fanId));
      const id = newId(SalesLineIdSchema);
      const paidAt = new Date(Date.now() + 1000);
      const platformFanId = paying?.platformFanId ?? '';
      await test.admin.db.insert(schema.platformSales).values({
        id,
        creatorId: nora,
        platformAccountId: account,
        platform: 'reveal',
        platformSaleId: `sale-${id}`,
        event: 'sale',
        saleType: 'tip',
        status: 'paid',
        occurredAt: paidAt,
        platformModelId: 'model',
        platformFanId,
        currency: 'EUR',
        grossInclVatMinor: grossMinor,
        grossExclVatMinor: grossMinor,
        netMinor: grossMinor,
        agencyMinor: 0,
        creatorMinor: grossMinor,
        position: `position-${id}`,
        inputsHash: `hash-${id}`,
      });
      return app.modules.customOrders.deposit(
        {
          creatorId: nora,
          platformAccountId: account,
          platformFanId,
          saleId: id,
          platformSaleId: `sale-${id}`,
          event: 'sale',
          grossInclVatMinor: grossMinor,
          currency: 'EUR',
          occurredAt: paidAt.toISOString(),
          correlationId: newId(EventIdSchema),
        },
        new Date(),
      );
    };
    const held = async (id: string) =>
      (await test.admin.db.select().from(schema.domainEvents))
        .filter((row) => row.type === 'custom_order_held')
        .map((row) => EVENT_PAYLOADS.custom_order_held.parse(row.payload))
        .filter((payload) => payload.orderId === id)
        .map((payload) => payload.why);
    const yes = (id: string) => her(id, 'decision', { decision: 'yes', priceMinor: 5000 });
    // A dispo cam of its own, the evening after: the other one is full by now.
    now = new Date(at('17:00'));
    const DAY = 24 * 60 * MINUTE;
    await test.admin.db.insert(schema.creatorAvailabilities).values({
      id: newId(AvailabilityIdSchema),
      creatorId: nora,
      kind: 'once',
      startsAt: new Date(Date.parse(at('18:00')) + DAY),
      endsAt: new Date(Date.parse(at('22:00')) + DAY),
      opensTo: 'cam',
      createdBy: users.get('owner') ?? '',
    });
    const free = async () => (await slots(60)).days.flatMap((day) => day.starts);
    const hour = (await free())[0];
    if (hour === undefined) throw new Error('no free hour');
    const [one, two, three] = [await fan(), await fan(), await fan()];
    const [first, second] = [
      await sent(one.conversationId, cam(hour)),
      await sent(two.conversationId, cam(hour)),
    ];

    // Two answers at once: one yes keeps the hour, the other is asked for another hour.
    const answers = await Promise.all([yes(first.id), yes(second.id)]);
    expect(answers.map((answer) => answer.statusCode).sort()).toEqual([200, 409]);
    const refused = answers.find((answer) => answer.statusCode === 409);
    if (refused !== undefined) expect(codeOf(refused)).toBe('custom_order_cam_time_conflict');
    const firstWon = answers[0].statusCode === 200;
    const won = firstWon ? { ...one, id: first.id } : { ...two, id: second.id };
    const other = firstWon ? { ...two, id: second.id } : { ...one, id: first.id };
    expect((await hers()).find((order) => order.id === other.id)?.step).toBe('decide');

    // Promised, not paid yet: offered to nobody, and his own payment still finds it.
    expect(await free()).not.toContain(hour);
    expect(codeOf(await call('POST', base, 'first', bodyOf(three.conversationId, cam(hour))))).toBe(
      'ticket_slot_conflict',
    );
    expect(await tip(won.fanId, 5000)).toBe('recognized');
    expect((await hers()).find((order) => order.id === won.id)?.cam?.startsAt).toBe(hour);
    expect(await held(won.id)).toEqual([]);

    // The other one's hour is past when he pays: his order is paid, without an hour, and the agency is told once.
    const later = (await free())[0];
    if (later === undefined) throw new Error('no second free hour');
    expect(
      (await her(other.id, 'decision', { decision: 'yes', priceMinor: 5000, startsAt: later })).statusCode,
    ).toBe(200);
    const [row] = await ordersOf(other.fanId);
    const ticket = CustomTicketSchema.parse(row?.ticket);
    await test.admin.db
      .update(schema.customOrders)
      .set({ ticket: { ...ticket, herStartsAt: new Date(Date.now() - 60 * MINUTE).toISOString() } })
      .where(eq(schema.customOrders.fanId, other.fanId));
    expect(await tip(other.fanId, 5000)).toBe('recognized');
    expect(await team('first', other.conversationId)).toMatchObject({
      tickets: [{ id: other.id, state: 'deposit_paid', cam: null }],
    });
    expect(await held(other.id)).toEqual(['no_slot']);

    // Whoever has the fan agrees on another hour with him, among her free ones, and only once.
    const rebook = (startsAt: string) => call('POST', `${base}/${other.id}/hour`, 'second', { startsAt });
    expect((await team('second', other.conversationId)).tickets[0]?.needsHour).toBe(true);
    expect(codeOf(await rebook(hour))).toBe('ticket_slot_conflict');
    const rebooked = await rebook(later);
    expect(rebooked.statusCode, rebooked.body).toBe(200);
    expect(TeamTicketSchema.parse(rebooked.json())).toMatchObject({
      needsHour: false,
      cam: { startsAt: later },
    });
    expect((await rebook(later)).statusCode).toBe(200);
    // She did not choose it: her phone says so, once.
    expect(await rung(`cam_hour:${other.id}`)).toBe(1);

    // « J'ai un empêchement »: the hour is freed, the order stays paid, the agency is told; not twice.
    const away = await her(other.id, 'away', {});
    expect(CreatorCustomOrderSchema.parse(away.json())).toMatchObject({ state: 'deposit_paid', cam: null });
    expect((await her(other.id, 'away', {})).statusCode).toBe(409);
    expect(await held(other.id)).toEqual(['no_slot', 'her_away']);
    expect((await her(won.id, 'away', {}, 'ines')).statusCode).toBe(404);

    // A cam he pays once it closed: paid, without its past hour, so nobody is told it went unsaid.
    const closed = await fan();
    const past = await sent(closed.conversationId, cam(later));
    const [pastRow] = await ordersOf(closed.fanId);
    await test.admin.db
      .update(schema.customOrders)
      .set({
        state: 'expired',
        priceMinor: 5000,
        depositMinor: 5000,
        decidedAt: new Date(Date.now() - 90 * MINUTE),
        ticket: {
          ...CustomTicketSchema.parse(pastRow?.ticket),
          herStartsAt: new Date(Date.now() - 60 * MINUTE).toISOString(),
        },
      })
      .where(eq(schema.customOrders.id, past.id));
    // While « Paiement en retard » is empty, his payment opens nothing again.
    expect(await tip(closed.fanId, 5000)).toBe('no_order');
    const { grid: typed, version } = CustomPriceGridViewSchema.parse(
      (await call('GET', `creators/${nora}/custom-prices`, 'owner')).json(),
    );
    const saved = await call('PUT', `creators/${nora}/custom-prices`, 'owner', {
      baseVersion: version,
      grid: { ...typed, delays: { ...typed.delays, latePaymentDays: 13 } },
    });
    expect(saved.statusCode, saved.body).toBe(200);
    expect(await tip(closed.fanId, 5000)).toBe('recognized');
    expect((await ordersOf(closed.fanId))[0]).toMatchObject({
      state: 'deposit_paid',
      camStartsAt: null,
      camEndsAt: null,
    });
    expect(await held(past.id)).toEqual(['no_slot']);

    // A video he pays once it closed by itself is still his: hers to do.
    const late = await fan();
    const video = await sent(late.conversationId, PHOTO);
    await test.admin.db
      .update(schema.customOrders)
      .set({
        state: 'expired',
        format: 'video',
        priceMinor: 4000,
        depositMinor: 2000,
        decidedAt: new Date(Date.now() - 60 * MINUTE),
      })
      .where(eq(schema.customOrders.id, video.id));
    expect(await tip(late.fanId, 2000)).toBe('recognized');
    // Her part is read on her own sales: this register gives her all of it.
    expect((await hers()).find((order) => order.id === video.id)).toMatchObject({
      step: 'todo',
      shareBps: 10_000,
    });
  });
});
