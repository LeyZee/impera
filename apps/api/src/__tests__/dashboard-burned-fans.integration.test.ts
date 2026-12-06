import {
  AgencyBurnedFansSchema,
  BurnedFansSettingViewSchema,
  calendarDayAt,
  ConversationIdSchema,
  CreatorIdSchema,
  FanIdSchema,
  MessageIdSchema,
  newId,
  PlatformAccountIdSchema,
  ShiftIdSchema,
  TeamMemberIdSchema,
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
import { DASHBOARD_ORIGIN, signIn } from './support/sign-in';

const PASSWORD = 'correct horse battery';
const DAY = 86_400_000;
const HOUR = 3_600_000;
const MINUTE = 60_000;

/**
 * ADR 0186 through the real app: the owner sets a creator's « fans brûlés » rule, then reads the AI and the team on
 * that same rule over the period; a manager reads it, never sets it; a chatter reads nothing. Everything is invented
 * (ADR 0010), and so are the numbers of the rule (CLAUDE.md § 8 bis).
 */
describe('GET /v1/dashboard/agency/burned-fans, the fans brûlés (ADR 0186)', () => {
  let test: TestDb;
  let app: App;
  let server: Server;
  let creatorId: CreatorId;
  let unsetId: CreatorId;
  let accountId: PlatformAccountId;
  let ownerId: string;
  let theo: string;
  const cookies = new Map<'owner' | 'manager' | 'chatter', string>();
  const now = Math.floor(Date.now() / MINUTE) * MINUTE;
  const ago = (days: number, hours = 0): Date => new Date(now - days * DAY + hours * HOUR);
  const today = calendarDayAt(new Date(now), 'Europe/Paris');
  const dayBefore = (days: number): string =>
    new Date(Date.parse(`${today}T00:00:00Z`) - days * DAY).toISOString().slice(0, 10);
  const period = `unit=custom&from=${dayBefore(20)}&to=${today}`;

  const request = (who: 'owner' | 'manager' | 'chatter', method: 'GET' | 'PUT', url: string, body?: object) =>
    server.inject({
      method,
      url,
      headers: { origin: DASHBOARD_ORIGIN, cookie: cookies.get(who) },
      ...(body === undefined ? {} : { payload: body }),
    });

  async function person(key: 'manager' | 'chatter', teamRole: 'manager' | 'chatter', name: string) {
    const email = `${key}@example.test`;
    const { userId } = await createOwner(app.auth, app.db.db, { email, name: key, password: PASSWORD });
    await test.admin.db
      .update(schema.user)
      .set({ role: 'operator', creatorIds: [creatorId, unsetId] })
      .where(eq(schema.user.id, userId));
    cookies.set(key, await signIn(server, email, PASSWORD));
    const id = newId(TeamMemberIdSchema);
    await test.admin.db.insert(schema.teamMembers).values({
      id,
      userId,
      teamRole,
      firstName: 'Prénom',
      lastName: 'Inventé',
      displayName: name,
      country: 'BJ',
      timeZone: 'Africa/Porto-Novo',
      joinedOn: '2026-10-01',
    });
    return id;
  }

  /** A fan of the demo creator and his conversation; each message `[side, at, text]`. */
  async function fan(
    platformFanId: string,
    messages: readonly (readonly ['fan' | 'ai' | 'human', Date, string?])[],
    flags: object = {},
  ) {
    const fanId = newId(FanIdSchema);
    await test.admin.db.insert(schema.fans).values({
      id: fanId,
      creatorId,
      platformAccountId: accountId,
      platformFanId,
      displayName: 'Fan inventé',
      flags,
    });
    const conversationId = newId(ConversationIdSchema);
    await test.admin.db.insert(schema.conversations).values({
      id: conversationId,
      creatorId,
      platformAccountId: accountId,
      fanId,
      platformConversationId: `conv_${platformFanId}`,
    });
    let index = 0;
    for (const [side, at, text] of messages) {
      index += 1;
      await test.admin.db.insert(schema.messages).values({
        id: newId(MessageIdSchema),
        creatorId,
        platformAccountId: accountId,
        conversationId,
        platformMessageId: `${platformFanId}_${String(index)}`,
        direction: side === 'fan' ? 'inbound' : 'outbound',
        author: side,
        text: text ?? 'coucou',
        platformCreatedAt: at,
      });
    }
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
    unsetId = newId(CreatorIdSchema);
    accountId = newId(PlatformAccountIdSchema);
    await test.admin.db.insert(schema.creators).values([
      { id: creatorId, nameKey: 'nora', displayName: 'Nora', timezone: 'Europe/Paris' },
      { id: unsetId, nameKey: 'lina', displayName: 'Lina', timezone: 'Europe/Paris' },
    ]);
    await test.admin.db
      .insert(schema.platformAccounts)
      .values({ id: accountId, creatorId, platform: 'reveal', handle: 'creatrice_test' });
    ({ userId: ownerId } = await createOwner(app.auth, app.db.db, {
      email: 'owner@example.test',
      name: 'Owner',
      password: PASSWORD,
    }));
    cookies.set('owner', await signIn(server, 'owner@example.test', PASSWORD));
    await person('manager', 'manager', 'Maya');
    theo = await person('chatter', 'chatter', 'Théo');

    // The AI's fan: acquired by talk, then « t'es une IA » just after one of its messages.
    await fan('fan_test_ai', [
      ['fan', ago(10)],
      ['ai', ago(10, 1)],
      ['fan', ago(9)],
      ['fan', ago(9, 1)],
      ['ai', ago(8, -1)],
      ['fan', ago(8), 't’es une IA en fait'],
    ]);
    // Théo's fan: acquired, answered by Théo on shift, then silent for good although Théo wrote again.
    await fan('fan_test_theo', [
      ['fan', ago(15)],
      ['fan', ago(14)],
      ['fan', ago(14, 1)],
      ['human', ago(14, 2)],
      ['human', ago(12)],
    ]);
    await test.admin.db.insert(schema.shifts).values({
      id: newId(ShiftIdSchema),
      creatorId,
      platformAccountId: accountId,
      memberId: theo,
      startsAt: ago(14),
      endsAt: ago(14, 4),
      createdBy: ownerId,
      updatedBy: ownerId,
    });
    // A fan whose sales are frozen (money trouble): never counted, whatever he says.
    await fan(
      'fan_test_frozen',
      [
        ['fan', ago(10)],
        ['fan', ago(9)],
        ['fan', ago(9, 1)],
        ['ai', ago(8, -1)],
        ['fan', ago(8), 'quelle arnaque'],
      ],
      { salesFrozen: { reason: 'money_trouble', since: ago(11).toISOString() } },
    );
  });

  afterAll(async () => {
    await server.close();
    await app.shutdown();
    await test.close();
  });

  it('counts nothing before the owner sets the rule, and lets the owner alone set it', async () => {
    const before = await request('owner', 'GET', `/v1/dashboard/agency/burned-fans?${period}`);
    expect(before.statusCode, before.body).toBe(200);
    expect(AgencyBurnedFansSchema.parse(before.json()).creators.map((one) => one.state)).toEqual([
      'unset',
      'unset',
    ]);
    const rule = { silenceDays: 5, acquiredMinMessages: 3, acquiredMinDays: 2, attributionHours: 6 };
    const refused = await request('manager', 'PUT', `/v1/creators/${creatorId}/burned-fans-setting`, rule);
    expect(refused.statusCode).toBe(403);
    const set = await request('owner', 'PUT', `/v1/creators/${creatorId}/burned-fans-setting`, rule);
    expect(set.statusCode, set.body).toBe(200);
    const read = await request('owner', 'GET', `/v1/creators/${creatorId}/burned-fans-setting`);
    expect(BurnedFansSettingViewSchema.parse(read.json())).toEqual({ setting: rule });
  });

  it('counts the AI and the team on the same rule, names the chatter the planning gives, leaves out the excluded', async () => {
    const answer = await request('owner', 'GET', `/v1/dashboard/agency/burned-fans?${period}`);
    expect(answer.statusCode, answer.body).toBe(200);
    const result = AgencyBurnedFansSchema.parse(answer.json());
    const nora = result.creators.find((one) => one.creatorId === creatorId);
    expect(nora).toEqual({
      state: 'counted',
      creatorId,
      name: 'Nora',
      silenceDays: 5,
      ai: { held: 1, certain: 1, silent: 0, recovered: 0 },
      team: { held: 1, certain: 0, silent: 1, recovered: 0 },
      chatters: [{ memberId: theo, name: 'Théo', held: 1, certain: 0, silent: 1, recovered: 0 }],
      reasons: { complaint: 1, refund_asked: 0 },
      unattributed: 0,
    });
    expect(result.creators.find((one) => one.creatorId === unsetId)).toEqual({
      state: 'unset',
      creatorId: unsetId,
      name: 'Lina',
    });
    // Never the fan: neither his id at the platform nor his words.
    expect(JSON.stringify(result)).not.toMatch(/fan_test|IA en fait|arnaque/u);
  });

  it('gives a manager his creators’ count, and a chatter nothing', async () => {
    const manager = await request('manager', 'GET', `/v1/dashboard/agency/burned-fans?${period}`);
    expect(manager.statusCode, manager.body).toBe(200);
    const chatter = await request('chatter', 'GET', `/v1/dashboard/agency/burned-fans?${period}`);
    expect(chatter.statusCode).toBe(403);
  });
});
