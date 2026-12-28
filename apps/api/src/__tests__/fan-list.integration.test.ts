import {
  ConversationIdSchema,
  ConversationSummarySchema,
  CreatorIdSchema,
  EventIdSchema,
  FanIdSchema,
  FAN_SEARCH_MAX,
  FAN_WAITING_PER_CREATOR_MAX,
  FanGotoPageSchema,
  FanListPageSchema,
  FanWaitingPageSchema,
  MessageIdSchema,
  newId,
  PlatformAccountIdSchema,
  SalesLineIdSchema,
  ScriptRunIdSchema,
  TeamMemberIdSchema,
  type ConversationId,
  type CreatorId,
  type FanId,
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
import { entrustEveryone } from './support/persona';
import { DASHBOARD_ORIGIN, signIn } from './support/sign-in';

const PASSWORD = 'correct horse battery';
const DAY = 86_400_000;

/**
 * ADR 0124 through the real app: every fan of a creator, for the owner and an active manager of her list only, with
 * what each paid in the register (sales less refunds), his latest conversation, his states, the filters, the search
 * without accents, the orders and the pages. Read only. Everything is invented (ADR 0010).
 */
describe('GET /v1/fans, every fan of a creator for the agency (ADR 0124)', () => {
  let test: TestDb;
  let app: App;
  let server: Server;
  let creatorId: CreatorId;
  let otherCreatorId: CreatorId;
  let accountId: PlatformAccountId;
  let otherAccountId: PlatformAccountId;
  type Who = 'owner' | 'manager' | 'otherManager' | 'chatter' | 'creator';
  const cookies = new Map<Who, string>();
  const fanIds = new Map<string, FanId>();
  const now = Date.now();

  const get = (who: Who, query: string) =>
    server.inject({
      method: 'GET',
      url: `/v1/fans?${query}`,
      headers: { origin: DASHBOARD_ORIGIN, cookie: cookies.get(who) },
    });
  const list = async (query: string, who: Who = 'owner') => {
    const answer = await get(who, `creatorId=${creatorId}&${query}`);
    expect(answer.statusCode, answer.body).toBe(200);
    return FanListPageSchema.parse(answer.json());
  };
  const names = async (query: string) => (await list(query)).items.map((item) => item.displayName);

  async function person(key: Exclude<Who, 'owner'>, role: 'operator' | 'creator', creators: CreatorId[]) {
    const email = `${key}@example.test`;
    const { userId } = await createOwner(app.auth, app.db.db, { email, name: key, password: PASSWORD });
    await test.admin.db
      .update(schema.user)
      .set({ role, creatorIds: creators })
      .where(eq(schema.user.id, userId));
    cookies.set(key, await signIn(server, email, PASSWORD));
    return userId;
  }

  async function member(userId: string, teamRole: 'manager' | 'chatter') {
    await test.admin.db.insert(schema.teamMembers).values({
      id: newId(TeamMemberIdSchema),
      userId,
      teamRole,
      firstName: 'Prénom',
      lastName: 'Inventé',
      displayName: `Membre ${teamRole}`,
      country: 'BJ',
      timeZone: 'Africa/Porto-Novo',
      joinedOn: '2026-10-01',
    });
  }

  async function fan(
    platformFanId: string,
    displayName: string,
    patch: { flags?: object; account?: PlatformAccountId; creator?: CreatorId } = {},
  ) {
    const id = newId(FanIdSchema);
    await test.admin.db.insert(schema.fans).values({
      id,
      creatorId: patch.creator ?? creatorId,
      platformAccountId: patch.account ?? accountId,
      platformFanId,
      displayName,
      flags: patch.flags ?? {},
      firstSeenAt: new Date(now - 60 * DAY),
    });
    fanIds.set(displayName, id);
    return id;
  }

  async function conversation(
    fanId: FanId,
    patch: {
      inbound?: number;
      outbound?: number;
      mode?: string;
      state?: string;
      care?: boolean;
      routedTo?: string;
    },
  ) {
    const id = newId(ConversationIdSchema);
    await test.admin.db.insert(schema.conversations).values({
      id,
      creatorId,
      platformAccountId: accountId,
      fanId,
      platformConversationId: `conv_${fanId}`,
      mode: patch.mode ?? 'copilot',
      state: patch.state ?? 'idle',
      lastInboundAt: patch.inbound === undefined ? null : new Date(now - patch.inbound * DAY),
      lastOutboundAt: patch.outbound === undefined ? null : new Date(now - patch.outbound * DAY),
      careSince: patch.care === true ? new Date(now - DAY) : null,
      routedToUserId: patch.routedTo ?? null,
    });
    return id;
  }

  let position = 0;
  async function sale(
    platformFanId: string,
    saleId: string,
    daysAgo: number,
    gross: number,
    patch: { event?: 'sale' | 'refund'; currency?: 'EUR' | 'USD' } = {},
  ) {
    position += 1;
    await test.admin.db.insert(schema.platformSales).values({
      id: newId(SalesLineIdSchema),
      creatorId,
      platformAccountId: accountId,
      platform: 'reveal',
      platformSaleId: saleId,
      event: patch.event ?? 'sale',
      saleType: 'ppv',
      status: patch.event === 'refund' ? 'refunded' : 'paid',
      occurredAt: new Date(now - daysAgo * DAY),
      platformModelId: 'model_test_01',
      platformChatterId: null,
      platformFanId,
      currency: patch.currency ?? 'EUR',
      grossInclVatMinor: gross,
      grossExclVatMinor: Math.round((gross * 5) / 6),
      netMinor: Math.round((gross * 2) / 3),
      agencyMinor: Math.round(gross / 4),
      creatorMinor: Math.round((gross * 2) / 3) - Math.round(gross / 4),
      position: String(position).padStart(6, '0'),
      inputsHash: `hash-${saleId}-${patch.event ?? 'sale'}`,
    });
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
    otherCreatorId = newId(CreatorIdSchema);
    accountId = newId(PlatformAccountIdSchema);
    otherAccountId = newId(PlatformAccountIdSchema);
    await test.admin.db.insert(schema.creators).values([
      { id: creatorId, nameKey: 'nora', displayName: 'Nora', timezone: 'Europe/Paris' },
      { id: otherCreatorId, nameKey: 'lea', displayName: 'Léa', timezone: 'Europe/Paris' },
    ]);
    await entrustEveryone(app, creatorId);
    await entrustEveryone(app, otherCreatorId);
    await test.admin.db.insert(schema.platformAccounts).values([
      { id: accountId, creatorId, platform: 'reveal', handle: 'creatrice_test' },
      { id: otherAccountId, creatorId: otherCreatorId, platform: 'reveal', handle: 'creatrice_autre' },
    ]);

    await createOwner(app.auth, app.db.db, {
      email: 'owner@example.test',
      name: 'Owner',
      password: PASSWORD,
    });
    cookies.set('owner', await signIn(server, 'owner@example.test', PASSWORD));
    await member(await person('manager', 'operator', [creatorId]), 'manager');
    await member(await person('otherManager', 'operator', [otherCreatorId]), 'manager');
    const chatter = await person('chatter', 'operator', [creatorId]);
    await member(chatter, 'chatter');
    await person('creator', 'creator', [creatorId]);

    // Élodie: a big payer this month, the agent holds her conversation, waiting for our answer; two scripts played
    // with her, a step of one bought.
    const elodieConversation = await conversation(await fan('fan_elodie', 'Élodie'), {
      inbound: 1,
      outbound: 2,
      mode: 'auto',
    });
    const step = (outcome: string) => ({
      stepIndex: 0,
      kind: 'paid',
      outcome,
      priceMinor: 1000,
      sentAt: new Date(now - 5 * DAY).toISOString(),
      at: new Date(now - 5 * DAY).toISOString(),
    });
    await test.admin.db.insert(schema.scriptRuns).values([
      {
        id: newId(ScriptRunIdSchema),
        creatorId,
        conversationId: elodieConversation,
        scriptRef: 'script_test_1',
        status: 'bought_out',
        steps: [step('bought')],
        startedAt: new Date(now - 6 * DAY),
        endedAt: new Date(now - 5 * DAY),
      },
      {
        id: newId(ScriptRunIdSchema),
        creatorId,
        conversationId: elodieConversation,
        scriptRef: 'script_test_2',
        status: 'refused',
        steps: [step('refused')],
        startedAt: new Date(now - 4 * DAY),
        endedAt: new Date(now - 4 * DAY),
      },
    ]);
    await sale('fan_elodie', 'sale_e1', 3, 5000);
    await sale('fan_elodie', 'sale_e2', 40, 2000);
    // Bruno: paid long ago, then nothing (lapsed); a refund taken off; age disputed and nothing to write to him.
    const brunoConversation = await conversation(
      await fan('fan_bruno', 'Bruno', {
        flags: {
          ageDisputed: { since: new Date(now - DAY).toISOString(), by: 'policy' },
          doNotContact: true,
        },
      }),
      { inbound: 30, outbound: 31, state: 'human', routedTo: chatter },
    );
    // The chatter took him by hand, and has no shift under way on her: nobody answers him.
    await test.admin.db.insert(schema.conversationEvents).values({
      id: newId(EventIdSchema),
      creatorId,
      conversationId: brunoConversation,
      seq: 1,
      type: 'takeover_started',
      payload: { conversationId: brunoConversation, userId: chatter },
      actor: `human:${chatter}`,
      correlationId: 'test-takeover',
      createdAt: new Date(now - 2 * DAY),
    });
    await sale('fan_bruno', 'sale_b1', 50, 3000);
    await sale('fan_bruno', 'sale_b2', 45, 1000);
    await sale('fan_bruno', 'sale_b2', 44, 1000, { event: 'refund' });
    // Chloé: paid in dollars this week, in care.
    await conversation(await fan('fan_chloe', 'Chloé'), { inbound: 3, outbound: 3, care: true });
    await sale('fan_chloe', 'sale_c1', 2, 1500, { currency: 'USD' });
    // Dan: never paid, never answered by us. His message was written 5 days ago, read in just now by a catch-up of the
    // connector: his last message is the platform's time, never the time it was read in (PRO1-05).
    const danConversation = await conversation(await fan('fan_dan', 'Dan'), { inbound: 0.01 });
    await test.admin.db.insert(schema.messages).values({
      id: newId(MessageIdSchema),
      creatorId,
      platformAccountId: accountId,
      conversationId: danConversation,
      platformMessageId: 'msg_dan_1',
      direction: 'inbound',
      author: 'fan',
      text: 'Un message inventé',
      platformCreatedAt: new Date(now - 5 * DAY),
    });
    // Ève: known, never wrote, no conversation.
    await fan('fan_eve', 'Ève');
    // A fan of another creator: never in her list.
    await fan('fan_autre', 'Autre', { account: otherAccountId, creator: otherCreatorId });
  });

  afterAll(async () => {
    await server.close();
    await app.shutdown();
    await test.close();
  });

  it('lists every fan she has, last message first, with what each paid, who holds him and his states', async () => {
    const page = await list('');
    expect(page.items.map((item) => item.displayName)).toEqual(['Élodie', 'Chloé', 'Dan', 'Bruno', 'Ève']);
    expect(page.total).toBe(5);
    expect(page.nextCursor).toBeNull();
    expect(page.sharedFansKnown).toBe(false);
    const [elodie, chloe, dan, bruno, eve] = page.items;
    expect(elodie).toMatchObject({
      paidPeriod: { eurMinor: 5000, usdMinor: 0 },
      paidEver: { eurMinor: 7000, usdMinor: 0 },
      holder: 'agent',
      unanswered: true,
      states: [],
    });
    expect(chloe).toMatchObject({
      paidEver: { eurMinor: 0, usdMinor: 1500 },
      holder: 'copilot',
      states: ['care'],
    });
    expect(dan).toMatchObject({ paidEver: { eurMinor: 0, usdMinor: 0 }, lastPaidAt: null, unanswered: true });
    expect(dan?.lastMessageAt).toBe(new Date(now - 5 * DAY).toISOString());
    // His refund taken off; a human holds him, named.
    expect(bruno).toMatchObject({
      paidEver: { eurMinor: 3000, usdMinor: 0 },
      holder: 'human',
      holderName: 'chatter',
      states: ['age_doubt', 'do_not_contact'],
      // His age stops everyone: he never counts among those who wait for an answer (Charles, 24/12).
      unanswered: false,
      waitingSince: null,
    });
    expect(eve).toMatchObject({ holder: 'none', conversationId: null, lastMessageAt: null });
    // Never a message, never his card: his pseudonym and figures only.
    expect(JSON.stringify(page)).not.toMatch(/fan_elodie|platformFanId|text/u);
  });

  it('keeps each list of ADR 0092 § 3 and 0124 § 2 as a filter', async () => {
    expect(await names('filter=big_payers&period=week')).toEqual(['Élodie', 'Chloé']);
    expect(await names('filter=payers&sort=paid')).toEqual(['Élodie', 'Bruno', 'Chloé']);
    expect(await names('filter=lapsed')).toEqual(['Bruno']);
    expect(await names('filter=lapsed&lapsedDays=60')).toEqual([]);
    expect(await names('filter=never_paid')).toEqual(['Dan', 'Ève']);
    expect(await names('filter=unanswered')).toEqual(['Élodie', 'Dan']);
    expect(await names('filter=age_check')).toEqual(['Bruno']);
    expect((await list('filter=lapsed')).total).toBe(1);
  });

  it('says since when he waits, his last purchase, who cut the agent off and the scripts played (écran des fans)', async () => {
    const page = await list('');
    const by = new Map(page.items.map((item) => [item.displayName, item]));
    expect(by.get('Élodie')).toMatchObject({
      waitingSince: new Date(now - DAY).toISOString(),
      lastPurchase: { amountMinor: 5000, currency: 'EUR', at: new Date(now - 3 * DAY).toISOString() },
      hold: null,
      scripts: { played: 2, bought: 1 },
    });
    expect(by.get('Dan')?.waitingSince).toBe(new Date(now - 5 * DAY).toISOString());
    // His refunded purchase is no purchase: the one before it is his last.
    expect(by.get('Bruno')).toMatchObject({
      waitingSince: null,
      lastPurchase: { amountMinor: 3000, currency: 'EUR' },
      hold: { by: 'member', since: new Date(now - 2 * DAY).toISOString(), away: true },
      scripts: { played: 0, bought: 0 },
    });
    expect(by.get('Ève')).toMatchObject({ lastPurchase: null, hold: null, waitingSince: null });
    expect(page.counts).toEqual({ unanswered: 2, noAi: 1, ageCheck: 1, touched: 0 });
    // The counts are hers, whatever the filter or the search.
    expect((await list('filter=payers&q=zzz')).counts).toEqual({
      unanswered: 2,
      noAi: 1,
      ageCheck: 1,
      touched: 0,
    });
  });

  it('filters those the agent does not answer, and puts the longest wait first', async () => {
    expect(await names('filter=no_ai')).toEqual(['Bruno']);
    expect(await names('sort=waiting')).toEqual(['Dan', 'Élodie', 'Chloé', 'Bruno', 'Ève']);
    const first = await list('sort=waiting&limit=3');
    const rest = await list(`sort=waiting&limit=3&cursor=${first.nextCursor ?? ''}`);
    expect([...first.items, ...rest.items].map((item) => item.displayName)).toEqual([
      'Dan',
      'Élodie',
      'Chloé',
      'Bruno',
      'Ève',
    ]);
  });

  it('searches his pseudonym without minding accents or case', async () => {
    expect(await names('q=elo')).toEqual(['Élodie']);
    expect(await names('q=ÉVE')).toEqual(['Ève']);
    expect(await names('q=chlo')).toEqual(['Chloé']);
    expect(await names('q=zzz')).toEqual([]);
  });

  it('says who is blocked on the platform, and lets him wait for nobody', async () => {
    const id = await fan('fan_blocked', 'Bloqué inventé');
    await conversation(id, { inbound: 1 });
    const before = await list('q=bloque');
    expect(before.items[0]).toMatchObject({ states: [], unanswered: true });
    await test.admin.db
      .insert(schema.fanPlatformPresence)
      .values({ fanId: id, creatorId, blocked: true, readAt: new Date(now) });
    const after = await list('q=bloque');
    expect(after.items[0]).toMatchObject({ states: ['blocked'], unanswered: false, waitingSince: null });
    expect(after.counts.unanswered).toBe(before.counts.unanswered - 1);
    await test.admin.db.delete(schema.fanPlatformPresence);
    await test.admin.db.delete(schema.conversations).where(eq(schema.conversations.fanId, id));
    await test.admin.db.delete(schema.fans).where(eq(schema.fans.id, id));
  });

  it('pages by key, without losing or repeating a fan', async () => {
    const seen: string[] = [];
    let cursor: string | null = null;
    do {
      const page: Awaited<ReturnType<typeof list>> = await list(
        `sort=last_payment&limit=2${cursor === null ? '' : `&cursor=${cursor}`}`,
      );
      expect(page.total).toBe(5);
      seen.push(...page.items.map((item) => item.displayName));
      cursor = page.nextCursor;
    } while (cursor !== null);
    // The latest purchase first; his refunded purchase is no purchase; who never paid last, in a fixed order.
    expect(seen.slice(0, 3)).toEqual(['Chloé', 'Élodie', 'Bruno']);
    expect(seen.slice(3).sort()).toEqual(['Dan', 'Ève']);
    expect((await get('owner', `creatorId=${creatorId}&cursor=nope`)).statusCode).toBe(400);
  });

  it('opens to an active manager of her list, never to a manager of others, a chatter or the creator', async () => {
    expect((await list('', 'manager')).total).toBe(5);
    expect((await get('otherManager', `creatorId=${creatorId}`)).statusCode).toBe(403);
    expect((await get('chatter', `creatorId=${creatorId}`)).statusCode).toBe(403);
    expect((await get('creator', `creatorId=${creatorId}`)).statusCode).toBe(403);
    // Her own list for the other manager: one fan, never hers.
    const other = await get('otherManager', `creatorId=${otherCreatorId}`);
    expect(FanListPageSchema.parse(other.json()).items.map((item) => item.displayName)).toEqual(['Autre']);
  });

  it('gathers « À répondre » across her creators: who waits first, then who has no agent, never another manager’s', async () => {
    const waiting = (who: Who) =>
      server.inject({
        method: 'GET',
        url: '/v1/fans/waiting',
        headers: { origin: DASHBOARD_ORIGIN, cookie: cookies.get(who) },
      });
    const owner = await waiting('owner');
    expect(owner.statusCode, owner.body).toBe(200);
    const page = FanWaitingPageSchema.parse(owner.json());
    expect(page.items.map((item) => [item.displayName, item.creatorId])).toEqual([
      ['Dan', creatorId],
      ['Élodie', creatorId],
      ['Bruno', creatorId],
    ]);
    expect(page.counts).toEqual({ unanswered: 2, noAi: 1, touched: 0 });
    expect(page.perCreator).toContainEqual({ creatorId, unanswered: 2, noAi: 1, touched: 0 });
    expect(page.perCreator).toContainEqual({ creatorId: otherCreatorId, unanswered: 0, noAi: 0, touched: 0 });
    // A manager reads his list only; the other manager none of hers.
    const mine = FanWaitingPageSchema.parse((await waiting('manager')).json());
    expect(mine.perCreator.map((one) => one.creatorId)).toEqual([creatorId]);
    const others = FanWaitingPageSchema.parse((await waiting('otherManager')).json());
    expect(others.items).toEqual([]);
    expect(others.perCreator.map((one) => one.creatorId)).toEqual([otherCreatorId]);
    expect((await waiting('chatter')).statusCode).toBe(403);
    expect((await waiting('creator')).statusCode).toBe(403);
  });

  it('finds a fan for « Aller à… » across the creators of the reader only, within the bounds of the search', async () => {
    const goto = (who: Who | null, q: string) =>
      server.inject({
        method: 'GET',
        url: `/v1/fans/goto?${new URLSearchParams({ q }).toString()}`,
        headers: { origin: DASHBOARD_ORIGIN, ...(who === null ? {} : { cookie: cookies.get(who) ?? '' }) },
      });
    const found = async (who: Who, q: string) => {
      const answer = await goto(who, q);
      expect(answer.statusCode, answer.body).toBe(200);
      return FanGotoPageSchema.parse(answer.json()).items.map((item) => [item.displayName, item.creatorId]);
    };
    // The owner across every creator, without minding accents; each fan with his creator.
    expect(await found('owner', 'elo')).toEqual([['Élodie', creatorId]]);
    expect(await found('owner', 'aut')).toEqual([['Autre', otherCreatorId]]);
    // A manager within his list only: never the other manager's fan, nor the other his.
    expect(await found('manager', 'aut')).toEqual([]);
    expect(await found('otherManager', 'elo')).toEqual([]);
    expect(await found('otherManager', 'aut')).toEqual([['Autre', otherCreatorId]]);
    // Neither a chatter nor the creator searches every fan of a creator.
    expect((await goto('chatter', 'elo')).statusCode).toBe(403);
    expect((await goto('creator', 'elo')).statusCode).toBe(403);
    // Below two letters, or past the search's length, nothing is asked of the base.
    expect((await goto('owner', 'e')).statusCode).toBe(400);
    expect((await goto('owner', 'e'.repeat(FAN_SEARCH_MAX + 1))).statusCode).toBe(400);
    expect((await goto(null, 'elo')).statusCode).toBe(401);
  });

  it('finds who touched a ready-made phrase and whom nobody answers, an automatic message being no answer', async () => {
    type Origin = 'hook' | 'welcome' | null;
    let written = 0;
    const said = async (conversationId: ConversationId, days: number, inbound: boolean, origin: Origin) => {
      written += 1;
      await test.admin.db.insert(schema.messages).values({
        id: newId(MessageIdSchema),
        creatorId,
        platformAccountId: accountId,
        conversationId,
        platformMessageId: `msg_touched_${String(written)}`,
        direction: inbound ? 'inbound' : 'outbound',
        author: inbound ? 'fan' : 'human',
        text: 'Un message inventé',
        origin,
        platformCreatedAt: new Date(now - days * DAY),
      });
    };
    /** He touched a phrase two days ago; `after` is what came next, by days ago. */
    const touching = async (
      name: string,
      after: readonly { days: number; inbound?: true; origin?: Origin }[] = [],
      patch: { state?: string; flags?: object } = {},
    ) => {
      const ours = after.filter((one) => one.inbound !== true).map((one) => one.days);
      const his = [2, ...after.filter((one) => one.inbound === true).map((one) => one.days)];
      const id = await conversation(await fan(`fan_${name}`, name, { flags: patch.flags ?? {} }), {
        inbound: Math.min(...his),
        ...(ours.length === 0 ? {} : { outbound: Math.min(...ours) }),
        state: patch.state ?? 'idle',
      });
      await said(id, 2, true, 'hook');
      for (const one of after) await said(id, one.days, one.inbound === true, one.origin ?? null);
      return id;
    };
    await touching('T_seul');
    await touching('T_automatique', [{ days: 1.9, origin: 'welcome' }]);
    // A handoff nobody took: still nobody.
    await touching('T_passé', [], { state: 'human' });
    await touching('T_répondu', [{ days: 1.9 }]);
    await touching('T_écrit', [{ days: 1, inbound: true }]);
    await touching('T_Lyah', [], { state: 'drafting' });
    await touching('T_interdit', [], { flags: { doNotContact: true } });
    const held = await touching('T_tenu', [], { state: 'human' });
    const [owner] = await test.admin.db
      .select({ id: schema.user.id })
      .from(schema.user)
      .where(eq(schema.user.email, 'owner@example.test'));
    await test.admin.db.insert(schema.conversationEvents).values({
      id: newId(EventIdSchema),
      creatorId,
      conversationId: held,
      seq: 1,
      type: 'takeover_started',
      payload: { conversationId: held, userId: owner?.id },
      actor: `human:${owner?.id ?? ''}`,
      correlationId: 'test-touched',
      createdAt: new Date(now - DAY),
    });

    const nobody = ['T_automatique', 'T_passé', 'T_seul'];
    const read = async () => {
      const answer = await server.inject({
        method: 'GET',
        url: '/v1/fans/waiting',
        headers: { origin: DASHBOARD_ORIGIN, cookie: cookies.get('owner') },
      });
      expect(answer.statusCode, answer.body).toBe(200);
      return FanWaitingPageSchema.parse(answer.json());
    };
    const touchedOf = (page: Awaited<ReturnType<typeof read>>) =>
      page.items
        .filter((item) => item.touched)
        .map((item) => item.displayName)
        .toSorted((a, b) => a.localeCompare(b, 'fr'));
    const page = await read();
    expect(touchedOf(page)).toEqual(nobody);
    expect(page.counts.touched).toBe(3);
    // An automatic message after the phrase leaves him waiting; a person's answer does not.
    const waits = new Map(page.items.map((item) => [item.displayName, item.waitingSince]));
    expect(waits.get('T_automatique')).toBe(new Date(now - 2 * DAY).toISOString());
    expect(waits.get('T_répondu') ?? null).toBeNull();
    // Counted with all those who wait: Élodie, Dan, the three, and those who wait without being of them.
    expect(page.counts.unanswered).toBe(9);

    // The conversations of a chatter say it too, and his message is said touched.
    const listed = await server.inject({
      method: 'GET',
      url: `/v1/conversations?creatorId=${creatorId}&limit=100`,
      headers: { origin: DASHBOARD_ORIGIN, cookie: cookies.get('owner') },
    });
    expect(listed.statusCode, listed.body).toBe(200);
    const summaries = ConversationSummarySchema.array().parse(listed.json<{ items: unknown }>().items);
    expect(
      summaries
        .filter((one) => one.touched)
        .map((one) => one.fanDisplayName)
        .toSorted((a, b) => a.localeCompare(b, 'fr')),
    ).toEqual(['T_automatique', 'T_passé', 'T_seul', 'T_tenu']);

    // Behind more old waits than a list holds, they are still there.
    for (let n = 0; n <= FAN_WAITING_PER_CREATOR_MAX; n += 1)
      await conversation(await fan(`fan_old_${String(n)}`, `Ancien ${String(n)}`), { inbound: 20 });
    expect(touchedOf(await read())).toEqual(nobody);
  });
});
