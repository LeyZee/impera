import {
  CreatorIdSchema,
  type CreatorId,
  InstagramAccountStatusSchema,
  InstagramAppStatusSchema,
  InstagramConsentSchema,
  newId,
} from '@impera/contracts';
import { eq, schema, sql } from '@impera/db';
import { createTestDb, type TestDb } from '@impera/db/testing';
import { runOnce } from 'graphile-worker';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';

import { createOwner } from '../auth';
import { createApp, type App } from '../composition-root';
import { createLogger } from '../logger';
import { buildServer, type Server } from '../server';

import { testConfig } from './support/config';
import { LogSink } from './support/log-sink';
import { DASHBOARD_ORIGIN, signIn } from './support/sign-in';

const OWNER = { email: 'owner@example.test', name: 'Owner', password: 'correct horse battery' };
const OPERATOR = { email: 'operator@example.test', name: 'Operator', password: 'staple battery horse' };
const APP_ID = '123456789012';
const SECRET = 'FAKE-meta-application-secret';
const SHORT_TOKEN = 'FAKE-short-token';
const LONG_TOKEN = 'FAKE-long-token';
const READ = 'instagram_business_basic,instagram_business_manage_insights';

/** Instagram in memory: the consent's exchange, one Reel, one photo it refuses to count, one story. */
function fakeMeta() {
  const state = { granted: READ, accountRef: '900001', expired: false, calls: new Array<string>() };
  const publishedAt = new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString();
  const metric = (name: string, value: number) => ({ name, values: [{ value }] });
  const answer = (body: unknown, status = 200) => Promise.resolve(Response.json(body, { status }));
  const fetch = (url: string): Promise<Response> => {
    const { host, pathname, searchParams } = new URL(url);
    state.calls.push(`${host}${pathname}`);
    if (host === 'api.instagram.com') {
      return answer({ data: [{ access_token: SHORT_TOKEN, permissions: state.granted }] });
    }
    if (pathname === '/access_token') return answer({ access_token: LONG_TOKEN, expires_in: 5_184_000 });
    if (state.expired) return answer({ error: { code: 190 } }, 401);
    if (pathname.endsWith('/me')) return answer({ user_id: state.accountRef, username: 'compte.invente' });
    if (pathname.endsWith('/me/media')) {
      return answer({
        data: [
          { id: 'm1', media_type: 'VIDEO', media_product_type: 'REELS', timestamp: publishedAt },
          { id: 'm2', media_type: 'IMAGE', timestamp: publishedAt },
        ],
      });
    }
    if (pathname.endsWith('/me/stories')) return answer({ data: [{ id: 's1', timestamp: publishedAt }] });
    if (pathname.endsWith('/m2/insights')) return answer({ error: { code: 100 } }, 400);
    if (pathname.endsWith('/s1/insights'))
      return answer({ data: [metric('views', 40), metric('reach', 30)] });
    const names = (searchParams.get('metric') ?? '').split(',');
    return answer({ data: names.map((name) => metric(name, name === 'reels_skip_rate' ? 25 : 7)) });
  };
  return { state, fetch };
}

/** Her Instagram account connected read only through the real app (INS-01, ADR 0120 § 1 and § 2). */
describe('instagram read only (INS-01)', () => {
  let test: TestDb;
  let app: App;
  let server: Server;
  let owner: string;
  let operator: string;
  let creatorId: CreatorId;
  let otherCreatorId: CreatorId;
  const meta = fakeMeta();
  const sink = new LogSink();

  const api = (method: 'GET' | 'PUT' | 'POST' | 'DELETE', url: string, payload?: object, cookie = owner) =>
    server.inject({
      method,
      url,
      headers: { cookie, origin: DASHBOARD_ORIGIN },
      ...(payload === undefined ? {} : { payload }),
    });
  const accountUrl = (id: string) => `/v1/settings/instagram/creators/${id}`;
  const consent = async (id: string) => {
    const response = await api('POST', `${accountUrl(id)}/connect`);
    expect(response.statusCode).toBe(200);
    return new URL(InstagramConsentSchema.parse(response.json()).url);
  };
  const callback = (state: string, cookie = owner) =>
    api('POST', '/v1/instagram/callback', { code: 'FAKE-code', state }, cookie);
  const read = () =>
    runOnce({
      pgPool: test.admin.pool,
      taskList: { 'connector.read_instagram': app.tasks['connector.read_instagram'] },
    });
  const queue = async () => {
    await test.admin.db.execute(sql`select graphile_worker.add_job('connector.read_instagram', '{}'::json)`);
    await read();
  };
  const tokens = () => test.admin.db.select().from(schema.instagramAccounts);

  beforeAll(async () => {
    test = await createTestDb(inject('pgSuperuserUrl'));
    const config = testConfig({
      LOG_LEVEL: 'trace',
      DATABASE_URL: test.appUrl,
      DATABASE_SERVICE_URL: test.serviceUrl,
      CREDENTIALS_ENCRYPTION_KEYS: `v1:${Buffer.alloc(32, 9).toString('base64')}`,
    });
    const logger = createLogger(config, sink);
    app = await createApp(config, logger, { instagramFetch: meta.fetch });
    server = await buildServer({ config, logger, routes: app.routes, readiness: app.readiness });
    await createOwner(app.auth, app.db.db, OWNER);
    const second = await createOwner(app.auth, app.db.db, OPERATOR);
    await test.admin.db
      .update(schema.user)
      .set({ role: 'operator' })
      .where(eq(schema.user.id, second.userId));
    owner = await signIn(server, OWNER.email, OWNER.password);
    operator = await signIn(server, OPERATOR.email, OPERATOR.password);
    [creatorId, otherCreatorId] = [newId(CreatorIdSchema), newId(CreatorIdSchema)];
    await test.admin.db.insert(schema.creators).values(
      [creatorId, otherCreatorId].map((id) => ({
        id,
        nameKey: id,
        displayName: 'Créatrice inventée',
        timezone: 'Europe/Paris',
      })),
    );
  });

  afterAll(async () => {
    await server.close();
    await app.shutdown();
    await test.close();
  });

  it('is closed to everyone but the owner', async () => {
    expect((await server.inject({ method: 'GET', url: '/v1/settings/instagram' })).statusCode).toBe(401);
    expect((await api('GET', '/v1/settings/instagram', undefined, operator)).statusCode).toBe(403);
    expect((await api('POST', `${accountUrl(creatorId)}/connect`, undefined, operator)).statusCode).toBe(403);
    expect((await api('DELETE', accountUrl(creatorId), undefined, operator)).statusCode).toBe(403);
    expect((await callback('x'.repeat(32), operator)).statusCode).toBe(403);
  });

  it('asks for the application before any consent', async () => {
    expect((await api('POST', `${accountUrl(creatorId)}/connect`)).statusCode).toBe(422);
  });

  it('gives a creator her own account only, and never another’s consent', async () => {
    const CREATOR = { email: 'creator@example.test', name: 'Creator', password: 'battery staple horse' };
    const { userId } = await createOwner(app.auth, app.db.db, CREATOR);
    await test.admin.db
      .update(schema.user)
      .set({ role: 'creator', creatorIds: [otherCreatorId] })
      .where(eq(schema.user.id, userId));
    const creator = await signIn(server, CREATOR.email, CREATOR.password);
    expect((await api('GET', accountUrl(creatorId), undefined, creator)).statusCode).toBe(403);
    expect((await api('GET', '/v1/settings/instagram', undefined, creator)).statusCode).toBe(403);
    const hers = await api('GET', '/v1/creator-space/instagram', undefined, creator);
    expect(hers.json()).toMatchObject({ state: 'not_connected' });
    expect((await api('GET', '/v1/creator-space/instagram', undefined, owner)).statusCode).toBe(403);
    await api('PUT', '/v1/settings/instagram/app', { appId: APP_ID, secret: SECRET });
    const state = (await consent(creatorId)).searchParams.get('state') ?? '';
    expect((await callback(state, creator)).json()).toMatchObject({
      error: { details: { kind: 'state_invalid' } },
    });
  });

  it('keeps the application, its secret sealed and never answered', async () => {
    const saved = await api('PUT', '/v1/settings/instagram/app', { appId: APP_ID, secret: SECRET });
    expect(InstagramAppStatusSchema.parse(saved.json())).toMatchObject({
      state: 'configured',
      appId: APP_ID,
    });
    expect(saved.body).not.toContain(SECRET);
    const [row] = await test.admin.db.select().from(schema.instagramApps);
    expect(row?.secretCiphertext.toString('utf8')).not.toContain(SECRET);
  });

  it('asks the rights to read only, and refuses any other right', async () => {
    const url = await consent(creatorId);
    expect(url.origin).toBe('https://www.instagram.com');
    expect(url.searchParams.get('scope')).toBe(READ);
    meta.state.granted = `${READ},instagram_business_content_publish`;
    const refused = await callback(url.searchParams.get('state') ?? '');
    expect(refused.json()).toMatchObject({ error: { details: { kind: 'rights_refused' } } });
    expect(await tokens()).toHaveLength(0);
    meta.state.granted = READ;
  });

  it('connects once per consent, and one Instagram account to one creator', async () => {
    const state = (await consent(creatorId)).searchParams.get('state') ?? '';
    const connected = await callback(state);
    expect(InstagramAccountStatusSchema.parse(connected.json())).toMatchObject({
      state: 'connected',
      username: 'compte.invente',
    });
    expect((await callback(state)).json()).toMatchObject({ error: { details: { kind: 'state_invalid' } } });
    const other = (await consent(otherCreatorId)).searchParams.get('state') ?? '';
    expect((await callback(other)).json()).toMatchObject({ error: { details: { kind: 'account_taken' } } });
    const [row] = await tokens();
    expect(row?.tokenCiphertext.toString('utf8')).not.toContain(LONG_TOKEN);
  });

  it('reads her numbers, a media Meta refuses not holding the others, and a replay adds nothing', async () => {
    await queue();
    await queue();
    const steps = await test.admin.db.select().from(schema.mediaInsightSnapshots);
    expect(steps).toMatchObject([{ mediaRef: 'm1', age: '1h', views: 7, skipRate: 0.25 }]);
    const stories = await test.admin.db.select().from(schema.instagramStories);
    expect(stories).toMatchObject([{ storyRef: 's1', views: 40, reach: 30 }]);
    expect(JSON.stringify(sink.lines)).not.toContain(LONG_TOKEN);
    expect(JSON.stringify(sink.lines)).not.toContain(SECRET);
  });

  it('turns expired when Meta refuses the token', async () => {
    meta.state.expired = true;
    await queue();
    const status = await api('GET', accountUrl(creatorId));
    expect(status.json()).toMatchObject({ state: 'expired' });
    meta.state.expired = false;
  });

  it('erases the token when disconnected', async () => {
    const response = await api('DELETE', accountUrl(creatorId));
    expect(response.json()).toMatchObject({ state: 'not_connected' });
    expect(await tokens()).toHaveLength(0);
  });
});
