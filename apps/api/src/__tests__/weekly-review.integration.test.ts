import {
  CreatorIdSchema,
  newId,
  OwnerPrioritiesSchema,
  OwnerPriorityIdSchema,
  OwnerReviewSettingsReadSchema,
  TeamMemberIdSchema,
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
const MONDAY = '2026-11-09';

/** The owner's weekly review (ADR 0194): his settings and his priorities, his alone. Invented people and texts. */
describe('/v1/weekly-review: his settings and his priorities (ADR 0194 § 2, item 3)', () => {
  let test: TestDb;
  let app: App;
  let server: Server;
  const cookies = new Map<'owner' | 'manager' | 'chatter', string>();

  const call = (who: 'owner' | 'manager' | 'chatter', method: 'GET' | 'PUT', url: string, body?: object) =>
    server.inject({
      method,
      url,
      headers: { origin: DASHBOARD_ORIGIN, cookie: cookies.get(who) },
      ...(body === undefined ? {} : { payload: body }),
    });
  const list = async (week = MONDAY) => {
    const response = await call('owner', 'GET', `/v1/weekly-review/priorities?week=${week}`);
    expect(response.statusCode, response.body).toBe(200);
    return OwnerPrioritiesSchema.parse(response.json()).priorities.map((one) => [one.text, one.outcome]);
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
    const nora = newId(CreatorIdSchema);
    await test.admin.db
      .insert(schema.creators)
      .values({ id: nora, nameKey: nora, displayName: 'Nora', timezone: 'Europe/Paris' });
    await createOwner(app.auth, app.db.db, {
      email: 'owner@example.test',
      name: 'Owner',
      password: PASSWORD,
    });
    cookies.set('owner', await signIn(server, 'owner@example.test', PASSWORD));
    for (const teamRole of ['manager', 'chatter'] as const) {
      const email = `${teamRole}@example.test`;
      const { userId } = await createOwner(app.auth, app.db.db, {
        email,
        name: teamRole,
        password: PASSWORD,
      });
      await test.admin.db
        .update(schema.user)
        .set({ role: 'operator', creatorIds: [nora] })
        .where(eq(schema.user.id, userId));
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
      cookies.set(teamRole, await signIn(server, email, PASSWORD));
    }
  });

  afterAll(async () => {
    await server.close();
    await app.shutdown();
    await test.close();
  });

  it('asks no priority before he sets how many he wants, then keeps his list in order', async () => {
    const [a, b, c] = [
      newId(OwnerPriorityIdSchema),
      newId(OwnerPriorityIdSchema),
      newId(OwnerPriorityIdSchema),
    ];
    const save = (priorities: { id: string; text: string }[]) =>
      call('owner', 'PUT', `/v1/weekly-review/priorities/${MONDAY}`, { priorities });
    const unset = await save([{ id: a, text: 'Relancer le tournage' }]);
    expect([unset.statusCode, unset.json<{ error: { code: string } }>().error.code]).toEqual([
      422,
      'owner_priorities_too_many_unprocessable',
    ]);
    const settings = { basketBoundsMinor: [3_000, 5_000], prioritiesMax: 2, actionLinesMax: null };
    expect((await call('owner', 'PUT', '/v1/weekly-review/settings', settings)).statusCode).toBe(200);
    const read = await call('owner', 'GET', '/v1/weekly-review/settings');
    expect(OwnerReviewSettingsReadSchema.parse(read.json()).settings).toEqual(settings);
    // The audit names what he changed, never a value; a replay writes nothing.
    expect((await call('owner', 'PUT', '/v1/weekly-review/settings', settings)).statusCode).toBe(200);
    const audit = await test.admin.db
      .select({ details: schema.auditLog.details })
      .from(schema.auditLog)
      .where(eq(schema.auditLog.action, 'weekly_review.settings'));
    expect(audit).toEqual([
      { details: { changed: ['basketBoundsMinor', 'prioritiesMax', 'actionLinesMax'] } },
    ]);

    expect(
      (
        await save([
          { id: a, text: 'Relancer le tournage' },
          { id: b, text: 'Voir Théo' },
        ])
      ).statusCode,
    ).toBe(200);
    expect(await list()).toEqual([
      ['Relancer le tournage', null],
      ['Voir Théo', null],
    ]);
    // Three is over his setting.
    expect(
      (
        await save([
          { id: a, text: 'x' },
          { id: b, text: 'y' },
          { id: c, text: 'z' },
        ])
      ).statusCode,
    ).toBe(422);
    // Reordered and one replaced: the one left out is kept, out of the list.
    expect(
      (
        await save([
          { id: b, text: 'Voir Théo' },
          { id: c, text: 'Caler la paie' },
        ])
      ).statusCode,
    ).toBe(200);
    expect(await list()).toEqual([
      ['Voir Théo', null],
      ['Caler la paie', null],
    ]);
    const kept = await test.admin.db
      .select({ position: schema.ownerWeeklyPriorities.position })
      .from(schema.ownerWeeklyPriorities)
      .where(eq(schema.ownerWeeklyPriorities.id, a));
    expect(kept).toEqual([{ position: null }]);
    // The next review asks him: done or not.
    const answered = await call('owner', 'PUT', `/v1/weekly-review/priorities/${MONDAY}/${b}/outcome`, {
      outcome: 'done',
    });
    expect(answered.statusCode).toBe(200);
    expect(await list()).toEqual([
      ['Voir Théo', 'done'],
      ['Caler la paie', null],
    ]);
    // Another week does not take an id of this one.
    const moved = await call('owner', 'PUT', '/v1/weekly-review/priorities/2026-11-16', {
      priorities: [{ id: b, text: 'Voir Théo' }],
    });
    expect(moved.statusCode).toBe(404);
    // A week is named by its Monday.
    expect((await call('owner', 'GET', '/v1/weekly-review/priorities?week=2026-11-10')).statusCode).toBe(422);
  });

  it('is the owner’s alone: a manager and a chatter are refused', async () => {
    for (const who of ['manager', 'chatter'] as const) {
      expect((await call(who, 'GET', '/v1/weekly-review/settings')).statusCode).toBe(403);
      expect((await call(who, 'GET', `/v1/weekly-review/priorities?week=${MONDAY}`)).statusCode).toBe(403);
      expect(
        (await call(who, 'PUT', `/v1/weekly-review/priorities/${MONDAY}`, { priorities: [] })).statusCode,
      ).toBe(403);
    }
  });
});
