import {
  CreatorIdSchema,
  XAccountStatusSchema,
  XAppStatusSchema,
  XConsentSchema,
  X_SCOPES,
  newId,
  type CreatorId,
} from '@impera/contracts';
import { eq, parseEncryptionKeys, schema } from '@impera/db';
import { createTestDb, type TestDb } from '@impera/db/testing';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';

import { createOwner } from '../auth';
import { createApp, type App } from '../composition-root';
import { createLogger } from '../logger';
import { createXConnection } from '../modules/connectors/application/x-connection';
import { createXAccountStore, resealXSecrets } from '../modules/connectors/infra/db/x-accounts';
import { createXAuth } from '../modules/connectors/infra/x/x-auth';
import { buildServer, type Server } from '../server';

import { testConfig } from './support/config';
import { LogSink } from './support/log-sink';
import { DASHBOARD_ORIGIN, signIn } from './support/sign-in';

const OWNER = { email: 'owner@example.test', name: 'Owner', password: 'correct horse battery' };
const OTHER = { email: 'other@example.test', name: 'Other', password: 'staple battery horse' };
const CLIENT_ID = 'FAKE-x-client-id';
const SECRET = 'FAKE-x-application-secret';
const KEYS = `v1:${Buffer.alloc(32, 9).toString('base64')}`;
const HOUR_MS = 60 * 60 * 1000;

/** X in memory: each renewal token serves once, as X does. */
function fakeX() {
  const state = {
    scope: X_SCOPES.join(' '),
    accountRef: '1000001',
    turn: 0,
    down: false,
    status: 200,
    forms: new Array<URLSearchParams>(),
    revoked: new Array<string | null>(),
  };
  const fetch = async (url: string, init: RequestInit): Promise<Response> => {
    // The two passes of a test overlap, as two workers would.
    await new Promise((resolve) => setTimeout(resolve, 20));
    if (state.down) return Response.json({}, { status: 503 });
    const { host, pathname } = new URL(url);
    if (host !== 'api.x.com') throw new Error('another host was asked');
    if (pathname === '/2/users/me') {
      if (state.status !== 200) return Response.json({}, { status: state.status });
      return Response.json({ data: { id: state.accountRef, name: 'Inventée', username: 'compte_invente' } });
    }
    const form = init.body instanceof URLSearchParams ? init.body : new URLSearchParams();
    if (pathname === '/2/oauth2/revoke') {
      state.revoked.push(form.get('token'));
      return Response.json({ revoked: true });
    }
    state.forms.push(form);
    if (
      form.get('grant_type') === 'refresh_token' &&
      form.get('refresh_token') !== `renewal-${String(state.turn)}`
    ) {
      return Response.json({ error: 'invalid_request' }, { status: 400 });
    }
    state.turn += 1;
    return Response.json({
      access_token: `access-${String(state.turn)}`,
      refresh_token: `renewal-${String(state.turn)}`,
      expires_in: 7200,
      scope: state.scope,
    });
  };
  return { state, fetch };
}

/** Her X account connected by the owner through the real app (ADR 0177 § 1). */
describe('x account', () => {
  let test: TestDb;
  let app: App;
  let server: Server;
  let owner: string;
  let other: string;
  let creatorId: CreatorId;
  let otherCreatorId: CreatorId;
  const x = fakeX();
  const sink = new LogSink();
  let clock = new Date();

  const api = (method: 'GET' | 'PUT' | 'POST' | 'DELETE', url: string, payload?: object, cookie = owner) =>
    server.inject({
      method,
      url,
      headers: { cookie, origin: DASHBOARD_ORIGIN },
      ...(payload === undefined ? {} : { payload }),
    });
  const accountUrl = (id: string) => `/v1/settings/x/creators/${id}`;
  const consent = async (id: string) => {
    const response = await api('POST', `${accountUrl(id)}/connect`);
    expect(response.statusCode).toBe(200);
    return new URL(XConsentSchema.parse(response.json()).url);
  };
  const callback = (url: URL, cookie = owner) =>
    api(
      'POST',
      '/v1/settings/x/callback',
      { code: 'FAKE-code', state: url.searchParams.get('state') },
      cookie,
    );
  const refusalOf = async (url: URL) => {
    const response = await callback(url);
    expect(response.statusCode).toBe(422);
    return response.json<{ error: { details: { kind: string } } }>().error.details.kind;
  };
  const rows = () => test.admin.db.select().from(schema.xAccounts);
  const keys = () => parseEncryptionKeys(KEYS);
  /** The connection as the job that posts will ask it, at the time of the test. */
  const connection = () =>
    createXConnection({
      store: createXAccountStore(test.admin.db, keys()),
      auth: createXAuth(x.fetch, () => clock),
      redirectUri: 'https://crm.example.test/retour-x',
      now: () => clock,
    });

  beforeAll(async () => {
    test = await createTestDb(inject('pgSuperuserUrl'));
    const config = testConfig({
      LOG_LEVEL: 'trace',
      DATABASE_URL: test.appUrl,
      DATABASE_SERVICE_URL: test.serviceUrl,
      CREDENTIALS_ENCRYPTION_KEYS: KEYS,
    });
    const logger = createLogger(config, sink);
    app = await createApp(config, logger, { xFetch: x.fetch });
    server = await buildServer({ config, logger, routes: app.routes, readiness: app.readiness });
    await createOwner(app.auth, app.db.db, OWNER);
    const second = await createOwner(app.auth, app.db.db, OTHER);
    owner = await signIn(server, OWNER.email, OWNER.password);
    other = await signIn(server, OTHER.email, OTHER.password);
    [creatorId, otherCreatorId] = [newId(CreatorIdSchema), newId(CreatorIdSchema)];
    await test.admin.db.insert(schema.creators).values(
      [creatorId, otherCreatorId].map((id) => ({
        id,
        nameKey: id,
        displayName: 'Créatrice inventée',
        timezone: 'Europe/Paris',
      })),
    );
    // Another person's consent is refused to an owner too: he signs in as one, then becomes a creator.
    await api('PUT', '/v1/settings/x/app', { clientId: CLIENT_ID, secret: SECRET });
    const url = await consent(creatorId);
    expect((await callback(url, other)).json()).toMatchObject({
      error: { details: { kind: 'state_invalid' } },
    });
    await test.admin.db
      .update(schema.user)
      .set({ role: 'creator', creatorIds: [creatorId] })
      .where(eq(schema.user.id, second.userId));
  });

  afterAll(async () => {
    await server.close();
    await app.shutdown();
    await test.close();
  });

  it('is closed to everyone but the owner, herself included', async () => {
    expect((await server.inject({ method: 'GET', url: '/v1/settings/x' })).statusCode).toBe(401);
    const asked = [
      ['GET', '/v1/settings/x'],
      ['PUT', '/v1/settings/x/app', { clientId: CLIENT_ID, secret: SECRET }],
      ['GET', accountUrl(creatorId)],
      ['POST', `${accountUrl(creatorId)}/connect`],
      ['DELETE', accountUrl(creatorId)],
      ['POST', '/v1/settings/x/callback', { code: 'c', state: 'x'.repeat(32) }],
    ] as const;
    for (const [method, url, payload] of asked) {
      expect((await api(method, url, payload, other)).statusCode).toBe(403);
    }
  });

  it('keeps the application, its secret sealed and never answered', async () => {
    const read = await api('GET', '/v1/settings/x');
    expect(XAppStatusSchema.parse(read.json())).toMatchObject({ state: 'configured', clientId: CLIENT_ID });
    expect(read.body).not.toContain(SECRET);
    const [row] = await test.admin.db.select().from(schema.xApps);
    expect(row?.secretCiphertext.toString('utf8')).not.toContain(SECRET);
  });

  it('asks the closed list of rights, and keeps nothing when X grants another', async () => {
    const url = await consent(creatorId);
    expect(`${url.origin}${url.pathname}`).toBe('https://x.com/i/oauth2/authorize');
    expect(url.searchParams.get('scope')).toBe(
      'tweet.read tweet.write users.read media.write offline.access',
    );
    expect(url.searchParams.get('code_challenge_method')).toBe('S256');
    x.state.scope = `${X_SCOPES.join(' ')} dm.write`;
    expect(await refusalOf(url)).toBe('rights_refused');
    x.state.scope = 'tweet.read users.read offline.access';
    expect(await refusalOf(await consent(creatorId))).toBe('rights_refused');
    x.state.scope = X_SCOPES.join(' ');
    x.state.status = 402;
    expect(await refusalOf(await consent(creatorId))).toBe('no_credit');
    x.state.status = 200;
    expect(await rows()).toHaveLength(0);
    // What X had granted is ended at X.
    expect(x.state.revoked).toEqual(['renewal-1', 'renewal-2', 'renewal-3']);
  });

  it('connects once per consent, and one X account to one creator', async () => {
    const url = await consent(creatorId);
    const connected = await callback(url);
    expect(XAccountStatusSchema.parse(connected.json())).toMatchObject({
      state: 'connected',
      username: 'compte_invente',
    });
    expect(await refusalOf(url)).toBe('state_invalid');
    expect(await refusalOf(await consent(otherCreatorId))).toBe('account_taken');
    const [row] = await rows();
    expect(row?.tokensCiphertext.toString('utf8')).not.toContain('access-');
  });

  it('renews the access once when two passes ask together', async () => {
    // The last consent, refused, moved X's turn on: she connects again.
    await callback(await consent(creatorId));
    clock = new Date();
    const asked = x.state.forms.length;
    expect(await connection().access(creatorId)).toMatchObject({ accountRef: '1000001' });
    expect(x.state.forms).toHaveLength(asked);

    clock = new Date(clock.getTime() + 2 * HOUR_MS);
    const both = await Promise.allSettled([connection().access(creatorId), connection().access(creatorId)]);
    expect(both.map((one) => one.status).sort()).toEqual(['fulfilled', 'rejected']);
    expect(x.state.forms).toHaveLength(asked + 1);
    expect(await connection().access(creatorId)).toMatchObject({
      accessToken: `access-${String(x.state.turn)}`,
    });
    expect(x.state.forms).toHaveLength(asked + 1);
  });

  it('keeps the account while X is down, and says it is lost when X refuses the renewal', async () => {
    clock = new Date(clock.getTime() + 2 * HOUR_MS);
    x.state.down = true;
    await expect(connection().access(creatorId)).rejects.toThrow('unavailable');
    x.state.down = false;
    expect(await connection().access(creatorId)).not.toBeNull();
    clock = new Date(clock.getTime() + 2 * HOUR_MS);
    x.state.turn += 1;
    expect(await connection().access(creatorId)).toBeNull();
    expect((await api('GET', accountUrl(creatorId))).json()).toMatchObject({ state: 'expired' });
  });

  it('re-seals the secrets with a new key', async () => {
    const rotated = parseEncryptionKeys(`v2:${Buffer.alloc(32, 7).toString('base64')},${KEYS}`);
    expect(await resealXSecrets(test.admin.db, rotated, true)).toMatchObject({ total: 2, rewritten: 0 });
    expect(await resealXSecrets(test.admin.db, rotated)).toMatchObject({ rewritten: 2, unreadable: [] });
    expect(await resealXSecrets(test.admin.db, keys(), true)).toMatchObject({
      unreadable: ['x_app', `x_tokens:${creatorId}`],
    });
  });

  it('erases the tokens when disconnected, and never logs one', async () => {
    const response = await api('DELETE', accountUrl(creatorId));
    expect(response.json()).toMatchObject({ state: 'not_connected' });
    expect(await rows()).toHaveLength(0);
    const logged = JSON.stringify(sink.lines);
    for (const secret of [SECRET, 'access-', 'renewal-', 'FAKE-code']) expect(logged).not.toContain(secret);
  });
});
