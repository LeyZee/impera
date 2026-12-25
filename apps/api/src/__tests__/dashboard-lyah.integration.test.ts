import {
  ConversationIdSchema,
  CreatorIdSchema,
  EventIdSchema,
  FanIdSchema,
  LlmCallIdSchema,
  LyahOverviewSchema,
  LyahTodaySchema,
  MessageIdSchema,
  newId,
  PlatformAccountIdSchema,
  SalesLineIdSchema,
  TeamMemberIdSchema,
  UserIdSchema,
  type CreatorId,
  type PlatformAccountId,
} from '@impera/contracts';
import { eq, schema } from '@impera/db';
import { createTestDb, type TestDb } from '@impera/db/testing';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';

import { createOwner } from '../auth';
import { createApp, type App } from '../composition-root';
import { createLogger } from '../logger';
import { buildServer, type Server } from '../server';

import { testConfig } from './support/config';
import { insideLyahNight } from './support/lyah-night';
import { entrustEveryone } from './support/persona';
import { DASHBOARD_ORIGIN, signIn } from './support/sign-in';

const PASSWORD = 'correct horse battery';
const DAY = 86_400_000;
const MINUTE = 60_000;

/**
 * « Lyah aujourd'hui » through the real app: the owner reads the night of every creator summed (conversations the AI
 * wrote in, what it sold, what it cost, the fans waiting); an older night never counts; a manager reads nothing.
 * Everything is invented (ADR 0010), the prices too (CLAUDE.md § 8 bis).
 */
describe('GET /v1/dashboard/lyah, « Lyah aujourd’hui »', () => {
  let test: TestDb;
  let app: App;
  let server: Server;
  let creatorId: CreatorId;
  let otherId: CreatorId;
  let accountId: PlatformAccountId;
  const cookies = new Map<'owner' | 'manager', string>();
  const now = insideLyahNight();
  const ago = (ms: number): Date => new Date(now - ms);

  const request = (who: 'owner' | 'manager', url = '/v1/dashboard/lyah') =>
    server.inject({
      method: 'GET',
      url,
      headers: { origin: DASHBOARD_ORIGIN, cookie: cookies.get(who) },
    });

  /** A fan of the demo creator and his conversation; each message `[side, at, price?]`, a price meaning bought. */
  async function fan(
    platformFanId: string,
    messages: readonly (readonly ['fan' | 'ai' | 'human', Date, number?])[],
  ) {
    const fanId = newId(FanIdSchema);
    await test.admin.db.insert(schema.fans).values({
      id: fanId,
      creatorId,
      platformAccountId: accountId,
      platformFanId,
      displayName: 'Fan inventé',
    });
    const inbound = messages.filter(([side]) => side === 'fan').map(([, at]) => at.getTime());
    const outbound = messages.filter(([side]) => side !== 'fan').map(([, at]) => at.getTime());
    const conversationId = newId(ConversationIdSchema);
    await test.admin.db.insert(schema.conversations).values({
      id: conversationId,
      creatorId,
      platformAccountId: accountId,
      fanId,
      platformConversationId: `conv_${platformFanId}`,
      lastInboundAt: inbound.length === 0 ? null : new Date(Math.max(...inbound)),
      lastOutboundAt: outbound.length === 0 ? null : new Date(Math.max(...outbound)),
    });
    let index = 0;
    for (const [side, at, price] of messages) {
      index += 1;
      await test.admin.db.insert(schema.messages).values({
        id: newId(MessageIdSchema),
        creatorId,
        platformAccountId: accountId,
        conversationId,
        platformMessageId: `${platformFanId}_${String(index)}`,
        direction: side === 'fan' ? 'inbound' : 'outbound',
        author: side,
        text: 'coucou',
        platformCreatedAt: at,
        ...(price === undefined ? {} : { isPaid: true, priceMinor: price, currency: 'EUR' as const }),
      });
    }
    return conversationId;
  }

  /** A line of the platform's register, sold by a chatter of the platform; `null`, by nobody. */
  async function sale(
    id: string,
    chatter: string | null,
    at: Date,
    gross: number,
    refund = false,
    saleType: 'ppv' | 'mass_dm' = 'ppv',
  ) {
    await test.admin.db.insert(schema.platformSales).values({
      id: newId(SalesLineIdSchema),
      creatorId,
      platformAccountId: accountId,
      platform: 'reveal',
      platformSaleId: id,
      event: refund ? 'refund' : 'sale',
      saleType,
      status: refund ? 'refunded' : 'paid',
      occurredAt: at,
      platformModelId: 'model_test_01',
      platformChatterId: chatter,
      platformFanId: 'fan_test_buyer',
      currency: 'EUR',
      grossInclVatMinor: gross,
      grossExclVatMinor: gross,
      netMinor: gross,
      agencyMinor: 0,
      creatorMinor: gross,
      position: `${id}_${refund ? 'r' : 's'}`,
      inputsHash: `hash_${id}_${refund ? 'r' : 's'}`,
    });
  }

  async function aiCall(at: Date, costMicroUsd: number) {
    await test.admin.db.insert(schema.llmCalls).values({
      id: newId(LlmCallIdSchema),
      creatorId,
      role: 'brain',
      provider: 'fake',
      model: 'fake-model',
      promptHash: 'hash',
      latencyMs: 10,
      status: 'ok',
      costMicroUsd,
      createdAt: at,
    });
  }

  beforeAll(async () => {
    test = await createTestDb(inject('pgSuperuserUrl'));
    const config = testConfig({ DATABASE_URL: test.appUrl, DATABASE_SERVICE_URL: test.serviceUrl });
    app = await createApp(config, createLogger(config), { supervisionClock: () => new Date(now) });
    server = await buildServer({
      config,
      logger: createLogger(config),
      routes: app.routes,
      readiness: app.readiness,
    });
    creatorId = newId(CreatorIdSchema);
    otherId = newId(CreatorIdSchema);
    accountId = newId(PlatformAccountIdSchema);
    await test.admin.db.insert(schema.creators).values([
      { id: creatorId, nameKey: 'nora', displayName: 'Nora', timezone: 'Europe/Paris' },
      { id: otherId, nameKey: 'lina', displayName: 'Lina', timezone: 'Europe/Paris' },
    ]);
    await test.admin.db
      .insert(schema.platformAccounts)
      .values({ id: accountId, creatorId, platform: 'reveal', handle: 'creatrice_test' });
    await entrustEveryone(app, creatorId);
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
      .set({ role: 'operator', creatorIds: [creatorId, otherId] })
      .where(eq(schema.user.id, userId));
    cookies.set('manager', await signIn(server, 'manager@example.test', PASSWORD));

    // Tonight: Lyah answered and sold; a minute ago, so inside the night whatever the hour.
    await fan('fan_test_buyer', [
      ['fan', ago(3 * MINUTE)],
      // Bought too, but the register below is the one source: this price is in no figure (Charles, 21/12).
      ['ai', ago(2 * MINUTE), 777],
      ['ai', ago(1 * MINUTE)],
    ]);
    // A fan waiting for more than half an hour, nothing under way.
    await fan('fan_test_waiting', [['fan', ago(45 * MINUTE)]]);
    // Three days ago: a sale and AI calls of another night, never counted.
    await fan('fan_test_old', [
      ['fan', ago(3 * DAY)],
      ['ai', ago(3 * DAY - MINUTE)],
    ]);
    // A person answered a fan tonight, and Lyah handed a conversation over for a meeting asked.
    await fan('fan_test_human', [
      ['fan', ago(20 * MINUTE)],
      ['human', ago(19 * MINUTE)],
    ]);
    const [handed] = await test.admin.db
      .select({ id: schema.conversations.id })
      .from(schema.conversations)
      .where(eq(schema.conversations.platformConversationId, 'conv_fan_test_human'));
    if (handed === undefined) throw new Error('no conversation');
    await test.admin.db.insert(schema.conversationEvents).values({
      id: newId(EventIdSchema),
      creatorId,
      conversationId: handed.id,
      seq: 1,
      type: 'handoff_requested',
      payload: { cause: 'meeting', reason: 'rencontre demandée' },
      actor: 'ai',
      correlationId: 'corr_test_handoff',
      createdAt: ago(19 * MINUTE),
    });
    // A person took that conversation over: it is in human hands, held (who answers: a chatter).
    await test.admin.db
      .update(schema.conversations)
      .set({ state: 'human' })
      .where(eq(schema.conversations.id, handed.id));
    await test.admin.db.insert(schema.conversationEvents).values({
      id: newId(EventIdSchema),
      creatorId,
      conversationId: handed.id,
      seq: 2,
      type: 'takeover_started',
      payload: { userId: 'user_test_chatter' },
      actor: 'human',
      correlationId: 'corr_test_takeover',
      createdAt: ago(19 * MINUTE),
    });
    // The register: Lyah's account and a chatter's linked by the owner, one nobody linked, and sales of nobody.
    const chatter = await createOwner(app.auth, app.db.db, {
      email: 'chatter@example.test',
      name: 'chatter',
      password: PASSWORD,
    });
    await test.admin.db
      .update(schema.user)
      .set({ role: 'operator' })
      .where(eq(schema.user.id, chatter.userId));
    const memberId = newId(TeamMemberIdSchema);
    await test.admin.db.insert(schema.teamMembers).values({
      id: memberId,
      userId: chatter.userId,
      teamRole: 'chatter',
      firstName: 'Prénom',
      lastName: 'Inventé',
      displayName: 'Théo',
      country: 'BJ',
      timeZone: 'Africa/Porto-Novo',
      joinedOn: '2026-10-01',
    });
    await test.admin.db.insert(schema.salesFeedChatters).values([
      { platform: 'reveal', platformChatterId: 'chatter_lyah', kind: 'agent' },
      { platform: 'reveal', platformChatterId: 'chatter_theo', kind: 'member', memberId },
    ]);
    await sale('sale_tonight', 'chatter_lyah', ago(2 * MINUTE), 1500);
    await sale('sale_tonight', 'chatter_lyah', ago(MINUTE), 266, true);
    await sale('sale_old', 'chatter_lyah', ago(3 * DAY - MINUTE), 999);
    await sale('sale_theo', 'chatter_theo', ago(2 * MINUTE), 500);
    // A Mass DM counts for nobody, whoever made it (ADR 0101 § 29).
    await sale('sale_mass_dm', 'chatter_theo', ago(2 * MINUTE), 700, false, 'mass_dm');
    await sale('sale_unlinked', 'chatter_unknown', ago(2 * MINUTE), 300);
    await sale('sale_nobody', null, ago(2 * MINUTE), 400);
    await aiCall(ago(2 * MINUTE), 33_000);
    await aiCall(ago(3 * DAY), 500_000);
  });

  afterAll(async () => {
    await server.close();
    await app.shutdown();
    await test.close();
  });

  it('sums the night of every creator for the owner', async () => {
    const response = await request('owner');
    expect(response.statusCode).toBe(200);
    const lyah = LyahTodaySchema.parse(response.json());
    expect(lyah.conversations).toBe(1);
    expect(lyah.salesMinor).toBe(1234);
    expect(lyah.sales).toBe(1);
    // 33 000 µ$ = 3,3 cents of a dollar, at the budget's rate.
    expect(lyah.aiCostMinor).toBeGreaterThan(0);
    expect(lyah.aiCostMinor).toBeLessThan(4);
    expect(Date.parse(lyah.window.from)).toBeLessThanOrEqual(now - 2 * MINUTE);
    const responds = lyah.pillars.find((pillar) => pillar.key === 'responds');
    expect(responds).toMatchObject({ available: true, state: 'warn', value: 1 });
    expect(lyah.state).toBe('warn');
  });

  it('is the owner’s alone', async () => {
    expect((await request('manager')).statusCode).toBe(403);
    expect((await request('manager', '/v1/lyah/overview')).statusCode).toBe(403);
  });

  it('draws Lyah › Aperçu: the nights, the causes, the AI against the people, the hours', async () => {
    const response = await request('owner', '/v1/lyah/overview?period=week');
    expect(response.statusCode).toBe(200);
    const overview = LyahOverviewSchema.parse(response.json());
    expect(overview.period).toBe('week');
    expect(overview.nights).toHaveLength(14);
    // The SQL cuts the nights as the domain does: tonight's sale lands on the last night, the older one 3 nights back.
    expect(overview.nights.at(-1)?.salesMinor).toBe(1234);
    // Hour by hour, tonight adds up to the same: the sale is in the hour it was made.
    expect(overview.tonight.reduce((total, hour) => total + hour.salesMinor, 0)).toBe(1234);
    expect(overview.summary.sales).toBe(2);
    expect(overview.nights.reduce((total, night) => total + night.salesMinor, 0)).toBe(1234 + 999);
    expect(overview.handoffs).toEqual([{ cause: 'meeting', count: 1 }]);
    expect(overview.team.ai).toEqual({ conversations: 2, salesMinor: 1234 + 999 });
    expect(overview.team.human).toEqual({ conversations: 1, salesMinor: 500 });
    expect(overview.creators.map((line) => line.name)).toEqual(['Nora', 'Lina']);
    expect(overview.health.reduce((total, hour) => total + hour.calls, 0)).toBe(1);
    // Four fans wrote this week; the one taken over is a chatter's; Nora has no active persona, so Lyah writes to
    // nobody and the three others are nobody's.
    expect(overview.responders).toEqual({ lyah: 0, lyah_proposes: 0, chatter: 1, nobody: 3 });
    expect((await request('owner', '/v1/lyah/overview?period=year')).statusCode).toBe(400);
  });
  it('reads Lyah against the team over a range the weekly review names (ADR 0194 § 2, item 6)', async () => {
    const [owner] = await test.admin.db
      .select({ id: schema.user.id })
      .from(schema.user)
      .where(eq(schema.user.email, 'owner@example.test'));
    if (owner === undefined) throw new Error('no owner');
    const range = await app.modules.supervision.reads.lyahRange(UserIdSchema.parse(owner.id), {
      from: ago(DAY),
      to: new Date(now),
    });
    const nora = range?.creators.find((line) => line.creatorId === creatorId);
    // The sale of three days ago and its AI call are out of the range.
    expect(nora?.ai).toEqual({ conversations: 1, sales: 1, salesEurMinor: 1234 });
    expect(nora?.human).toEqual({ conversations: 1, sales: 1, salesEurMinor: 500 });
    expect(nora?.aiCostEurMinor).toBeLessThan(4);
    expect(range?.creators.find((line) => line.creatorId === otherId)?.ai.sales).toBe(0);
    expect(range?.dollarsUnconverted).toBe(false);
    // The owner's weekly review alone: a manager reads Lyah on the screens that exist, never this range (Sécurité).
    const [manager] = await test.admin.db
      .select({ id: schema.user.id })
      .from(schema.user)
      .where(eq(schema.user.email, 'manager@example.test'));
    expect(
      await app.modules.supervision.reads.lyahRange(UserIdSchema.parse(manager?.id), {
        from: ago(DAY),
        to: new Date(now),
      }),
    ).toBeNull();
  });
  it('leaves out a fan while her short silence holds after his message (Charles 23/12/2026)', async () => {
    const waiting = async () => {
      const pillar = LyahTodaySchema.parse((await request('owner')).json()).pillars.find(
        (one) => one.key === 'responds',
      );
      return pillar?.available === true ? (pillar.value ?? 0) : 0;
    };
    const before = await waiting();
    // Her silence put his message off (an invented length): while it holds he waits for nobody.
    const silenced = async (platformFanId: string, untilMs: number) => {
      const conversationId = await fan(platformFanId, [['fan', ago(50 * MINUTE)]]);
      await test.admin.db.insert(schema.conversationEvents).values({
        id: newId(EventIdSchema),
        creatorId,
        conversationId,
        seq: 1,
        type: 'reply_deferred',
        payload: {
          reason: 'short_silence',
          until: new Date(untilMs).toISOString(),
          since: ago(DAY).toISOString(),
        },
        actor: 'system',
        correlationId: 'corr_test_silence',
        createdAt: ago(49 * MINUTE),
      });
    };
    await silenced('fan_test_silenced', now + 3 * 60 * MINUTE);
    expect(await waiting()).toBe(before);
    await silenced('fan_test_silence_over', now - MINUTE);
    expect(await waiting()).toBe(before + 1);
  });
});
