import {
  ConversationIdSchema,
  CreatorIdSchema,
  DraftIdSchema,
  FanIdSchema,
  MessageIdSchema,
  newId,
  PlatformAccountIdSchema,
  ScriptRunIdSchema,
  type EventBody,
} from '@impera/contracts';
import { and, eq, schema, sql } from '@impera/db';
import { createTestDb, type TestDb } from '@impera/db/testing';
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { z } from 'zod';

import { createOwner } from '../auth';
import { createApp, type App } from '../composition-root';
import { createLogger } from '../logger';
import { revealSalesFeed } from '../modules/connectors';
import { buildServer, type Server } from '../server';

import {
  createFakeCrm,
  FAKE_CRM_BASE_URL,
  FAKE_CRM_KEY,
  FAKE_SENDING_KEY,
  READING_SCOPES,
  SENDING_SCOPES,
  type FakeCrm,
} from './fake-reveal/crm';
import { testConfig } from './support/config';
import { LogSink } from './support/log-sink';
import { DASHBOARD_ORIGIN, signIn } from './support/sign-in';

const OWNER = { email: 'owner@example.test', name: 'Owner', password: 'correct horse battery' };
const MODEL = 'model_test_01';
const NOW = new Date('2026-12-01T19:00:00.000Z');
const minutesAgo = (minutes: number): Date => new Date(NOW.getTime() - minutes * 60_000);

/**
 * « Retirer » on a message of hers (ADR 0213 § 25) and « Il est parti » on one nobody could tell about, through the real
 * routes, tables and adapter, on FakeReveal. Everything is invented (ADR 0010).
 */
describe('a message taken back, or nobody knows whether it left', () => {
  let test: TestDb;
  let app: App;
  let server: Server;
  let crm: FakeCrm;
  let cookie = '';
  let ownerId = '';
  let creatorId = newId(CreatorIdSchema);
  let accountId = newId(PlatformAccountIdSchema);
  let conversationId = newId(ConversationIdSchema);
  let ids: Record<'fan' | 'first' | 'last' | 'bought', z.infer<typeof MessageIdSchema>>;

  const call = (method: 'GET' | 'POST', path: string, payload?: object) =>
    server.inject({
      method,
      url: `/v1/conversations/${conversationId}${path}?creatorId=${creatorId}`,
      headers: { cookie, origin: DASHBOARD_ORIGIN },
      ...(payload !== undefined && { payload }),
    });
  const withdraw = (id: string) => call('POST', `/messages/${id}/withdraw`);
  const DetailSchema = z.object({
    state: z.string(),
    lastOutboundAt: z.string().nullable(),
    lastMessage: z.object({ text: z.string() }).nullable(),
    canWithdraw: z.boolean(),
    isSendUnsure: z.boolean(),
    failedSend: z.object({ isUnsure: z.boolean() }).nullable(),
  });
  const detail = async () => DetailSchema.parse((await call('GET', '')).json());
  const withdrawalOf = async (id: string) => {
    const page = z
      .object({
        items: z.array(
          z.object({
            id: z.string(),
            text: z.string(),
            withdrawal: z
              .object({ state: z.string(), by: z.object({ userId: z.string(), name: z.string() }) })
              .nullable(),
          }),
        ),
      })
      .parse((await call('GET', '/messages')).json());
    return page.items.find((message) => message.id === id);
  };
  const atReveal = () => crm.conversations.ids('conv_1');
  const event = async (body: EventBody, seq: number, at: Date) => {
    await test.admin.db.insert(schema.conversationEvents).values({
      id: newId(MessageIdSchema),
      creatorId,
      conversationId,
      seq,
      type: body.type,
      payload: body.payload,
      actor: 'system',
      correlationId: 'seed',
      createdAt: at,
    });
  };

  beforeAll(async () => {
    test = await createTestDb(inject('pgSuperuserUrl'));
    crm = createFakeCrm();
    crm.grant(FAKE_CRM_KEY, READING_SCOPES);
    crm.grant(FAKE_SENDING_KEY, SENDING_SCOPES);
    const config = testConfig({
      DATABASE_URL: test.appUrl,
      DATABASE_SERVICE_URL: test.serviceUrl,
      CREDENTIALS_ENCRYPTION_KEYS: `v1:${Buffer.alloc(32, 9).toString('base64')}`,
      REVEAL_KEY_SENDS: 'on',
      REVEAL_KEY_SENDS_PER_DAY: '50',
    });
    const logger = createLogger(config, new LogSink());
    app = await createApp(config, logger, {
      salesFeeds: { reveal: revealSalesFeed(crm.fetch, FAKE_CRM_BASE_URL) },
    });
    server = await buildServer({ config, logger, routes: app.routes, readiness: app.readiness });
    const owner = await createOwner(app.auth, app.db.db, OWNER);
    ownerId = owner.userId;
    cookie = await signIn(server, OWNER.email, OWNER.password);
    for (const [path, key] of [
      ['key', FAKE_CRM_KEY],
      ['sending-key', FAKE_SENDING_KEY],
    ] as const) {
      const kept = await server.inject({
        method: 'PUT',
        url: `/v1/settings/sales-feeds/reveal/${path}`,
        headers: { cookie, origin: DASHBOARD_ORIGIN },
        payload: { key },
      });
      expect(kept.statusCode, kept.body).toBe(200);
    }
  });

  afterAll(async () => {
    await server.close();
    await app.shutdown();
    await crm.app.close();
    await test.close();
  });

  /** « Bien rentré ? », he answers, she answers him, then sells him a media he buys. */
  beforeEach(async () => {
    crm.conversations.clear();
    creatorId = newId(CreatorIdSchema);
    accountId = newId(PlatformAccountIdSchema);
    conversationId = newId(ConversationIdSchema);
    const fanId = newId(FanIdSchema);
    ids = {
      first: newId(MessageIdSchema),
      fan: newId(MessageIdSchema),
      last: newId(MessageIdSchema),
      bought: newId(MessageIdSchema),
    };
    const { db } = test.admin;
    await db.execute(sql`delete from sales_feed_models`);
    await db.execute(sql`update platform_accounts set session_owner = null`);
    await db.insert(schema.creators).values({
      id: creatorId,
      nameKey: creatorId,
      displayName: 'Nora',
      timezone: 'Europe/Paris',
    });
    await db.insert(schema.platformAccounts).values({
      id: accountId,
      creatorId,
      platform: 'reveal',
      handle: `nora_${accountId}`,
      sessionState: 'valid',
      sessionOwner: MODEL,
      connectorConfig: { writes: true },
      keyReadProvedAt: minutesAgo(60),
      keySendsUntil: new Date(Date.now() + 3_600_000),
    });
    await db
      .insert(schema.salesFeedModels)
      .values({ platform: 'reveal', platformModelId: MODEL, platformAccountId: accountId, creatorId });
    await db.insert(schema.fans).values({
      id: fanId,
      creatorId,
      platformAccountId: accountId,
      platformFanId: `fan_${fanId}`,
      displayName: 'Léo',
    });
    await db.insert(schema.conversations).values({
      id: conversationId,
      creatorId,
      platformAccountId: accountId,
      fanId,
      platformConversationId: 'conv_1',
      lastInboundAt: minutesAgo(20),
      lastOutboundAt: minutesAgo(10),
    });
    const seeds = [
      { key: 'bought', text: 'Celle-ci, je te la réserve', at: 40, paid: true },
      { key: 'first', text: 'Bien rentré ?', at: 30, paid: false },
      { key: 'fan', text: 'Oui, et toi ?', at: 20, paid: false },
      { key: 'last', text: 'Je pars marcher', at: 10, paid: false },
    ] as const;
    for (const [index, { key, text, at, paid }] of seeds.entries()) {
      const direction = key === 'fan' ? 'inbound' : 'outbound';
      const author = key === 'fan' ? 'fan' : 'ai';
      await db.insert(schema.messages).values({
        id: ids[key],
        creatorId,
        platformAccountId: accountId,
        conversationId,
        direction,
        author,
        text,
        platformMessageId: `m_${key}`,
        platformCreatedAt: minutesAgo(at),
        ...(paid && { priceMinor: 700, currency: 'EUR' as const, isPaid: true }),
      });
      await event(
        {
          type: direction === 'inbound' ? 'message_received' : 'message_sent',
          payload: { messageId: ids[key], platformMessageId: `m_${key}`, direction, author, mediaIds: [] },
        },
        index + 1,
        minutesAgo(at),
      );
    }
    crm.conversations.set({
      id: 'conv_1',
      modelId: MODEL,
      memberId: 'fan_1',
      messages: seeds.map(({ key, text, at }) => ({
        id: `m_${key}`,
        from: key === 'fan' ? ('member' as const) : ('agencyMember' as const),
        content: text,
        createdAt: minutesAgo(at).toISOString(),
      })),
    });
  });

  it('is gone at Reveal, readable here with who took it back, and he waits again without her writing', async () => {
    expect((await detail()).canWithdraw).toBe(true);
    const answer = await withdraw(ids.last);
    expect(answer.json()).toEqual({ outcome: 'withdrawn' });
    expect(atReveal()).toEqual(['m_bought', 'm_first', 'm_fan']);
    expect(await withdrawalOf(ids.last)).toMatchObject({
      text: 'Je pars marcher',
      withdrawal: { state: 'withdrawn', by: { userId: ownerId, name: 'Owner' } },
    });
    const now = await detail();
    expect(now).toMatchObject({ state: 'idle', lastMessage: { text: 'Oui, et toi ?' } });
    expect(now.lastOutboundAt).toBe(minutesAgo(30).toISOString());
    const waiting = await test.admin.db.execute(
      sql`select 1 from graphile_worker.jobs where task_identifier = 'conversation.respond'`,
    );
    expect(waiting.rows).toEqual([]);
    // The journal alone gives the same dates (ADR 0007).
    const rebuilt = await app.modules.conversations.rebuildProjection(creatorId, conversationId);
    expect(rebuilt.lastOutboundAt).toEqual(minutesAgo(30));
    expect((await withdraw(ids.last)).statusCode).toBe(409);
  });

  it('never takes back his message, nor a media he bought', async () => {
    for (const id of [ids.fan, ids.bought]) expect((await withdraw(id)).statusCode).toBe(409);
    expect((await withdraw(newId(MessageIdSchema))).statusCode).toBe(404);
    expect(atReveal()).toHaveLength(4);
  });

  it('says it is still there when Reveal refuses, and may be asked again', async () => {
    // Bought since the last reading: Reveal knows, Impera does not yet.
    crm.conversations.buy('conv_1', 'm_last');
    expect((await withdraw(ids.last)).json()).toEqual({ outcome: 'refused' });
    expect((await withdrawalOf(ids.last))?.withdrawal).toBeNull();
    expect((await withdraw(ids.last)).json()).toEqual({ outcome: 'refused' });
  });

  it('stays in doubt without an answer, until someone looked', async () => {
    crm.conversations.sending.lose = 1;
    expect((await withdraw(ids.last)).json()).toEqual({ outcome: 'unknown' });
    expect((await withdrawalOf(ids.last))?.withdrawal?.state).toBe('asked');
    expect((await detail()).lastOutboundAt).toBe(minutesAgo(10).toISOString());
    const settle = (id: string, gone: boolean) => call('POST', `/messages/${id}/withdrawal`, { gone });
    expect((await settle(ids.last, false)).statusCode).toBe(204);
    expect((await withdrawalOf(ids.last))?.withdrawal).toBeNull();
    // Asked again: no longer there, which proves nothing of who took it.
    expect((await withdraw(ids.last)).json()).toEqual({ outcome: 'unknown' });
    expect((await settle(ids.last, true)).statusCode).toBe(204);
    expect((await withdrawalOf(ids.last))?.withdrawal?.state).toBe('withdrawn');
    expect((await settle(ids.last, true)).statusCode).toBe(409);
  });

  it('stops the script whose waiting step it was', async () => {
    const { db } = test.admin;
    const draftId = newId(DraftIdSchema);
    const step = { scriptRef: 'script_1', stepIndex: 0, stepRef: 'step_1', priceMinor: 700, hasMedia: true };
    await db.insert(schema.drafts).values({
      id: draftId,
      creatorId,
      conversationId,
      status: 'sent',
      bubbles: ['Tu veux voir ?'],
      idempotencyKey: draftId,
      policyTrace: { scriptStep: { ...step, idempotencyKey: 'step-key' } },
    });
    await db
      .update(schema.messages)
      .set({ draftId, priceMinor: 700, currency: 'EUR' })
      .where(eq(schema.messages.id, ids.last));
    await db.insert(schema.scriptRuns).values({
      id: newId(ScriptRunIdSchema),
      creatorId,
      conversationId,
      scriptRef: 'script_1',
      steps: [
        {
          stepIndex: 0,
          kind: 'paid',
          outcome: 'sent',
          priceMinor: 700,
          sentAt: minutesAgo(10).toISOString(),
          at: minutesAgo(10).toISOString(),
        },
      ],
      startedAt: minutesAgo(10),
    });
    expect((await withdraw(ids.last)).json()).toEqual({ outcome: 'withdrawn' });
    const [run] = await db
      .select({ status: schema.scriptRuns.status })
      .from(schema.scriptRuns)
      .where(eq(schema.scriptRuns.conversationId, conversationId));
    expect(run?.status).toBe('closed_by_human');
  });

  it('asks nothing of an account the key does not write for', async () => {
    await test.admin.db
      .update(schema.platformAccounts)
      .set({ connectorConfig: { writes: false } })
      .where(eq(schema.platformAccounts.id, accountId));
    expect((await detail()).canWithdraw).toBe(false);
    expect((await withdraw(ids.last)).statusCode).toBe(409);
    expect((await withdrawalOf(ids.last))?.withdrawal).toBeNull();
    expect(atReveal()).toHaveLength(4);
  });

  describe('a send nobody can tell about', () => {
    let draftId = newId(DraftIdSchema);
    const settle = (left: boolean) => call('POST', `/drafts/${draftId}/settle`, { left });
    beforeEach(async () => {
      draftId = newId(DraftIdSchema);
      const { db } = test.admin;
      await db
        .update(schema.conversations)
        .set({ state: 'error', lastInboundAt: minutesAgo(5) })
        .where(eq(schema.conversations.id, conversationId));
      await db.insert(schema.drafts).values({
        id: draftId,
        creatorId,
        conversationId,
        status: 'failed',
        bubbles: ['Un bain, et je suis à toi'],
        idempotencyKey: draftId,
        createdAt: minutesAgo(4),
      });
      await event(
        {
          type: 'send_failed',
          payload: {
            conversationId,
            draftId,
            idempotencyKey: `${draftId}:0`,
            attempt: 5,
            error: 'send_outcome_unknown',
            isFinal: true,
          },
        },
        5,
        minutesAgo(3),
      );
    });

    it('is answered once it is seen there', async () => {
      expect(await detail()).toMatchObject({ isSendUnsure: true, failedSend: { isUnsure: true } });
      expect((await settle(true)).statusCode).toBe(204);
      expect(await detail()).toMatchObject({
        state: 'idle',
        isSendUnsure: false,
        failedSend: null,
        lastOutboundAt: minutesAgo(3).toISOString(),
      });
      expect((await settle(false)).statusCode).toBe(409);
    });

    it('is a message that did not leave once it is not', async () => {
      expect((await settle(false)).statusCode).toBe(204);
      expect(await detail()).toMatchObject({
        state: 'error',
        isSendUnsure: false,
        failedSend: { isUnsure: false },
      });
    });

    it('is settled alone when the message is read there', async () => {
      const [fan] = await test.admin.db
        .select({ id: schema.fans.platformFanId })
        .from(schema.fans)
        .where(eq(schema.fans.creatorId, creatorId));
      await app.modules.conversations.ingestMessage({
        creatorId,
        platformAccountId: accountId,
        platformConversationId: 'conv_1',
        platformFanId: fan?.id ?? '',
        fanDisplayName: 'Léo',
        message: {
          ref: { platform: 'reveal', id: 'm_new' },
          conversationRef: { platform: 'reveal', id: 'conv_1' },
          direction: 'outbound',
          text: 'Un bain, et je suis à toi',
          media: [],
          priceMinor: null,
          currency: null,
          isPaid: false,
          createdAt: minutesAgo(3).toISOString(),
        },
        correlationId: 'test',
      });
      expect(await detail()).toMatchObject({ state: 'idle', isSendUnsure: false, failedSend: null });
      const [settled] = await test.admin.db
        .select({ actor: schema.conversationEvents.actor })
        .from(schema.conversationEvents)
        .where(
          and(
            eq(schema.conversationEvents.conversationId, conversationId),
            eq(schema.conversationEvents.type, 'send_settled'),
          ),
        );
      expect(settled?.actor).toBe('system');
    });
  });
});
