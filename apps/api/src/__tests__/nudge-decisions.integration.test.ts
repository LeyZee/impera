import {
  ConversationIdSchema,
  CreatorIdSchema,
  DraftIdSchema,
  EventIdSchema,
  FanIdSchema,
  newId,
  NudgeDecisionsViewSchema,
  PlatformAccountIdSchema,
  type ConversationId,
  type CreatorId,
  type EventPayload,
} from '@impera/contracts';
import { eq, schema } from '@impera/db';
import { createTestDb, type TestDb } from '@impera/db/testing';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';

import { createOwner } from '../auth';
import { createApp, type App } from '../composition-root';
import { createLogger } from '../logger';
import { buildServer, type Server } from '../server';

import { testConfig } from './support/config';
import { DASHBOARD_ORIGIN, signIn } from './support/sign-in';

const PASSWORD = 'correct horse battery';
const HOUR = 3_600_000;

/** « Ce qu'elle a décidé aujourd'hui » (ADR 0208), through the real app. Fans and reasons are invented. */
describe('GET /v1/creators/:creatorId/nudges/today', () => {
  let test: TestDb;
  let app: App;
  let server: Server;
  let lea: CreatorId;
  let mia: CreatorId;
  const cookies = new Map<'owner' | 'manager', string>();
  const now = new Date();
  const until = new Date(now.getTime() + 48 * HOUR).toISOString();

  const read = (who: 'owner' | 'manager' | null, creatorId: CreatorId) =>
    server.inject({
      method: 'GET',
      url: `/v1/creators/${creatorId}/nudges/today`,
      headers: { origin: DASHBOARD_ORIGIN, ...(who !== null && { cookie: cookies.get(who) }) },
    });
  const view = async (creatorId: CreatorId) => {
    const response = await read('owner', creatorId);
    expect(response.statusCode, response.body).toBe(200);
    return NudgeDecisionsViewSchema.parse(response.json());
  };

  async function creatorOf(name: string) {
    const id = newId(CreatorIdSchema);
    const accountId = newId(PlatformAccountIdSchema);
    await test.admin.db
      .insert(schema.creators)
      .values({ id, nameKey: name, displayName: name, timezone: 'Europe/Paris' });
    await test.admin.db
      .insert(schema.platformAccounts)
      .values({ id: accountId, creatorId: id, platform: 'reveal', handle: `creatrice_${name}` });
    const fan = async (fanName: string): Promise<ConversationId> => {
      const fanId = newId(FanIdSchema);
      const conversationId = newId(ConversationIdSchema);
      await test.admin.db.insert(schema.fans).values({
        id: fanId,
        creatorId: id,
        platformAccountId: accountId,
        platformFanId: `fan-${fanName}`,
        displayName: fanName,
      });
      await test.admin.db.insert(schema.conversations).values({
        id: conversationId,
        creatorId: id,
        platformAccountId: accountId,
        fanId,
        platformConversationId: `c-${fanName}`,
      });
      return conversationId;
    };
    return { id, fan };
  }

  let seq = 0;
  async function judged(
    creatorId: CreatorId,
    conversationId: ConversationId,
    payload: EventPayload<'nudge_judged'>,
    at = now,
  ): Promise<void> {
    seq += 1;
    await test.admin.db.insert(schema.conversationEvents).values({
      id: newId(EventIdSchema),
      creatorId,
      conversationId,
      seq,
      type: 'nudge_judged',
      payload,
      actor: 'ai',
      correlationId: 'seed',
      createdAt: at,
    });
  }
  const nudge = (
    creatorId: CreatorId,
    conversationId: ConversationId,
    status: 'pending' | 'sent',
    key = 'nudge',
  ) =>
    test.admin.db.insert(schema.drafts).values({
      id: newId(DraftIdSchema),
      creatorId,
      conversationId,
      idempotencyKey: `${key}:${conversationId}:${now.toISOString()}`,
      bubbles: ['Alors, cet entretien ?'],
      status,
      createdAt: now,
    });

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
    const owner = { email: 'owner@example.test', name: 'Owner', password: PASSWORD };
    await createOwner(app.auth, app.db.db, owner);
    cookies.set('owner', await signIn(server, owner.email, PASSWORD));

    const first = await creatorOf('lea');
    lea = first.id;
    const second = await creatorOf('mia');
    mia = second.id;
    const manager = { email: 'manager@example.test', name: 'Manager', password: PASSWORD };
    const { userId } = await createOwner(app.auth, app.db.db, manager);
    await test.admin.db
      .update(schema.user)
      .set({ role: 'operator', creatorIds: [lea] })
      .where(eq(schema.user.id, userId));
    cookies.set('manager', await signIn(server, manager.email, PASSWORD));

    const at = (secondsAgo: number) => new Date(now.getTime() - secondsAgo * 1_000);
    const [writes, waits, refused, sent, before] = await Promise.all(
      ['ecrit', 'attend', 'refuse', 'parti', 'hier'].map((name) => first.fan(name)),
    );
    if (!writes || !waits || !refused || !sent || !before) throw new Error('fans not seeded');
    await judged(lea, writes, { decision: 'write', kind: 'his_life', reason: 'Son entretien', until }, at(9));
    await nudge(lea, writes, 'pending');
    // Decided twice: only her last word counts.
    await judged(lea, waits, { decision: 'wait', reason: 'Trop tôt', until }, at(8));
    await judged(lea, waits, { decision: 'wait', reason: 'Il rentre vendredi', until }, at(3));
    await judged(
      lea,
      refused,
      { decision: 'refused', code: 'already_said', reason: 'Son chat', until },
      at(5),
    );
    await judged(lea, sent, { decision: 'write', kind: 'question', reason: 'Son voyage', until }, at(6));
    await nudge(lea, sent, 'sent');
    await judged(
      lea,
      before,
      { decision: 'wait', reason: 'Hier', until },
      new Date(now.getTime() - 30 * HOUR),
    );
    // A reply waiting for a person is not one of her nudges.
    await nudge(lea, before, 'pending', 'reply');
    const other = await second.fan('ailleurs');
    await judged(mia, other, { decision: 'wait', reason: 'Chez une autre', until });
  });

  afterAll(async () => {
    await server.close();
    await app.shutdown();
    await test.close();
  });

  it('lists her last decision of each fan of the day, the message to read first', async () => {
    const today = await view(lea);
    expect(today.toApprove).toEqual({ count: 1, conversationId: today.items[0]?.conversationId });
    expect(today.total).toBe(4);
    expect(
      today.items.map((item) => [
        item.fanDisplayName,
        item.decision,
        item.reason,
        item.code,
        item.draftStatus,
      ]),
    ).toEqual([
      ['ecrit', 'write', 'Son entretien', null, 'pending'],
      ['attend', 'wait', 'Il rentre vendredi', null, null],
      ['refuse', 'refused', 'Son chat', 'already_said', null],
      ['parti', 'write', 'Son voyage', null, 'sent'],
    ]);
    expect(today.items[1]?.until).toBe(until);
    expect(today.nextLookAt).toMatch(/:10:00\.000Z$/u);
  });

  it('never shows one creator’s fans under another', async () => {
    const today = await view(mia);
    expect(today.items.map((item) => item.fanDisplayName)).toEqual(['ailleurs']);
    expect(today.toApprove).toEqual({ count: 0, conversationId: null });
  });

  it('is the owner’s alone', async () => {
    expect((await read('manager', lea)).statusCode).toBe(403);
    expect((await read(null, lea)).statusCode).toBe(401);
  });
});
