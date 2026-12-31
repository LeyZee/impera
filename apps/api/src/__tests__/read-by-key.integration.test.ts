import {
  ConversationIdSchema,
  CreatorIdSchema,
  DraftIdSchema,
  FanIdSchema,
  MessageIdSchema,
  newId,
  PlatformAccountIdSchema,
  UserIdSchema,
} from '@impera/contracts';
import { eq, schema, sql } from '@impera/db';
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
import type { FakeExportMessage } from './fake-reveal/crm-conversations';
import { fixedComposer } from './support/composer';
import { testConfig } from './support/config';
import { LogSink } from './support/log-sink';
import { activateDemoPersona } from './support/persona';
import { DASHBOARD_ORIGIN, signIn } from './support/sign-in';

const OWNER = { email: 'owner@example.test', name: 'Owner', password: 'correct horse battery' };
const MODEL = 'model_test_01';
const MINUTE = 60_000;
/** The session died here: its last poll. */
const LAST_POLL = new Date('2026-12-01T18:00:00.000Z');

/**
 * Her conversations read with the agency key while the session is expired (ADR 0050, avenant du 24/12/2026 au soir),
 * through the real job, tables and adapter, on FakeReveal. Everything is invented (ADR 0010).
 */
describe('reading by the agency key', () => {
  let test: TestDb;
  let app: App;
  let server: Server;
  let crm: FakeCrm;
  let logger: ReturnType<typeof createLogger>;
  /** What each app gave her brain, last: `FAN_PLATFORM_NOTE` off, as by default, then on. */
  const received = { off: '', on: '' };
  let noted: App;
  /** The server where `REVEAL_KEY_SENDS` is on. */
  let writing: App;
  let now = new Date(LAST_POLL.getTime() + 60 * MINUTE);
  const sink = new LogSink();

  let creatorId = newId(CreatorIdSchema);
  let accountId = newId(PlatformAccountIdSchema);
  let conversationId = newId(ConversationIdSchema);
  /** What the session stored before it died, as the export gives it too. */
  let known: FakeExportMessage[] = [];

  const at = (minutes: number): string => new Date(LAST_POLL.getTime() + minutes * MINUTE).toISOString();
  const fan = (id: string, minutes: number, content: string): FakeExportMessage => ({
    id,
    from: 'member',
    content,
    createdAt: at(minutes),
  });

  const run = (minutes = 0) => {
    now = new Date(now.getTime() + minutes * MINUTE);
    return app.modules.connectors.jobs.readByKey(
      { creatorId, platformAccountId: accountId, correlationId: 'test' },
      logger,
    );
  };
  const atReveal = (
    messages: readonly FakeExportMessage[],
    id = 'conv_1',
    memberId = 'fan_1',
    note?: string,
  ) => {
    crm.conversations.set({
      id,
      modelId: MODEL,
      memberId,
      messages,
      ...(note === undefined ? {} : { note }),
    });
  };
  const stored = () =>
    test.admin.db
      .select()
      .from(schema.messages)
      .where(eq(schema.messages.platformAccountId, accountId))
      .orderBy(schema.messages.platformCreatedAt);
  const ids = async () => (await stored()).map((message) => message.platformMessageId);
  /** The team's notes kept, whoever the fan. */
  const keptNotes = async () =>
    (
      await test.admin.db
        .select({ text: schema.fanPlatformNotes.text })
        .from(schema.fanPlatformNotes)
        .where(eq(schema.fanPlatformNotes.creatorId, creatorId))
    ).map((row) => row.text);
  const accountRow = async () => {
    const [row] = await test.admin.db
      .select()
      .from(schema.platformAccounts)
      .where(eq(schema.platformAccounts.id, accountId));
    if (row === undefined) throw new Error('no account');
    return row;
  };
  const jobs = async (task: string) => {
    const result = await test.admin.db.execute(
      sql`select key from graphile_worker.jobs where task_identifier = ${task}`,
    );
    return z.array(z.object({ key: z.string().nullable() })).parse(result.rows);
  };

  beforeAll(async () => {
    test = await createTestDb(inject('pgSuperuserUrl'));
    crm = createFakeCrm();
    const config = testConfig({
      LOG_LEVEL: 'trace',
      DATABASE_URL: test.appUrl,
      DATABASE_SERVICE_URL: test.serviceUrl,
      CREDENTIALS_ENCRYPTION_KEYS: `v1:${Buffer.alloc(32, 9).toString('base64')}`,
    });
    logger = createLogger(config, sink);
    const appWith = (note: 'off' | 'on', keySends: 'off' | 'on' = 'off') =>
      createApp(
        { ...config, FAN_PLATFORM_NOTE: note, REVEAL_KEY_SENDS: keySends, REVEAL_KEY_SENDS_PER_DAY: 50 },
        logger,
        {
          composer: {
            compose: (request) => {
              received[note] = JSON.stringify(request);
              return fixedComposer.compose(request);
            },
          },
          salesFeeds: { reveal: revealSalesFeed(crm.fetch, FAKE_CRM_BASE_URL) },
          connectorsClock: () => now,
        },
      );
    crm.grant(FAKE_CRM_KEY, READING_SCOPES);
    crm.grant(FAKE_SENDING_KEY, SENDING_SCOPES);
    app = await appWith('off');
    noted = await appWith('on');
    writing = await appWith('off', 'on');
    server = await buildServer({ config, logger, routes: app.routes, readiness: app.readiness });
    await createOwner(app.auth, app.db.db, OWNER);
    const connected = await server.inject({
      method: 'PUT',
      url: '/v1/settings/sales-feeds/reveal/key',
      headers: { cookie: await signIn(server, OWNER.email, OWNER.password), origin: DASHBOARD_ORIGIN },
      payload: { key: FAKE_CRM_KEY },
    });
    expect(connected.statusCode, connected.body).toBe(200);
    // Kept as the owner's paste does, on the server where sending is on.
    const second = await buildServer({
      config,
      logger,
      routes: writing.routes,
      readiness: writing.readiness,
    });
    const sending = await second.inject({
      method: 'PUT',
      url: '/v1/settings/sales-feeds/reveal/sending-key',
      headers: { cookie: await signIn(second, OWNER.email, OWNER.password), origin: DASHBOARD_ORIGIN },
      payload: { key: FAKE_SENDING_KEY },
    });
    expect(sending.json()).toEqual({ state: 'ready' });
    await second.close();
  });

  afterAll(async () => {
    await server.close();
    await app.shutdown();
    await noted.shutdown();
    await writing.shutdown();
    await crm.app.close();
    await test.close();
  });

  /** A new creator for each test: an account whose session expired, four messages it had stored, her model linked. */
  beforeEach(async () => {
    now = new Date(LAST_POLL.getTime() + 60 * MINUTE);
    crm.conversations.clear();
    creatorId = newId(CreatorIdSchema);
    accountId = newId(PlatformAccountIdSchema);
    conversationId = newId(ConversationIdSchema);
    const fanId = newId(FanIdSchema);
    const { db } = test.admin;
    await db.execute(sql`delete from sales_feed_models`);
    await db.execute(sql`update platform_accounts set session_owner = null, session_state = 'none'`);
    await db.execute(sql`delete from graphile_worker._private_jobs`);
    await db
      .insert(schema.creators)
      .values({ id: creatorId, nameKey: creatorId, displayName: 'Nora', timezone: 'Europe/Paris' });
    await db.insert(schema.platformAccounts).values({
      id: accountId,
      creatorId,
      platform: 'reveal',
      handle: `nora_${accountId}`,
      sessionState: 'expired',
      sessionOwner: MODEL,
      lastPollAt: LAST_POLL,
      firstPollAt: LAST_POLL,
      arrivalSeen: { welcome: 'Bienvenue %NAME%', welcomeDelaySeconds: null, openers: ['Coucou toi'] },
    });
    await db
      .insert(schema.salesFeedModels)
      .values({ platform: 'reveal', platformModelId: MODEL, platformAccountId: accountId, creatorId });
    await db.insert(schema.fans).values({
      id: fanId,
      creatorId,
      platformAccountId: accountId,
      platformFanId: 'fan_1',
      displayName: 'Léo',
    });
    await db.insert(schema.conversations).values({
      id: conversationId,
      creatorId,
      platformAccountId: accountId,
      fanId,
      platformConversationId: 'conv_1',
      lastInboundAt: new Date(at(-5)),
    });
    known = [
      fan('m_1', -30, 'Salut'),
      { id: 'm_2', from: 'agencyMember', content: 'Coucou', createdAt: at(-25) },
      fan('m_3', -20, 'Ça va ?'),
      fan('m_4', -5, 'Tu fais quoi ?'),
    ];
    await db.insert(schema.messages).values(
      known.map((message) => ({
        id: newId(MessageIdSchema),
        creatorId,
        platformAccountId: accountId,
        conversationId,
        direction: message.from === 'member' ? ('inbound' as const) : ('outbound' as const),
        author: message.from === 'member' ? ('fan' as const) : ('human' as const),
        text: message.content,
        platformMessageId: message.id,
        platformCreatedAt: new Date(message.createdAt),
        idempotencyKey: `seed:${accountId}:${message.id}`,
      })),
    );
  });

  it('reads on where the session stopped, once its messages are found under the same ids', async () => {
    atReveal([...known, fan('m_5', 40, 'Tu es là ?')], 'conv_1', 'fan_1', 'note inventée');
    atReveal([fan('n_1', 50, 'Coucou toi')], 'conv_2', 'fan_2');
    await run();

    expect(await ids()).toEqual(['m_1', 'm_2', 'm_3', 'm_4', 'm_5', 'n_1']);
    const account = await accountRow();
    expect(account.keyReadProvedAt).toEqual(now);
    expect(account.keyReadAt).toEqual(now);
    // The session's own date does not move: its first poll starts again from there.
    expect(account.lastPollAt).toEqual(LAST_POLL);
    const fresh = await stored();
    expect(fresh.at(-1)?.origin).toBe('hook');
    expect(await jobs('conversation.respond')).toHaveLength(2);
    expect(await keptNotes()).toEqual(['note inventée']);
    expect(JSON.stringify(sink.lines)).not.toMatch(/note inventée|Tu es là/u);

    // The same minute again: nothing twice, no conversation opened again.
    const opened = crm.calls.length;
    await run(1);
    expect(await ids()).toHaveLength(6);
    expect(crm.calls.slice(opened).map((call) => call.path)).toEqual(['/v1/export/conversations']);
  });

  it('copies every note every six hours, whatever the session, and never another model’s', async () => {
    await test.admin.db
      .update(schema.platformAccounts)
      .set({ sessionState: 'valid' })
      .where(eq(schema.platformAccounts.id, accountId));
    const read = async (hours: number) => {
      now = new Date(now.getTime() + hours * 60 * MINUTE);
      await app.modules.connectors.jobs.readFanNotes(logger);
      return keptNotes();
    };
    atReveal(known, 'conv_1', 'fan_1', 'Métier : infirmier\nInsta : @leo.test\nNote inventée');
    // Nobody Impera knows, and a conversation without a message.
    atReveal([], 'conv_2', 'fan_2', 'Un inconnu');
    expect(await read(0)).toEqual(['Métier : infirmier\nNote inventée']);
    atReveal(known, 'conv_1', 'fan_1', 'Métier : barman');
    expect(await read(1)).toEqual(['Métier : infirmier\nNote inventée']);
    expect(await read(23)).toEqual(['Métier : barman']);
    // Emptied at Reveal, emptied here.
    atReveal(known, 'conv_1', 'fan_1');
    expect(await read(24)).toEqual(['']);
    // The model linked by hand is not the one of her session: its notes are not hers.
    await test.admin.db
      .update(schema.platformAccounts)
      .set({ sessionOwner: 'model_test_09' })
      .where(eq(schema.platformAccounts.id, accountId));
    atReveal(known, 'conv_1', 'fan_1', 'Celle d’une autre');
    expect(await read(24)).toEqual(['']);
    expect(JSON.stringify(sink.lines)).not.toMatch(/infirmier|barman|leo\.test/u);
  });

  it('keeps where each fan stands on the platform, his last visit never moved back', async () => {
    const stand = async (one: { blocked: boolean; lastSeenAt: string | null }) => {
      crm.conversations.set({ id: 'conv_1', modelId: MODEL, memberId: 'fan_1', messages: known, ...one });
      now = new Date(now.getTime() + 6 * 60 * MINUTE);
      await app.modules.connectors.jobs.readFanNotes(logger);
      const [row] = await test.admin.db
        .select()
        .from(schema.fanPlatformPresence)
        .where(eq(schema.fanPlatformPresence.creatorId, creatorId));
      return { blocked: row?.blocked, online: row?.lastOnlineAt?.toISOString() ?? null };
    };
    const seen = new Date(at(30)).toISOString();
    expect(await stand({ blocked: false, lastSeenAt: at(30) })).toEqual({
      blocked: false,
      online: seen,
    });
    expect(await stand({ blocked: true, lastSeenAt: null })).toEqual({
      blocked: true,
      online: seen,
    });
    expect(await stand({ blocked: false, lastSeenAt: at(20) })).toMatchObject({
      blocked: false,
      online: seen,
    });
  });

  it('stores nothing when the export knows the same messages under other ids', async () => {
    atReveal([
      ...known.map((message) => ({ ...message, id: `x_${message.id}` })),
      fan('x_5', 40, 'Tu es là ?'),
    ]);
    await run();
    expect(await ids()).toEqual(['m_1', 'm_2', 'm_3', 'm_4']);
    expect((await accountRow()).keyReadProvedAt).toBeNull();
    // Not asked again within the hour.
    const calls = crm.calls.length;
    await run(30);
    expect(crm.calls).toHaveLength(calls);
  });

  it('stores nothing when the conversation is another fan’s', async () => {
    atReveal([...known, fan('m_5', 40, 'Tu es là ?')], 'conv_1', 'fan_other');
    await run();
    expect(await ids()).toHaveLength(4);
    expect((await accountRow()).keyReadProvedAt).toBeNull();
  });

  it('leaves out what was deleted or signed by nobody, and guesses no kind of media', async () => {
    atReveal([
      ...known,
      { ...fan('m_5', 30, 'oups'), deletedAt: at(31) },
      { id: 'm_6', from: 'unknown', content: '?', createdAt: at(32) },
      {
        id: 'm_7',
        from: 'model',
        content: 'Pour toi',
        createdAt: at(33),
        mediaIds: ['media_x'],
        bundle: { price: 1234, isPaid: null, mediaIds: ['media_x'] },
      },
    ]);
    await run();
    expect(await ids()).toEqual(['m_1', 'm_2', 'm_3', 'm_4', 'm_7']);
    const sold = (await stored()).at(-1);
    expect(sold).toMatchObject({ author: 'human', priceMinor: 1234, isPaid: false });
    expect(sold?.platformMedia).toEqual([
      { ref: { platform: 'reveal', id: 'media_x' }, kind: 'unknown', isLocked: true },
    ]);
  });

  it('stops for an hour when the key lacks the access, and leaves the sales key alone', async () => {
    atReveal([...known, fan('m_5', 40, 'Tu es là ?')]);
    crm.withhold('export');
    await run();
    crm.restore();
    const calls = crm.calls.length;
    await run(30);
    expect(crm.calls).toHaveLength(calls);
    const [key] = await test.admin.db.select().from(schema.salesFeedCredentials);
    expect(key?.state).toBe('connected');
    await run(31);
    expect(await ids()).toContain('m_5');
  });

  it('lets the session’s copy say the kind of a media the key did not know, once', async () => {
    atReveal([...known, { ...fan('m_5', 40, 'Regarde'), mediaIds: ['media_y'] }]);
    await run();
    const kindOf = async () => (await stored()).at(-1)?.platformMedia;
    const media = (kind: string) => [{ ref: { platform: 'reveal', id: 'media_y' }, kind, isLocked: false }];
    expect(await kindOf()).toEqual(media('unknown'));
    const again = (kind: 'image' | 'video') =>
      app.modules.conversations.ingestMessage({
        creatorId,
        platformAccountId: accountId,
        platformConversationId: 'conv_1',
        platformFanId: 'fan_1',
        fanDisplayName: 'Léo',
        message: {
          ref: { platform: 'reveal', id: 'm_5' },
          conversationRef: { platform: 'reveal', id: 'conv_1' },
          direction: 'inbound',
          author: 'fan',
          text: 'Regarde',
          media: [{ ref: { platform: 'reveal', id: 'media_y' }, kind, isLocked: false }],
          priceMinor: null,
          currency: null,
          isPaid: false,
          createdAt: at(40),
        },
        catchUp: false,
        correlationId: 'test',
      });
    await again('image');
    expect(await kindOf()).toEqual(media('image'));
    await again('video');
    expect(await kindOf()).toEqual(media('image'));
  });

  it('writes a draft in Copilote while the key reads, and none once it no longer does', async () => {
    await activateDemoPersona(app, creatorId);
    const drafts = async () =>
      (
        await test.admin.db
          .select()
          .from(schema.drafts)
          .where(eq(schema.drafts.conversationId, conversationId))
      ).length;
    const respond = () =>
      app.modules.conversations.jobs.respond({ creatorId, conversationId, correlationId: 'test' }, logger);
    const readAt = (value: Date | null) =>
      test.admin.db
        .update(schema.platformAccounts)
        .set({ keyReadAt: value })
        .where(eq(schema.platformAccounts.id, accountId));
    atReveal([...known, fan('m_5', 40, 'Tu es là ?')]);
    now = new Date();
    await run();
    await readAt(new Date(Date.now() - 11 * MINUTE));
    await respond();
    expect(await drafts()).toBe(0);
    await readAt(new Date());
    await respond();
    expect(await drafts()).toBe(1);
  });

  it('sends an approved text with the key where the switch is on, and nothing where it is off', async () => {
    await activateDemoPersona(app, creatorId);
    await test.admin.db
      .update(schema.platformAccounts)
      .set({ connectorConfig: { writes: true } })
      .where(eq(schema.platformAccounts.id, accountId));
    now = new Date();
    await writing.modules.connectors.jobs.readKeyRights(logger);
    atReveal([...known, fan('m_5', 40, 'Tu es là ?')]);
    await run();
    const job = { creatorId, conversationId, correlationId: 'test' };
    await app.modules.conversations.jobs.respond(job, logger);
    const [draft] = await test.admin.db
      .select()
      .from(schema.drafts)
      .where(eq(schema.drafts.conversationId, conversationId));
    if (draft === undefined) throw new Error('no draft');
    const { id: draftId } = draft;
    const [owner] = await test.admin.db.select({ id: schema.user.id }).from(schema.user);
    const approval = { ...job, draftId: DraftIdSchema.parse(draftId), userId: UserIdSchema.parse(owner?.id) };
    const bubbles = ['Coucou toi, je pense à toi'];
    await expect(app.modules.conversations.approveDraft({ ...approval, bubbles })).rejects.toMatchObject({
      code: 'session_expired_conflict',
    });
    // Off, no path reaches the platform's writing address: the sender itself, asked straight, calls nothing there.
    const [fanRow] = await test.admin.db
      .select()
      .from(schema.fans)
      .where(eq(schema.fans.creatorId, creatorId));
    const key = {
      id: conversationId,
      creatorId,
      platformAccountId: accountId,
      fanId: FanIdSchema.parse(fanRow?.id),
      platformConversationId: 'conv_1',
    };
    await expect(app.modules.connectors.outboundSender.sendText(key, 'Coucou', 'k')).rejects.toMatchObject({
      code: 'connector_session_expired',
    });
    expect(crm.calls.filter((call) => call.method !== 'GET')).toEqual([]);
    expect(crm.conversations.sent).toEqual([]);
    await writing.modules.conversations.approveDraft({ ...approval, bubbles });
    await writing.modules.conversations.jobs.send(approval, logger, 1);
    expect(crm.conversations.sent.map((one) => one.body)).toEqual([{ message: { content: bubbles[0] } }]);
    expect((await stored()).at(-1)).toMatchObject({ platformMessageId: 'sent_1', direction: 'outbound' });
    // Read back by the key: the same message, not a second one.
    const count = (await ids()).length;
    await run(1);
    expect(await ids()).toHaveLength(count);
    expect(JSON.stringify(sink.lines)).not.toContain('je pense à toi');
  });

  it('sends the paid step of her script with the key after its bubble, once, at its price', async () => {
    await activateDemoPersona(app, creatorId);
    await test.admin.db
      .update(schema.platformAccounts)
      .set({ connectorConfig: { writes: true } })
      .where(eq(schema.platformAccounts.id, accountId));
    now = new Date();
    await writing.modules.connectors.jobs.readKeyRights(logger);
    atReveal([...known, fan('m_5', 40, 'Tu es là ?')]);
    await run();
    const job = { creatorId, conversationId, correlationId: 'test' };
    await app.modules.conversations.jobs.respond(job, logger);
    const step = crm.scripts.add({ name: 'Étape', content: 'Regarde', price: 700, mediaIds: ['media_1'] });
    const [draft] = await test.admin.db
      .update(schema.drafts)
      .set({
        policyTrace: {
          scriptStep: {
            scriptRef: 'sequence_1',
            stepIndex: 0,
            stepRef: step.id,
            priceMinor: 700,
            hasMedia: true,
            idempotencyKey: `step:${conversationId}:0`,
          },
        },
      })
      .where(eq(schema.drafts.conversationId, conversationId))
      .returning();
    const [owner] = await test.admin.db.select({ id: schema.user.id }).from(schema.user);
    const approval = {
      ...job,
      draftId: DraftIdSchema.parse(draft?.id),
      userId: UserIdSchema.parse(owner?.id),
    };
    const before = crm.conversations.sent.length;
    await writing.modules.conversations.approveDraft({ ...approval, bubbles: ['Coucou toi'] });
    await writing.modules.conversations.jobs.send(approval, logger, 1);
    await writing.modules.conversations.jobs.send(approval, logger, 2);
    expect(crm.conversations.sent.slice(before).map((one) => one.body)).toEqual([
      { message: { content: 'Coucou toi' } },
      {
        message: { content: 'Regarde' },
        bundle: { type: 'media', price: 700, mediaIds: ['media_1'], teasingMediaIds: [] },
      },
    ]);
    expect((await stored()).at(-1)).toMatchObject({ direction: 'outbound', priceMinor: 700, isPaid: false });
    const count = (await ids()).length;
    await run(1);
    expect(await ids()).toHaveLength(count);
  });

  it('reads his conversation again before a send: a chatter’s word written meanwhile stops it', async () => {
    await activateDemoPersona(app, creatorId);
    await test.admin.db
      .update(schema.platformAccounts)
      .set({ connectorConfig: { writes: true } })
      .where(eq(schema.platformAccounts.id, accountId));
    now = new Date();
    await writing.modules.connectors.jobs.readKeyRights(logger);
    const asked = fan('m_5', 40, 'Tu es là ?');
    atReveal([...known, asked]);
    await run();
    const job = { creatorId, conversationId, correlationId: 'test' };
    await app.modules.conversations.jobs.respond(job, logger);
    const [draft] = await test.admin.db
      .select()
      .from(schema.drafts)
      .where(eq(schema.drafts.conversationId, conversationId));
    const [owner] = await test.admin.db.select({ id: schema.user.id }).from(schema.user);
    const approval = {
      ...job,
      draftId: DraftIdSchema.parse(draft?.id),
      userId: UserIdSchema.parse(owner?.id),
    };
    const before = crm.conversations.sent.length;
    await writing.modules.conversations.approveDraft({ ...approval, bubbles: ['Coucou toi'] });
    atReveal([
      ...known,
      asked,
      { id: 'm_6', from: 'agencyMember', content: 'Oui je suis là', createdAt: new Date().toISOString() },
    ]);
    await writing.modules.conversations.jobs.send(approval, logger, 1);
    expect(crm.conversations.sent).toHaveLength(before);
    expect((await stored()).at(-1)).toMatchObject({ platformMessageId: 'm_6', author: 'human' });
  });

  it('gives Lyah the team’s note the key read only once the switch is on', async () => {
    await activateDemoPersona(app, creatorId);
    now = new Date();
    await writing.modules.connectors.jobs.readKeyRights(logger);
    atReveal([...known, fan('m_5', 40, 'Tu es là ?')], 'conv_1', 'fan_1', 'Métier : boulanger inventé');
    await run();
    expect(await keptNotes()).toEqual(['Métier : boulanger inventé']);
    const respond = (by: App) =>
      by.modules.conversations.jobs.respond({ creatorId, conversationId, correlationId: 'test' }, logger);
    await respond(app);
    expect(received.off).toContain('Tu es là ?');
    expect(received.off).not.toContain('boulanger');
    // He writes again: the same fan, answered by the server where the switch is on.
    atReveal(
      [...known, { id: 'm_6', from: 'member', content: 'Alors ?', createdAt: now.toISOString() }],
      'conv_1',
      'fan_1',
      'Métier : boulanger inventé',
    );
    await run(1);
    await respond(noted);
    expect(received.on).toContain('boulanger inventé');
  });

  it('is asked each minute for an expired account only, and never for a creator who left', async () => {
    await app.modules.connectors.jobs.dispatch(logger);
    expect(await jobs('connector.read_by_key')).toEqual([{ key: `read_by_key:${accountId}` }]);

    await test.admin.db.execute(sql`delete from graphile_worker._private_jobs`);
    await test.admin.db
      .update(schema.creators)
      .set({ archivedAt: now })
      .where(eq(schema.creators.id, creatorId));
    await app.modules.connectors.jobs.dispatch(logger);
    expect(await jobs('connector.read_by_key')).toEqual([]);
    atReveal([...known, fan('m_5', 40, 'Tu es là ?')]);
    await run();
    expect(await ids()).toHaveLength(4);
  });

  it('never reads a model that is not the one of her session', async () => {
    await test.admin.db
      .update(schema.platformAccounts)
      .set({ sessionOwner: 'model_other' })
      .where(eq(schema.platformAccounts.id, accountId));
    atReveal([...known, fan('m_5', 40, 'Tu es là ?')]);
    await run();
    expect(await ids()).toHaveLength(4);
  });
});
