import { randomUUID } from 'node:crypto';

import {
  ConversationIdSchema,
  CreatorIdSchema,
  FanIdSchema,
  FanWishesBoardSchema,
  FanWishesSettingSchema,
  newId,
  PlatformAccountIdSchema,
  SalesLineIdSchema,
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

/**
 * « Envies des fans » through the real app (Charles, 04/12/2026): off by default with nothing counted, the owner alone
 * sets it, then her paying fans' card envies are grouped, a fan who never paid never counts, a forbidden theme never
 * shows, a fan in doubt of age, reported, not to be written to or whose flags do not read never counts, and a manager without her on his list reads nothing. Everything is invented, every number too (rule 8 bis).
 */
describe('GET /v1/creators/:id/fan-wishes and PUT /v1/creators/:id/fan-wishes/setting', () => {
  let test: TestDb;
  let app: App;
  let server: Server;
  let creatorId: CreatorId;
  let accountId: PlatformAccountId;
  const cookies = new Map<'owner' | 'manager' | 'stranger', string>();
  const now = Date.now();
  let position = 0;

  async function fan(
    platformFanId: string,
    card: { outfits?: string; desires?: string },
    paidMinor: number | null,
    flags: Record<string, unknown> = {},
  ) {
    const id = newId(FanIdSchema);
    await test.admin.db.insert(schema.fans).values({
      id,
      creatorId,
      platformAccountId: accountId,
      platformFanId,
      displayName: platformFanId,
      firstSeenAt: new Date(now - 60 * DAY),
      flags,
    });
    await test.admin.db.insert(schema.conversations).values({
      id: newId(ConversationIdSchema),
      creatorId,
      platformAccountId: accountId,
      fanId: id,
      platformConversationId: `conv_${platformFanId}`,
      mode: 'copilot',
      state: 'idle',
    });
    for (const [key, value] of Object.entries(card))
      await test.admin.db.insert(schema.fanFacts).values({
        id: randomUUID(),
        creatorId,
        fanId: id,
        category: key === 'outfits' ? 'preferences' : 'intimate',
        key,
        value,
        kind: 'declared',
        confidence: 0.9,
        observedAt: new Date(now - DAY),
      });
    if (paidMinor === null) return;
    position += 1;
    await test.admin.db.insert(schema.platformSales).values({
      id: newId(SalesLineIdSchema),
      creatorId,
      platformAccountId: accountId,
      platform: 'reveal',
      platformSaleId: `s_${platformFanId}`,
      event: 'sale',
      saleType: 'ppv',
      status: 'paid',
      occurredAt: new Date(now - 2 * DAY),
      platformModelId: 'model_test_01',
      platformChatterId: null,
      platformFanId,
      currency: 'EUR',
      grossInclVatMinor: paidMinor,
      grossExclVatMinor: Math.round((paidMinor * 5) / 6),
      netMinor: Math.round((paidMinor * 2) / 3),
      agencyMinor: Math.round(paidMinor / 4),
      creatorMinor: Math.round((paidMinor * 2) / 3) - Math.round(paidMinor / 4),
      position: String(position).padStart(6, '0'),
      inputsHash: `hash-${platformFanId}`,
    });
  }

  const board = async (who: 'owner' | 'manager' | 'stranger' = 'owner') =>
    server.inject({
      method: 'GET',
      url: `/v1/creators/${creatorId}/fan-wishes`,
      headers: { origin: DASHBOARD_ORIGIN, cookie: cookies.get(who) },
    });
  const setSetting = (who: 'owner' | 'manager', body: object) =>
    server.inject({
      method: 'PUT',
      url: `/v1/creators/${creatorId}/fan-wishes/setting`,
      headers: { origin: DASHBOARD_ORIGIN, cookie: cookies.get(who) },
      payload: body,
    });

  async function member(email: string, creatorIds: readonly string[]) {
    const { userId } = await createOwner(app.auth, app.db.db, { email, name: email, password: PASSWORD });
    await test.admin.db
      .update(schema.user)
      .set({ role: 'operator', creatorIds: [...creatorIds] })
      .where(eq(schema.user.id, userId));
    // An active manager of the agency (ADR 0023): his list decides which creators he reads.
    await test.admin.db.insert(schema.teamMembers).values({
      id: newId(TeamMemberIdSchema),
      userId,
      teamRole: 'manager',
      firstName: 'Prénom',
      lastName: 'Inventé',
      displayName: `Manager ${email}`,
      country: 'BJ',
      timeZone: 'Africa/Porto-Novo',
      joinedOn: '2026-10-01',
    });
    return signIn(server, email, PASSWORD);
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
    accountId = newId(PlatformAccountIdSchema);
    await test.admin.db
      .insert(schema.creators)
      .values({ id: creatorId, nameKey: 'nora', displayName: 'Nora', timezone: 'Europe/Paris' });
    await test.admin.db
      .insert(schema.platformAccounts)
      .values({ id: accountId, creatorId, platform: 'reveal', handle: 'creatrice_test' });
    await createOwner(app.auth, app.db.db, {
      email: 'owner@example.test',
      name: 'Owner',
      password: PASSWORD,
    });
    cookies.set('owner', await signIn(server, 'owner@example.test', PASSWORD));
    cookies.set('manager', await member('manager@example.test', [creatorId]));
    cookies.set('stranger', await member('stranger@example.test', []));

    await fan('fan_a', { outfits: 'bas noirs · robe rouge' }, 60_000);
    await fan('fan_b', { outfits: 'bas noirs', desires: 'jeu de rôle prof-élève mineure' }, 3_000);
    await fan('fan_c', { outfits: 'bas noirs' }, null);
    await fan('fan_e', { outfits: 'robe rouge' }, 4_000);
    // Paying fans the board never reads: his age in doubt, blocked and reported, nothing written to him, and flags
    // that no longer read (failure closed). Each wants « corset »: it must never show, nor raise « bas noirs ».
    const since = new Date(now - DAY).toISOString();
    const by = randomUUID();
    await fan('fan_d', { outfits: 'bas noirs · corset' }, 5_000, { ageDisputed: { since, by: 'policy' } });
    await fan('fan_f', { outfits: 'bas noirs · corset' }, 5_000, {
      minorReport: { decidedAt: since, decidedBy: by },
    });
    await fan('fan_g', { outfits: 'corset' }, 5_000, { doNotContact: true });
    await fan('fan_h', { outfits: 'corset' }, 5_000, { ageConfirmedAt: 'pas une date' });
  });

  afterAll(async () => {
    await server.close();
    await app.shutdown();
    await test.close();
  });

  it('is off by default and counts nothing', async () => {
    const answer = await board();
    expect(answer.statusCode, answer.body).toBe(200);
    expect(FanWishesBoardSchema.parse(answer.json())).toMatchObject({
      setting: { enabled: false, windowDays: null, fromTier: null, minFans: null },
      fans: 0,
      wishes: [],
      ideas: [],
    });
  });

  it('lets the owner alone set it, every number his', async () => {
    const setting = { enabled: true, windowDays: 30, fromTier: 'payer', minFans: 2 };
    expect((await setSetting('manager', setting)).statusCode).toBe(403);
    expect((await setSetting('owner', { ...setting, windowDays: 0 })).statusCode).toBe(400);
    const set = await setSetting('owner', setting);
    expect(set.statusCode, set.body).toBe(200);
    expect(FanWishesSettingSchema.parse(set.json())).toEqual(setting);
  });

  it('groups her paying fans’ envies, never a forbidden theme nor a fan who never paid', async () => {
    const answer = await board('manager');
    expect(answer.statusCode, answer.body).toBe(200);
    const result = FanWishesBoardSchema.parse(answer.json());
    expect(result.fans).toBe(3);
    expect(result.wishes.map((wish) => [wish.label, wish.fans, wish.coverage])).toEqual([
      // As many fans each: the one whose fans spent more first.
      ['robe rouge', 2, 'missing'],
      ['bas noirs', 2, 'missing'],
    ]);
    expect(result.ideas).toHaveLength(2);
    expect(JSON.stringify(result)).not.toContain('mineure');
  });

  it('never reads a fan whose age is in doubt, reported, not to be written to, or whose flags do not read', async () => {
    const result = FanWishesBoardSchema.parse((await board()).json());
    expect(JSON.stringify(result)).not.toContain('corset');
    expect(result.wishes.find((wish) => wish.label === 'bas noirs')?.fans).toBe(2);
  });

  it('refuses a manager without her on his list, as every route of a creator does', async () => {
    const answer = await board('stranger');
    expect(answer.statusCode, answer.body).toBe(403);
    expect(answer.json()).toMatchObject({ error: { code: 'creator_forbidden' } });
    expect(answer.body).not.toContain('bas noirs');
  });
});
