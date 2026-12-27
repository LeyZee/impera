import {
  CreatorIdSchema,
  INBOX_SNOOZE_UNPROCESSABLE,
  InboxListSchema,
  InboxSnoozeListSchema,
  InboxSnoozeSchema,
  newId,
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
import { giveTeamPlace } from './support/team-place';

const PASSWORD = 'correct horse battery';
const inHours = (h: number) => new Date(Date.now() + h * 3_600_000).toISOString();

/**
 * « Plus tard » in « À toi » (ADR 0188 § 4): each account puts its own lines aside, three days at most, and never sees
 * nor touches another's. Invented data only (ADR 0010).
 */
describe('« À toi »: the lines each account puts aside', () => {
  let test: TestDb;
  let app: App;
  let server: Server;
  const cookies: Record<'owner' | 'chatter' | 'creator', string> = { owner: '', chatter: '', creator: '' };

  const call = (method: 'GET' | 'PUT' | 'DELETE', url: string, who: keyof typeof cookies, body?: object) =>
    server.inject({
      method,
      url,
      headers: { cookie: cookies[who], origin: DASHBOARD_ORIGIN },
      ...(body === undefined ? {} : { payload: body }),
    });
  const mine = async (who: keyof typeof cookies) =>
    InboxSnoozeListSchema.parse((await call('GET', '/v1/inbox/snoozes', who)).json()).snoozes;

  async function account(email: string, set: Partial<typeof schema.user.$inferInsert>) {
    const { userId } = await createOwner(app.auth, app.db.db, { email, name: email, password: PASSWORD });
    await test.admin.db.update(schema.user).set(set).where(eq(schema.user.id, userId));
    if (set.role === 'operator') await giveTeamPlace(test.admin.db, userId);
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
    const nora = newId(CreatorIdSchema);
    await test.admin.db
      .insert(schema.creators)
      .values({ id: nora, nameKey: nora, displayName: 'Nora', timezone: 'Europe/Paris' });
    await createOwner(app.auth, app.db.db, {
      email: 'owner@example.test',
      name: 'Owner',
      password: PASSWORD,
    });
    cookies.owner = await signIn(server, 'owner@example.test', PASSWORD);
    cookies.chatter = await account('chatter@example.test', { role: 'operator', creatorIds: [nora] });
    cookies.creator = await account('nora@example.test', { role: 'creator', creatorIds: [nora] });
  });

  afterAll(async () => {
    await server.close();
    await app.shutdown();
    await test.close();
  });

  it('puts a line aside, moves its time when asked again, and brings it back', async () => {
    const first = await call('PUT', '/v1/inbox/snoozes/reports', 'owner', { until: inHours(2) });
    expect(first.statusCode).toBe(200);
    const until = inHours(20);
    const again = InboxSnoozeSchema.parse(
      (await call('PUT', '/v1/inbox/snoozes/reports', 'owner', { until })).json(),
    );
    expect(Date.parse(again.until)).toBe(Date.parse(until));
    expect((await mine('owner')).map((s) => s.key)).toEqual(['reports']);

    expect((await call('DELETE', '/v1/inbox/snoozes/reports', 'owner')).statusCode).toBe(204);
    expect(await mine('owner')).toEqual([]);
  });

  it('keeps each account to its own lines', async () => {
    await call('PUT', '/v1/inbox/snoozes/invoice:a1', 'chatter', { until: inHours(5) });
    await call('PUT', '/v1/inbox/snoozes/week:shoot', 'creator', { until: inHours(5) });
    expect((await mine('chatter')).map((s) => s.key)).toEqual(['invoice:a1']);
    expect((await mine('creator')).map((s) => s.key)).toEqual(['week:shoot']);
    expect(await mine('owner')).toEqual([]);
    // Another account's key, deleted by someone else: nothing moves.
    await call('DELETE', '/v1/inbox/snoozes/invoice:a1', 'owner');
    expect((await mine('chatter')).map((s) => s.key)).toEqual(['invoice:a1']);
  });

  it('refuses the past and beyond three days, and a key that carries typed words', async () => {
    for (const until of [inHours(-1), inHours(73)]) {
      const response = await call('PUT', '/v1/inbox/snoozes/reports', 'owner', { until });
      expect(response.statusCode).toBe(422);
      expect(response.json()).toMatchObject({ error: { code: INBOX_SNOOZE_UNPROCESSABLE } });
    }
    const typed = await call('PUT', `/v1/inbox/snoozes/${encodeURIComponent('un mot tapé')}`, 'owner', {
      until: inHours(1),
    });
    expect(typed.statusCode).toBe(400);
  });

  it('answers no one signed out', async () => {
    for (const url of ['/v1/inbox/snoozes', '/v1/inbox']) {
      const response = await server.inject({ method: 'GET', url });
      expect(response.statusCode).toBe(401);
    }
  });

  it("composes the owner's lines on the server, none of hers for a chatter or a creator (lot 2)", async () => {
    // A fresh base: no export ever succeeded, so the owner has the backup line, amber; nothing failed to read.
    const owner = InboxListSchema.parse((await call('GET', '/v1/inbox', 'owner')).json());
    expect(owner.unread).toEqual([]);
    expect(owner.lines.map((line) => [line.kind, line.key, line.level])).toEqual([
      ['backup', 'backup', 'today'],
    ]);
    for (const who of ['chatter', 'creator'] as const) {
      const response = await call('GET', '/v1/inbox', who);
      expect(response.statusCode).toBe(200);
      expect(InboxListSchema.parse(response.json())).toEqual({ lines: [], unread: [] });
    }
  });
});
