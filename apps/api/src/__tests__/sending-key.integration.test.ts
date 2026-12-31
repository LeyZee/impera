import { CreatorIdSchema, newId, PlatformAccountIdSchema, type PlatformAccountId } from '@impera/contracts';
import { eq, schema } from '@impera/db';
import { createTestDb, type TestDb } from '@impera/db/testing';
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';

import { createOwner } from '../auth';
import { createApp, type App } from '../composition-root';
import { createLogger } from '../logger';
import { checkSalesFeedKeys, resealSalesFeedCredentials, revealSalesFeed } from '../modules/connectors';
import { buildServer, type Server } from '../server';

import {
  createFakeCrm,
  FAKE_CRM_BASE_URL,
  FAKE_CRM_KEY,
  FAKE_SENDING_KEY,
  READING_SCOPES,
  SENDING_SCOPES,
  type FakeCrm,
} from './fake-reveal/crm';
import { testConfig } from './support/config';
import { LogSink } from './support/log-sink';
import { DASHBOARD_ORIGIN, signIn } from './support/sign-in';

const OWNER = { email: 'owner@example.test', name: 'Owner', password: 'correct horse battery' };
const URL_KEY = '/v1/settings/sales-feeds/reveal/key';
const URL_SENDING = '/v1/settings/sales-feeds/reveal/sending-key';
const HOUR = 3_600_000;

/** The two keys of ADR 0213 § 8: what each may do, and when the second one writes. */
describe('the sending key', () => {
  let test: TestDb;
  let app: App;
  let off: App;
  let server: Server;
  let offServer: Server;
  let crm: FakeCrm;
  let cookie: string;
  let accountId: PlatformAccountId;
  let now = new Date('2026-12-20T09:00:00.000Z');
  const sink = new LogSink();
  let logger: ReturnType<typeof createLogger>;

  const api = (method: 'GET' | 'PUT' | 'DELETE', url: string, payload?: object, on = server) =>
    on.inject({
      method,
      url,
      headers: { cookie, origin: DASHBOARD_ORIGIN },
      ...(payload !== undefined && { payload }),
    });
  const overview = async (on = server) =>
    (await api('GET', '/v1/settings/sales-feeds/reveal', undefined, on)).json<{
      keyRights: unknown;
      sendingKey: unknown;
    }>();
  const sending = async () => (await overview()).sendingKey;
  const writesUntil = async () => {
    const [row] = await test.admin.db
      .select({ until: schema.platformAccounts.keySendsUntil })
      .from(schema.platformAccounts)
      .where(eq(schema.platformAccounts.id, accountId));
    return row?.until ?? null;
  };
  const hourly = () => app.modules.connectors.jobs.readKeyRights(logger);
  const later = (hours: number) => {
    now = new Date(now.getTime() + hours * HOUR);
  };

  beforeAll(async () => {
    test = await createTestDb(inject('pgSuperuserUrl'));
    crm = createFakeCrm();
    const config = testConfig({
      LOG_LEVEL: 'trace',
      DATABASE_URL: test.appUrl,
      DATABASE_SERVICE_URL: test.serviceUrl,
      CREDENTIALS_ENCRYPTION_KEYS: `v1:${Buffer.alloc(32, 9).toString('base64')}`,
    });
    logger = createLogger(config, sink);
    const appWith = (sends: 'off' | 'on') =>
      createApp({ ...config, REVEAL_KEY_SENDS: sends, REVEAL_KEY_SENDS_PER_DAY: 50 }, logger, {
        salesFeeds: { reveal: revealSalesFeed(crm.fetch, FAKE_CRM_BASE_URL) },
        connectorsClock: () => now,
      });
    app = await appWith('on');
    off = await appWith('off');
    server = await buildServer({ config, logger, routes: app.routes, readiness: app.readiness });
    offServer = await buildServer({ config, logger, routes: off.routes, readiness: off.readiness });
    await createOwner(app.auth, app.db.db, OWNER);
    cookie = await signIn(server, OWNER.email, OWNER.password);
    const creatorId = newId(CreatorIdSchema);
    accountId = newId(PlatformAccountIdSchema);
    await test.admin.db
      .insert(schema.creators)
      .values({ id: creatorId, nameKey: creatorId, displayName: 'Nora', timezone: 'Europe/Paris' });
    await test.admin.db
      .insert(schema.platformAccounts)
      .values({ id: accountId, creatorId, platform: 'reveal', handle: 'creatrice_test' });
    expect((await api('PUT', URL_KEY, { key: FAKE_CRM_KEY })).statusCode).toBe(200);
  });

  afterAll(async () => {
    await server.close();
    await offServer.close();
    await app.shutdown();
    await off.shutdown();
    await crm.app.close();
    await test.close();
  });

  beforeEach(async () => {
    crm.grant(FAKE_CRM_KEY, READING_SCOPES);
    crm.grant(FAKE_SENDING_KEY, SENDING_SCOPES);
    await api('DELETE', URL_SENDING);
    later(24);
    await hourly();
  });

  it('is not shown nor taken while sending is off, and the rights of the first key are', async () => {
    const read = await overview(offServer);
    expect(read.sendingKey).toBeNull();
    expect(read.keyRights).toMatchObject({ missingModels: [], readAt: now.toISOString() });
    expect((await api('PUT', URL_SENDING, { key: FAKE_SENDING_KEY }, offServer)).statusCode).toBe(422);
    expect(await test.admin.db.select().from(schema.sendingKeys)).toEqual([]);
  });

  it('says what the first key misses: an access, a linked model', async () => {
    crm.grant(
      FAKE_CRM_KEY,
      READING_SCOPES.filter((scope) => scope !== 'vault:read'),
      ['model_test_02'],
    );
    later(24);
    await hourly();
    const { keyRights } = await overview();
    expect(keyRights).toMatchObject({
      missingModels: [{ displayName: 'Nora', handle: 'creatrice_test' }],
    });
    expect(JSON.stringify(keyRights)).toContain('{"right":"vault","open":false}');
  });

  it('is kept sealed, never sent back, and writes for the accounts of its models', async () => {
    expect(await sending()).toEqual({ state: 'none' });
    expect(await writesUntil()).toBeNull();
    const saved = await api('PUT', URL_SENDING, { key: FAKE_SENDING_KEY });
    expect(saved.json()).toEqual({ state: 'ready' });
    expect(await writesUntil()).toEqual(new Date(now.getTime() + 48 * HOUR));
    const [row] = await test.admin.db.select().from(schema.sendingKeys);
    expect(row?.keyCiphertext.toString('utf8')).not.toContain(FAKE_SENDING_KEY);
    expect(JSON.stringify(sink.lines)).not.toContain(FAKE_SENDING_KEY);
    const audit = await test.admin.db
      .select({ action: schema.auditLog.action, details: schema.auditLog.details })
      .from(schema.auditLog)
      .where(eq(schema.auditLog.entity, 'sending_key'));
    expect(audit.map((line) => line.action)).toContain('sending_key.connected');
    expect(JSON.stringify(audit)).not.toContain(FAKE_SENDING_KEY);

    // Removed, nothing writes any more.
    expect((await api('DELETE', URL_SENDING)).json()).toEqual({ state: 'none' });
    expect(await writesUntil()).toBeNull();
  });

  it.each([
    ['too_wide', [...SENDING_SCOPES, 'chatting:read']],
    ['too_wide', [...SENDING_SCOPES, 'fans:manage']],
    ['cannot_send', ['content:write']],
  ])('refuses a key that is not one: %s', async (kind, scopes) => {
    crm.grant(FAKE_SENDING_KEY, scopes);
    const refused = await api('PUT', URL_SENDING, { key: FAKE_SENDING_KEY });
    expect(refused.statusCode).toBe(422);
    expect(refused.json()).toMatchObject({ error: { details: { kind } } });
    expect(await sending()).toEqual({ state: 'none' });
  });

  it('refuses the reading key itself, and one whose rights Impera cannot read', async () => {
    const same = await api('PUT', URL_SENDING, { key: FAKE_CRM_KEY });
    expect(same.json()).toMatchObject({ error: { details: { kind: 'same_key' } } });
    crm.breakMe(1);
    const odd = await api('PUT', URL_SENDING, { key: FAKE_SENDING_KEY });
    expect(odd.json()).toMatchObject({ error: { details: { kind: 'unexpected_answer' } } });
    expect(await sending()).toEqual({ state: 'none' });
  });

  it('stops at the least doubt: it grew, the first key may write, a reading failed; and starts again', async () => {
    await api('PUT', URL_SENDING, { key: FAKE_SENDING_KEY });

    crm.grant(FAKE_SENDING_KEY, [...SENDING_SCOPES, 'vault:read']);
    later(24);
    await hourly();
    expect(await sending()).toEqual({ state: 'blocked', why: 'too_wide' });
    expect(await writesUntil()).toBeNull();

    crm.grant(FAKE_SENDING_KEY, SENDING_SCOPES);
    crm.grant(FAKE_CRM_KEY, [...READING_SCOPES, 'chatting:write']);
    later(24);
    await hourly();
    expect(await sending()).toEqual({ state: 'blocked', why: 'reading_key_sends' });
    expect(await writesUntil()).toBeNull();

    // A new first key without it: read at once.
    crm.grant(FAKE_CRM_KEY, READING_SCOPES);
    expect((await api('PUT', URL_KEY, { key: FAKE_CRM_KEY })).statusCode).toBe(200);
    expect(await sending()).toEqual({ state: 'ready' });

    crm.breakMe(2);
    later(24);
    await hourly();
    expect(await sending()).toEqual({ state: 'blocked', why: 'unread' });
    expect((await overview()).keyRights).toBeNull();
    // The next hour asks again, without waiting for the next day.
    later(1);
    await hourly();
    expect(await sending()).toEqual({ state: 'ready' });
    expect(await writesUntil()).not.toBeNull();
  });

  it('stops when nothing read the rights again for two days', async () => {
    await api('PUT', URL_SENDING, { key: FAKE_SENDING_KEY });
    later(49);
    expect(await sending()).toEqual({ state: 'blocked', why: 'unread' });
  });

  it('writes only for the models it holds', async () => {
    crm.grant(FAKE_SENDING_KEY, SENDING_SCOPES, ['model_test_02']);
    expect((await api('PUT', URL_SENDING, { key: FAKE_SENDING_KEY })).json()).toEqual({ state: 'ready' });
    expect(await writesUntil()).toBeNull();
  });

  it('is sealed again with the others after a rotation, and an unknown seal closes it', async () => {
    await api('PUT', URL_SENDING, { key: FAKE_SENDING_KEY });
    const old = { version: 'v1', key: Buffer.alloc(32, 9) };
    const next = { version: 'v2', key: Buffer.alloc(32, 7) };
    const before = await checkSalesFeedKeys(test.admin.db, [next, old]);
    expect(before).toMatchObject({ total: 2, unreadable: [] });
    expect(await resealSalesFeedCredentials(test.admin.db, [next, old])).toMatchObject({ rewritten: 2 });
    // This server only knows the old encryption key.
    expect(await sending()).toEqual({ state: 'blocked', why: 'unread' });
  });
});
