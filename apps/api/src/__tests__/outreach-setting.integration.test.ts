import { CreatorIdSchema, newId, OutreachSettingSchema, type CreatorId } from '@impera/contracts';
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
/** Invented values, none of them the agency's. */
const ON = {
  waitingRound: { maxWaitDays: 6, maxPerRound: 11 },
  nudges: {
    enabled: true,
    quietHours: { whale: 7, very_good: 8, good: 9, payer: 10, new: null },
    maxPerDay: 1,
    secondAfterHours: null,
    unansweredWaitHours: 30,
    unansweredBeforeSpacing: 3,
    spacedDays: [4, 9],
    afterMassMessageHours: 5,
    maxPerDayAllFans: 12,
    maxAwaiting: 6,
    validHours: 3,
  },
};
const OTHER_TIERS = { goodFromMinor: 1_100, veryGoodFromMinor: 2_300, whaleFromMinor: 4_700 };

/**
 * Her round and the nudges Lyah judges (ADR 0208) through the real app: both off until the owner sets them, his alone,
 * kept beside the rest of her settings, audited. Everything is invented (ADR 0010).
 */
describe('GET and PUT /v1/creators/:id/outreach', () => {
  let test: TestDb;
  let app: App;
  let server: Server;
  let creatorId: CreatorId;
  const cookies = new Map<'owner' | 'manager', string>();

  const call = (who: 'owner' | 'manager', method: 'GET' | 'PUT', payload?: object) =>
    server.inject({
      method,
      url: `/v1/creators/${creatorId}/outreach`,
      headers: { origin: DASHBOARD_ORIGIN, cookie: cookies.get(who) },
      ...(payload !== undefined && { payload }),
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
    creatorId = newId(CreatorIdSchema);
    await test.admin.db
      .insert(schema.creators)
      .values({ id: creatorId, nameKey: 'nora', displayName: 'Nora', timezone: 'Europe/Paris' });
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
      .set({ role: 'operator', creatorIds: [creatorId] })
      .where(eq(schema.user.id, userId));
    cookies.set('manager', await signIn(server, 'manager@example.test', PASSWORD));
  });

  afterAll(async () => {
    await server.close();
    await app.shutdown();
    await test.close();
  });

  it('is off before the owner sets it', async () => {
    const read = await call('owner', 'GET');
    expect(read.statusCode, read.body).toBe(200);
    expect(OutreachSettingSchema.parse(read.json())).toEqual({ waitingRound: null, nudges: null });
  });

  it('lets the owner alone set it, keeps the rest of her settings, and audits it', async () => {
    await test.admin.db
      .update(schema.creators)
      .set({ settings: { fanTiers: OTHER_TIERS } })
      .where(eq(schema.creators.id, creatorId));
    expect((await call('manager', 'PUT', ON)).statusCode).toBe(403);
    expect((await call('manager', 'GET')).statusCode).toBe(403);
    expect((await call('owner', 'PUT', { ...ON, extra: true })).statusCode).toBe(400);
    // Nudges without the round: he who waits is answered first.
    expect((await call('owner', 'PUT', { ...ON, waitingRound: null })).statusCode).toBe(400);

    const set = await call('owner', 'PUT', ON);
    expect(set.statusCode, set.body).toBe(200);
    expect(OutreachSettingSchema.parse((await call('owner', 'GET')).json())).toEqual(ON);
    const [stored] = await test.admin.db
      .select({ settings: schema.creators.settings })
      .from(schema.creators)
      .where(eq(schema.creators.id, creatorId));
    expect(stored?.settings).toEqual({ fanTiers: OTHER_TIERS, outreach: ON });
    const audited = await test.admin.db
      .select({ action: schema.auditLog.action })
      .from(schema.auditLog)
      .where(eq(schema.auditLog.entityId, creatorId));
    expect(audited.map((row) => row.action)).toContain('creator.outreach');
  });
});
