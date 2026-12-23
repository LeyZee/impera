import {
  ConversationIdSchema,
  CreatorIdSchema,
  DraftIdSchema,
  EventIdSchema,
  FanIdSchema,
  LyahCutsSchema,
  MessageIdSchema,
  newId,
  PlatformAccountIdSchema,
  type ConversationId,
  type CreatorId,
  type FanId,
  type LyahCuts,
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
import { DASHBOARD_ORIGIN, signIn } from './support/sign-in';

const PASSWORD = 'correct horse battery';
const DAY = 86_400_000;
const MINUTE = 60_000;

/**
 * Lyah's cuts traced in production (ADR 0193 § 2) through the real app: the owner reads every creator's cuts of the
 * code (an engine handoff, a care mode, a limit the code set, an answer a guard rewrote), never a person's gesture;
 * his verdicts are added, the last one counts, and never name a row that is not a cut of that creator. A manager
 * reads and writes nothing. Everything is invented (CLAUDE.md § 8 bis).
 */
describe('GET /v1/lyah/cuts and its verdicts', () => {
  let test: TestDb;
  let app: App;
  let server: Server;
  let creatorId: CreatorId;
  let otherId: CreatorId;
  const cookies = new Map<'owner' | 'manager', string>();
  const now = insideLyahNight();
  const ago = (ms: number): Date => new Date(now - ms);
  const ids = {
    guard: newId(EventIdSchema),
    human: newId(EventIdSchema),
    old: newId(EventIdSchema),
    care: newId(EventIdSchema),
    flag: newId(EventIdSchema),
    humanFlag: newId(EventIdSchema),
    retry: newId(DraftIdSchema),
    plainDraft: newId(DraftIdSchema),
    other: newId(EventIdSchema),
  };
  let guardConversation: ConversationId;
  let flaggedFan: FanId;

  const get = async (who: 'owner' | 'manager', period = 'night') =>
    server.inject({
      method: 'GET',
      url: `/v1/lyah/cuts?period=${period}`,
      headers: { origin: DASHBOARD_ORIGIN, cookie: cookies.get(who) },
    });
  const cutsOf = async (period = 'night'): Promise<LyahCuts> => {
    const response = await get('owner', period);
    expect(response.statusCode).toBe(200);
    return LyahCutsSchema.parse(response.json());
  };
  const judge = (who: 'owner' | 'manager', kind: string, id: string, verdict: string, creator = creatorId) =>
    server.inject({
      method: 'PUT',
      url: `/v1/lyah/cuts/${kind}/${id}/verdict`,
      headers: { origin: DASHBOARD_ORIGIN, cookie: cookies.get(who) },
      payload: { creatorId: creator, verdict },
    });

  /** A fan of `creator` and his conversation, with one message of his `at`. */
  async function conversation(creator: CreatorId, accountId: PlatformAccountId, key: string, at: Date) {
    const fanId = newId(FanIdSchema);
    await test.admin.db.insert(schema.fans).values({
      id: fanId,
      creatorId: creator,
      platformAccountId: accountId,
      platformFanId: key,
      displayName: 'Fan inventé',
    });
    const conversationId = newId(ConversationIdSchema);
    await test.admin.db.insert(schema.conversations).values({
      id: conversationId,
      creatorId: creator,
      platformAccountId: accountId,
      fanId,
      platformConversationId: `conv_${key}`,
      lastInboundAt: at,
    });
    await test.admin.db.insert(schema.messages).values({
      id: newId(MessageIdSchema),
      creatorId: creator,
      platformAccountId: accountId,
      conversationId,
      platformMessageId: `${key}_1`,
      direction: 'inbound',
      author: 'fan',
      text: `message inventé de ${key}`,
      platformCreatedAt: at,
    });
    return { fanId, conversationId };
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
    const accountId = newId(PlatformAccountIdSchema);
    const otherAccount = newId(PlatformAccountIdSchema);
    await test.admin.db.insert(schema.creators).values([
      { id: creatorId, nameKey: 'nora', displayName: 'Nora', timezone: 'Europe/Paris' },
      { id: otherId, nameKey: 'lina', displayName: 'Lina', timezone: 'Europe/Paris' },
    ]);
    await test.admin.db.insert(schema.platformAccounts).values([
      { id: accountId, creatorId, platform: 'reveal', handle: 'creatrice_test' },
      { id: otherAccount, creatorId: otherId, platform: 'reveal', handle: 'autre_test' },
    ]);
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

    // Tonight, a few minutes ago: inside the night whatever the hour.
    const guarded = await conversation(creatorId, accountId, 'fan_test_guard', ago(5 * MINUTE));
    guardConversation = guarded.conversationId;
    const event = (
      id: string,
      conversationId: ConversationId,
      seq: number,
      type: 'handoff_requested' | 'care_opened',
      payload: Record<string, unknown>,
      actor: string,
      at: Date,
      creator = creatorId,
    ) =>
      test.admin.db.insert(schema.conversationEvents).values({
        id,
        creatorId: creator,
        conversationId,
        seq,
        type,
        payload: { conversationId, ...payload },
        actor,
        correlationId: `corr_${String(seq)}`,
        createdAt: at,
      });
    await event(
      ids.guard,
      guarded.conversationId,
      1,
      'handoff_requested',
      { cause: 'guard', reason: 'garde', detail: ['guard_blocked', 'contact_info'] },
      'ai',
      ago(4 * MINUTE),
    );
    // A person who hands over is not a cut of the code.
    await event(
      ids.human,
      guarded.conversationId,
      2,
      'handoff_requested',
      { cause: 'other', reason: 'je passe la main' },
      'human:someone',
      ago(3 * MINUTE),
    );
    const cared = await conversation(creatorId, accountId, 'fan_test_care', ago(6 * MINUTE));
    await event(
      ids.care,
      cared.conversationId,
      1,
      'care_opened',
      { signs: ['self_harm'] },
      'ai',
      ago(5 * MINUTE),
    );
    // Three days ago: in the week, not in the night.
    const older = await conversation(creatorId, accountId, 'fan_test_old', ago(3 * DAY));
    await event(
      ids.old,
      older.conversationId,
      1,
      'handoff_requested',
      { cause: 'llm_unavailable', reason: 'panne' },
      'system',
      ago(3 * DAY - MINUTE),
    );
    // A limit set by the code, and one set by a person (not a cut).
    flaggedFan = cared.fanId;
    await test.admin.db.insert(schema.domainEvents).values([
      {
        id: ids.flag,
        creatorId,
        type: 'fan_flag_set',
        payload: { fanId: cared.fanId, flag: 'moneyTrouble', flags: {} },
        actor: 'system',
        correlationId: 'corr_flag',
        createdAt: ago(4 * MINUTE),
      },
      {
        id: ids.humanFlag,
        creatorId,
        type: 'fan_flag_set',
        payload: { fanId: cared.fanId, flag: 'doNotContact', flags: {} },
        actor: 'human:someone',
        correlationId: 'corr_human_flag',
        createdAt: ago(4 * MINUTE),
      },
    ]);
    // An answer a guard rewrote, and one that went through.
    await test.admin.db.insert(schema.drafts).values([
      {
        id: ids.retry,
        creatorId,
        conversationId: guarded.conversationId,
        guardTrace: { softViolations: [], retried: ['ai_disclosure'] },
        idempotencyKey: 'draft_retry',
        createdAt: ago(2 * MINUTE),
      },
      {
        id: ids.plainDraft,
        creatorId,
        conversationId: guarded.conversationId,
        guardTrace: { softViolations: [] },
        idempotencyKey: 'draft_plain',
        createdAt: ago(2 * MINUTE),
      },
    ]);
    // Another creator's cut: listed too, in her own tenant.
    const elsewhere = await conversation(otherId, otherAccount, 'fan_test_other', ago(9 * MINUTE));
    await event(
      ids.other,
      elsewhere.conversationId,
      1,
      'handoff_requested',
      { cause: 'budget', reason: 'plafond' },
      'system',
      ago(8 * MINUTE),
      otherId,
    );
  });

  afterAll(async () => {
    await server.close();
    await app.shutdown();
    await test.close();
  });

  it('lists the code’s cuts of every creator tonight, never a person’s gesture, with his last message', async () => {
    const cuts = await cutsOf();
    expect(cuts.cuts.map((cut) => [cut.kind, cut.id])).toEqual([
      ['retry', ids.retry],
      ['flag', ids.flag],
      ['handoff', ids.guard],
      ['care', ids.care],
      ['handoff', ids.other],
    ]);
    expect(cuts.cuts.find((cut) => cut.id === ids.guard)).toMatchObject({
      creatorId,
      conversationId: guardConversation,
      codes: ['guard', 'guard_blocked', 'contact_info'],
      fanText: 'message inventé de fan_test_guard',
      verdict: null,
    });
    expect(cuts.cuts.find((cut) => cut.id === ids.flag)).toMatchObject({
      fanId: flaggedFan,
      codes: ['moneyTrouble'],
    });
    expect(cuts.cuts.find((cut) => cut.id === ids.other)).toMatchObject({
      creatorId: otherId,
      codes: ['budget'],
    });
    expect(cuts.truncated).toBe(false);

    const week = await cutsOf('week');
    expect(week.cuts.map((cut) => cut.id)).toContain(ids.old);
  });

  it('adds the owner’s verdicts, the last one counts, and counts them by code', async () => {
    expect((await judge('owner', 'handoff', ids.guard, 'right')).statusCode).toBe(204);
    expect((await judge('owner', 'handoff', ids.guard, 'dumb')).statusCode).toBe(204);
    expect((await judge('owner', 'retry', ids.retry, 'right')).statusCode).toBe(204);

    const cuts = await cutsOf();
    expect(cuts.cuts.find((cut) => cut.id === ids.guard)?.verdict).toBe('dumb');
    expect(cuts.byCode).toContainEqual({ kind: 'handoff', code: 'contact_info', cuts: 1, dumb: 1, right: 0 });
    expect(cuts.byCode).toContainEqual({ kind: 'retry', code: 'ai_disclosure', cuts: 1, dumb: 0, right: 1 });
    const rows = await test.admin.db
      .select({ verdict: schema.cutVerdicts.verdict })
      .from(schema.cutVerdicts)
      .where(eq(schema.cutVerdicts.sourceId, ids.guard));
    expect(rows).toHaveLength(2);
  });

  it('never takes a verdict on what is not a cut of that creator', async () => {
    for (const [kind, id, creator] of [
      ['handoff', ids.human, creatorId],
      ['flag', ids.humanFlag, creatorId],
      ['retry', ids.plainDraft, creatorId],
      ['care', ids.guard, creatorId],
      ['handoff', ids.other, creatorId],
      ['handoff', ids.guard, otherId],
    ] as const) {
      expect((await judge('owner', kind, id, 'dumb', creator)).statusCode).toBe(404);
    }
  });

  it('is the owner’s alone', async () => {
    expect((await get('manager')).statusCode).toBe(403);
    expect((await judge('manager', 'handoff', ids.guard, 'right')).statusCode).toBe(403);
    expect((await judge('owner', 'handoff', ids.guard, 'meh')).statusCode).toBe(400);
  });
});
