import {
  FanFlagsViewSchema,
  FanIdSchema,
  newId,
  PlatformAccountIdSchema,
  type CreatorId,
  type FanId,
} from '@impera/contracts';
import { schema, withAdmin } from '@impera/db';
import { createTestDb, type TestDb } from '@impera/db/testing';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { z } from 'zod';

import { createOwner } from '../auth';
import { createApp, type App } from '../composition-root';
import { createLogger } from '../logger';
import { buildServer, type Server } from '../server';

import { testConfig } from './support/config';
import { DASHBOARD_ORIGIN, signIn } from './support/sign-in';

const OWNER = { email: 'owner@example.test', name: 'Owner', password: 'correct horse battery' };
const SINCE = '2026-12-01T10:00:00.000Z';

/**
 * « Bloquer et signaler » is the one gesture never undone (ADR 0178 § 3): once decided, whatever step of the guide is
 * ticked, no path lifts his doubt nor confirms his age, the owner's no more than a manager's (recette L08).
 */
describe('no lift once « Bloquer et signaler » is decided (ADR 0178 § 3)', () => {
  let test: TestDb;
  let app: App;
  let server: Server;
  let owner: string;
  let ownerId: string;
  let anna: CreatorId;
  let accountId: string;
  let seq = 0;

  const call = (method: 'GET' | 'PUT' | 'POST', path: string, payload?: object) =>
    server.inject({
      method,
      url: `/v1/fans/${path}${path.includes('?') ? '&' : '?'}creatorId=${anna}`,
      headers: { cookie: owner, origin: DASHBOARD_ORIGIN },
      ...(payload !== undefined && { payload }),
    });
  const codeOf = (response: { json: () => unknown }): string =>
    z.object({ error: z.object({ code: z.string() }) }).parse(response.json()).error.code;

  /** An invented fan of Anna (ADR 0010), with these limits. */
  const fanWith = async (flags: object): Promise<FanId> => {
    const id = newId(FanIdSchema);
    seq += 1;
    await withAdmin(test.admin.db, (tx) =>
      tx.insert(schema.fans).values({
        id,
        creatorId: anna,
        platformAccountId: accountId,
        platformFanId: `fan-minor-${String(seq)}`,
        displayName: `Fan ${String(seq)}`,
        flags,
      }),
    );
    return id;
  };
  const flagsOf = async (fanId: FanId) => {
    const read = await call('GET', `${fanId}/flags`);
    expect(read.statusCode).toBe(200);
    return FanFlagsViewSchema.parse(read.json()).flags;
  };
  /** Every path that would lift his doubt: each refused, and his limits unchanged. */
  const expectNoLift = async (fanId: FanId) => {
    const before = await flagsOf(fanId);
    const confirm = await call('PUT', `${fanId}/flags`, {
      flag: 'ageConfirmedAt',
      set: true,
      reason: 'Pièce d’identité vue',
    });
    expect([confirm.statusCode, codeOf(confirm)]).toEqual([409, 'minor_reported_conflict']);
    const request = await call('POST', `${fanId}/age-lift-request`, { reason: 'Il a dit 25 ans' });
    expect([request.statusCode, codeOf(request)]).toEqual([409, 'minor_reported_conflict']);
    const decision = await call('POST', `${fanId}/age-lift-request/decision`, { accept: true });
    expect(decision.statusCode).toBe(409);
    const cleared = await call('PUT', `${fanId}/flags`, { flag: 'ageDisputed', set: false });
    expect(cleared.statusCode).toBe(400);
    const after = await flagsOf(fanId);
    expect(after).toEqual(before);
    expect(after.ageConfirmedAt).toBeUndefined();
  };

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
    ownerId = (await createOwner(app.auth, app.db.db, OWNER)).userId;
    anna = (await app.modules.persona.creators.create({ displayName: 'Anna' })).id;
    accountId = newId(PlatformAccountIdSchema);
    await withAdmin(test.admin.db, (tx) =>
      tx
        .insert(schema.platformAccounts)
        .values({ id: accountId, creatorId: anna, platform: 'reveal', handle: 'anna-demo' }),
    );
    owner = await signIn(server, OWNER.email, OWNER.password);
  });

  afterAll(async () => {
    await server.close();
    await app.shutdown();
    await test.close();
  });

  it('refuses every lift at each step of the guide: decided, blocked only, reported only, both', async () => {
    const decided = { decidedAt: SINCE, decidedBy: ownerId };
    const steps = [
      decided,
      { ...decided, blockedAt: SINCE, blockedBy: ownerId },
      { ...decided, reportedAt: SINCE, reportedBy: ownerId },
      { ...decided, blockedAt: SINCE, blockedBy: ownerId, reportedAt: SINCE, reportedBy: ownerId },
    ];
    for (const strong of [true, false]) {
      for (const minorReport of steps) {
        const ageDisputed = { since: SINCE, by: 'policy', ...(strong && { strong: true }) };
        await expectNoLift(await fanWith({ ageDisputed, minorReport }));
      }
    }
  });

  it('refuses a lift asked before « Bloquer et signaler » and accepted after it', async () => {
    const fanId = await fanWith({ ageDisputed: { since: SINCE, by: 'human' } });
    const asked = await call('POST', `${fanId}/age-lift-request`, { reason: 'Il a dit 25 ans' });
    expect(asked.statusCode).toBe(200);
    const decided = await call('POST', `${fanId}/minor-report`, { step: 'decide' });
    expect(decided.statusCode).toBe(200);
    const late = await call('POST', `${fanId}/age-lift-request/decision`, { accept: true });
    expect(late.statusCode).toBe(409);
    const flags = await flagsOf(fanId);
    expect(flags.minorReport?.decidedBy).toBe(ownerId);
    expect(flags.ageDisputed).toBeDefined();
    expect(flags.ageConfirmedAt).toBeUndefined();
    expect(flags.ageLiftRequest).toBeUndefined();
    await expectNoLift(fanId);
  });

  it('refuses it too when a request was left with the report (fail closed)', async () => {
    const fanId = await fanWith({
      ageDisputed: { since: SINCE, by: 'human' },
      ageLiftRequest: { at: SINCE, by: ownerId, reason: 'Il a dit 25 ans' },
      minorReport: { decidedAt: SINCE, decidedBy: ownerId },
    });
    const accepted = await call('POST', `${fanId}/age-lift-request/decision`, { accept: true });
    expect([accepted.statusCode, codeOf(accepted)]).toEqual([409, 'minor_reported_conflict']);
    expect((await flagsOf(fanId)).ageConfirmedAt).toBeUndefined();
  });
});
