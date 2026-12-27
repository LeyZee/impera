import { randomBytes } from 'node:crypto';

import {
  ChannelInviteSchema,
  CreatorIdSchema,
  DEFAULT_TELEGRAM_CHANNEL_CONFIG,
  TelegramBotIdSchema,
  TelegramChatIdSchema,
  newId,
  type CreatorId,
  type TelegramBotId,
  type TelegramChatId,
} from '@impera/contracts';
import { eq, parseEncryptionKeys, schema } from '@impera/db';
import { createTestDb, type TestDb } from '@impera/db/testing';
import type { preValidationAsyncHookHandler } from 'fastify';
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';

import { createTelegramModule, type TelegramModule } from '..';
import { testConfig } from '../../../__tests__/support/config';
import { createJobQueue, type JobQueue } from '../../../jobs';
import { createLogger } from '../../../logger';
import { buildServer } from '../../../server';
import type { ChannelUpdate } from '../domain/ports';
import { createPostgresChannelsStore } from '../infra/channels.store';
import { createPostgresInvitesStore } from '../infra/invites.store';
import { createPostgresTelegramStore } from '../infra/postgres.store';

import { FAKE_TOKEN, FakeTelegram } from './support/fake-telegram';

const PARIS = 'Europe/Paris';

/** Who comes into her channel, by the invitation of each place (ADR 0206 § 9), on the real migrations. */
describe('the invitations to her Telegram channel', () => {
  let test: TestDb;
  let queue: JobQueue;
  let server: Awaited<ReturnType<typeof buildServer>>;
  let module: TelegramModule;
  let telegram: FakeTelegram;
  let nora: CreatorId;
  let botId: TelegramBotId;
  let chatId: TelegramChatId;
  const owner = 'owner-invites';
  const config = testConfig();

  const ownerOnly: preValidationAsyncHookHandler = async (request, reply) => {
    if (request.headers['x-test-role'] !== 'owner') {
      await reply.code(403).send({ error: 'forbidden' });
      return;
    }
    request.user = {
      id: owner,
      email: 'owner@example.test',
      name: 'Owner',
      role: 'owner',
      creatorIds: [],
      routedCreatorIds: [],
      shiftCreatorIds: [],
    };
  };
  const ask = (creatorId: string, body: object, role = 'owner') =>
    server.inject({
      method: 'POST',
      url: `/v1/creators/${creatorId}/telegram-channel/invites`,
      headers: { 'x-test-role': role, origin: config.WEB_ORIGIN },
      payload: body,
    });
  const addressOf = async (place: string): Promise<string> => {
    const response = await ask(nora, { place });
    expect(response.statusCode, response.body).toBe(200);
    return ChannelInviteSchema.parse(response.json()).address;
  };
  const arrival = (updateId: number, invite: string, at: string): ChannelUpdate => ({
    kind: 'arrival',
    updateId,
    invite,
    at: new Date(at),
  });
  const madeOn = (at: string) =>
    test.admin.db.update(schema.telegramInvites).set({ createdAt: new Date(at) });
  const counted = async (from: string, to: string) =>
    (await module.channelArrivals(nora, { from, to, timeZone: PARIS }))?.map((one) => [
      one.place,
      one.from,
      one.joined,
    ]);

  beforeAll(async () => {
    test = await createTestDb(inject('pgSuperuserUrl'));
    queue = await createJobQueue(test.admin.pool);
    await test.admin.db
      .insert(schema.user)
      .values({ id: owner, name: 'Owner', email: 'owner@example.test', emailVerified: true });
  });

  afterAll(async () => {
    await queue.close();
    await test.close();
  });

  beforeEach(async () => {
    telegram = new FakeTelegram();
    telegram.addBot(FAKE_TOKEN, 'demo_canal_bot');
    const store = createPostgresTelegramStore({
      adminDb: test.service.db,
      keys: parseEncryptionKeys(`v1:${randomBytes(32).toString('base64')}`),
    });
    module = createTelegramModule({
      bots: store.bots,
      channels: createPostgresChannelsStore(test.service.db),
      invites: createPostgresInvitesStore(test.service.db),
      channel: telegram,
    });
    server = await buildServer({
      config,
      logger: createLogger(config),
      routes: [module.routes({ guard: ownerOnly, recentLogin: ownerOnly })],
      readiness: () =>
        Promise.resolve({ isReady: true, checks: { database: true, migrations: true, worker: true } }),
    });
    await test.admin.db.delete(schema.telegramBots);
    nora = newId(CreatorIdSchema);
    await test.admin.db
      .insert(schema.creators)
      .values({ id: nora, nameKey: nora, displayName: 'Nora', timezone: PARIS });
    const added = await module.addBot(FAKE_TOKEN);
    if (!added.ok) throw new Error(added.error.message);
    botId = TelegramBotIdSchema.parse(added.value.id);
    telegram.updates.push({
      kind: 'membership',
      updateId: 1,
      telegramChatId: '-1001',
      title: 'Canal A',
      chatKind: 'channel',
      membership: 'member',
      canPost: true,
    });
    await module.jobs.pollUpdates(botId, 0);
    const [chat] = await test.admin.db.select().from(schema.telegramChats);
    chatId = TelegramChatIdSchema.parse(chat?.id);
    await module.saveChannel(nora, { ...DEFAULT_TELEGRAM_CHANNEL_CONFIG, chatId }, owner);
  });

  it('makes one address by place, the same each time, for the owner alone', async () => {
    expect((await ask(nora, { place: 'x' }, 'agency')).statusCode).toBe(403);
    const first = await addressOf('x');
    expect(await addressOf('x')).toBe(first);
    expect(await addressOf('threads')).not.toBe(first);
    expect(telegram.invites).toEqual([
      { chatId: '-1001', name: 'Impera x' },
      { chatId: '-1001', name: 'Impera threads' },
    ]);
    expect((await ask(nora, { place: 'nowhere' })).statusCode).toBe(400);
    expect((await ask(newId(CreatorIdSchema), { place: 'x' })).statusCode).toBe(404);
  });

  it('keeps one address when two are asked for at once', async () => {
    const [one, other] = await Promise.all([addressOf('x'), addressOf('x')]);
    expect(one).toBe(other);
    expect(await test.admin.db.select().from(schema.telegramInvites)).toHaveLength(1);
  });

  it('says why the bot made none, and keeps nothing', async () => {
    const kindOf = async () => (await ask(nora, { place: 'x' })).json<{ error: { details: object } }>();
    telegram.failNext('createInvite', { kind: 'bad_request' });
    expect(await kindOf()).toMatchObject({ error: { details: { kind: 'no_right' } } });
    telegram.failNext('createInvite', { kind: 'unreachable' });
    expect(await kindOf()).toMatchObject({ error: { details: { kind: 'unreachable' } } });
    telegram.failNext('createInvite', { kind: 'unauthorized' });
    expect(await kindOf()).toMatchObject({ error: { details: { kind: 'no_bot' } } });
    await module.saveChannel(nora, DEFAULT_TELEGRAM_CHANNEL_CONFIG, owner);
    const refused = await ask(nora, { place: 'x' });
    expect(refused.statusCode).toBe(409);
    expect(refused.json()).toMatchObject({ error: { details: { kind: 'no_channel' } } });
    expect(await test.admin.db.select().from(schema.telegramInvites)).toEqual([]);
    expect(
      await module.channelArrivals(nora, { from: '2030-06-01', to: '2030-06-30', timeZone: PARIS }),
    ).toBe(null);
  });

  it('counts who comes in by place and by day of the zone asked, an unknown invitation left out', async () => {
    const x = await addressOf('x');
    const threads = await addressOf('threads');
    await madeOn('2030-06-10T10:00:00Z');
    telegram.updates.push(
      arrival(10, x, '2030-06-27T21:30:00Z'),
      // Past midnight in Paris: the 28th.
      arrival(11, x, '2030-06-27T22:30:00Z'),
      arrival(12, x, '2030-06-28T10:05:00Z'),
      arrival(13, threads, '2030-06-28T10:50:00Z'),
      arrival(14, 'https://t.me/+someone_else', '2030-06-28T10:55:00Z'),
    );
    await module.jobs.pollUpdates(botId, 0);
    expect(await counted('2030-06-28', '2030-06-30')).toEqual([
      ['threads', '2030-06-28', 1],
      ['x', '2030-06-28', 2],
    ]);
    expect(await counted('2030-06-01', '2030-06-27')).toEqual([
      ['threads', '2030-06-10', 0],
      ['x', '2030-06-10', 1],
    ]);
    // It did not exist yet: not a zero.
    expect(await counted('2030-05-01', '2030-05-31')).toEqual([]);
    // Totals only: nothing of a person is kept.
    const [row] = await test.admin.db.select().from(schema.telegramArrivals);
    expect(Object.keys(row ?? {}).sort()).toEqual(['hour', 'inviteId', 'joined']);
  });

  it('counts once a batch read twice, and adds a later one to its hour', async () => {
    const x = await addressOf('x');
    await madeOn('2030-06-10T10:00:00Z');
    const { bots } = createPostgresTelegramStore({
      adminDb: test.service.db,
      keys: parseEncryptionKeys(`v1:${randomBytes(32).toString('base64')}`),
    });
    const batch = (updateId: number) => ({
      nextOffset: updateId + 1,
      chats: [],
      migrations: [],
      titles: [],
      arrivals: [{ updateId, invite: x, at: new Date('2030-06-28T10:05:00Z') }],
    });
    await bots.applyUpdates(botId, batch(20), new Date());
    await bots.applyUpdates(botId, batch(20), new Date());
    expect(await counted('2030-06-28', '2030-06-28')).toEqual([['x', '2030-06-28', 1]]);
    await bots.applyUpdates(botId, batch(21), new Date());
    expect(await counted('2030-06-28', '2030-06-28')).toEqual([['x', '2030-06-28', 2]]);
    await test.admin.db.delete(schema.telegramChats).where(eq(schema.telegramChats.id, chatId));
    expect(await test.admin.db.select().from(schema.telegramArrivals)).toEqual([]);
  });
});
