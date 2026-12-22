import { CreatorIdSchema, newId, SCREEN_USAGE_KEPT_DAYS, ScreenUsageSchema } from '@impera/contracts';
import { eq, schema, withMember } from '@impera/db';
import { createTestDb, type TestDb } from '@impera/db/testing';
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';

import { createOwner } from '../auth';
import { createApp, type App } from '../composition-root';
import { createLogger } from '../logger';
import { buildServer, type Server } from '../server';

import { testConfig } from './support/config';
import { DASHBOARD_ORIGIN, signIn } from './support/sign-in';
import { giveTeamPlace } from './support/team-place';

const PASSWORD = 'correct horse battery';
const USAGE = '/v1/screen-usage';
const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10);

/** What the owner opens (ADR 0201): his alone, a pattern, a day and a number. Invented data only (ADR 0010). */
describe('the screens the owner opens', () => {
  let test: TestDb;
  let app: App;
  let server: Server;
  let ownerId = '';
  let otherId = '';
  const cookies = { owner: '', other: '', chatter: '', creator: '' };

  const call = (
    method: 'GET' | 'POST' | 'PUT' | 'DELETE',
    url: string,
    who: keyof typeof cookies,
    body?: object,
  ) =>
    server.inject({
      method,
      url,
      headers: { cookie: cookies[who], origin: DASHBOARD_ORIGIN },
      ...(body === undefined ? {} : { payload: body }),
    });
  const open = (screen: string, who: keyof typeof cookies = 'owner') =>
    call('POST', `${USAGE}/opens`, who, { screen });
  const read = async (who: keyof typeof cookies = 'owner') =>
    ScreenUsageSchema.parse((await call('GET', USAGE, who)).json());
  const rows = () => test.admin.db.select().from(schema.screenOpens);

  async function account(email: string, set: Partial<typeof schema.user.$inferInsert>) {
    const { userId } = await createOwner(app.auth, app.db.db, { email, name: email, password: PASSWORD });
    await test.admin.db.update(schema.user).set(set).where(eq(schema.user.id, userId));
    if (set.role === 'operator') await giveTeamPlace(test.admin.db, userId);
    return { userId, cookie: await signIn(server, email, PASSWORD) };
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
    ({ userId: ownerId, cookie: cookies.owner } = await account('owner@example.test', { role: 'owner' }));
    ({ userId: otherId, cookie: cookies.other } = await account('other@example.test', { role: 'owner' }));
    cookies.chatter = (
      await account('chatter@example.test', { role: 'operator', creatorIds: [nora] })
    ).cookie;
    cookies.creator = (await account('nora@example.test', { role: 'creator', creatorIds: [nora] })).cookie;
  });

  beforeEach(async () => {
    await test.admin.db.delete(schema.screenOpens);
    await test.admin.db.delete(schema.screenUsageSettings);
  });

  afterAll(async () => {
    await server.close();
    await app.shutdown();
    await test.close();
  });

  it('counts by screen and day, most opened first, on for the owner until he says otherwise', async () => {
    expect(await read()).toEqual({ enabled: true, today: daysAgo(0), since: null, screens: [] });
    for (const screen of ['/lyah/cout', '/', '/']) expect((await open(screen)).statusCode).toBe(204);
    expect(await read()).toEqual({
      enabled: true,
      today: daysAgo(0),
      since: daysAgo(0),
      screens: [
        { screen: '/', opens: 2 },
        { screen: '/lyah/cout', opens: 1 },
      ],
    });
    expect(await rows()).toHaveLength(2);
  });

  it('refuses an address, a screen unknown, and anything said beside the screen', async () => {
    for (const screen of [
      '/equipe/membres/01a1b1e4-e32c-710b-9f7b-bf6216754750/dossier',
      '/nulle-part',
      '/?a=1',
    ])
      expect((await open(screen)).statusCode).toBe(400);
    const more = await call('POST', `${USAGE}/opens`, 'owner', { screen: '/', day: daysAgo(3) });
    expect(more.statusCode).toBe(400);
    expect(await rows()).toEqual([]);
  });

  it('keeps each owner’s counts to himself, in the database too', async () => {
    await open('/');
    expect((await read('other')).screens).toEqual([]);
    await call('DELETE', USAGE, 'other');
    expect((await read()).screens).toHaveLength(1);
    const seen = await withMember(app.db.db, otherId, (tx) => tx.select().from(schema.screenOpens));
    expect(seen).toEqual([]);
    await expect(
      withMember(app.db.db, otherId, (tx) =>
        tx.insert(schema.screenOpens).values({ userId: ownerId, screen: '/', day: daysAgo(1), opens: 1 }),
      ),
    ).rejects.toThrow();
  });

  it('is the owner’s alone: a chatter and a creator are refused every route, no session 401', async () => {
    for (const who of ['chatter', 'creator'] as const) {
      expect((await call('GET', USAGE, who)).statusCode).toBe(403);
      expect((await open('/', who)).statusCode).toBe(403);
      expect((await call('PUT', `${USAGE}/settings`, who, { enabled: false })).statusCode).toBe(403);
      expect((await call('DELETE', USAGE, who)).statusCode).toBe(403);
    }
    expect((await server.inject({ method: 'GET', url: USAGE })).statusCode).toBe(401);
    expect(await rows()).toEqual([]);
  });

  it('writes nothing once turned off, and keeps what was counted until it is erased', async () => {
    await open('/');
    expect((await call('PUT', `${USAGE}/settings`, 'owner', { enabled: false })).json()).toEqual({
      enabled: false,
    });
    expect((await open('/')).statusCode).toBe(204);
    expect(await read()).toMatchObject({ enabled: false, screens: [{ screen: '/', opens: 1 }] });
    expect((await call('DELETE', USAGE, 'owner')).statusCode).toBe(204);
    expect(await read()).toMatchObject({ enabled: false, since: null, screens: [] });
  });

  it('erases the days too old on the next count, and never another owner’s', async () => {
    const old = (userId: string, days: number) => ({ userId, screen: '/', day: daysAgo(days), opens: 5 });
    await test.admin.db
      .insert(schema.screenOpens)
      .values([
        old(ownerId, SCREEN_USAGE_KEPT_DAYS + 1),
        old(ownerId, SCREEN_USAGE_KEPT_DAYS - 1),
        old(otherId, SCREEN_USAGE_KEPT_DAYS + 1),
      ]);
    await open('/lyah/cout');
    const kept = await rows();
    expect(kept.filter(({ userId }) => userId === ownerId).map(({ day }) => day)).toEqual(
      expect.arrayContaining([daysAgo(0), daysAgo(SCREEN_USAGE_KEPT_DAYS - 1)]),
    );
    expect(kept).toHaveLength(3);
  });
});
