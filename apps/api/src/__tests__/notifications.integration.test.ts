import { createDecipheriv, createECDH, createHmac, randomBytes } from 'node:crypto';

import {
  CreatorIdSchema,
  newId,
  NotificationKindsSchema,
  NotificationInboxSchema,
  NotificationPreferencesSchema,
  PushMessageSchema,
  PushPublicKeySchema,
  PushTestResultSchema,
  type NotificationReason,
} from '@impera/contracts';
import { eq, schema, sql } from '@impera/db';
import { createTestDb, type TestDb } from '@impera/db/testing';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, inject, it, vi } from 'vitest';
import { z } from 'zod';

import { createOwner } from '../auth';
import { createApp, type App } from '../composition-root';
import { createLogger } from '../logger';
import { buildServer, type Server } from '../server';

import { testConfig } from './support/config';
import { DASHBOARD_ORIGIN, signIn } from './support/sign-in';

const OWNER = { email: 'owner@example.test', name: 'Owner', password: 'correct horse battery' };
const CREATOR = { email: 'creator@example.test', name: 'Creator', password: 'staple battery horse' };

const ErrorBodySchema = z.object({ error: z.object({ code: z.string() }) });

/** A device as a browser holds it: its key pair and its shared secret, and the subscription it hands the page. */
function device(endpoint: string) {
  const ecdh = createECDH('prime256v1');
  ecdh.generateKeys();
  const shared = randomBytes(16);
  return {
    ecdh,
    shared,
    subscription: {
      endpoint,
      expirationTime: null,
      keys: { p256dh: ecdh.getPublicKey().toString('base64url'), auth: shared.toString('base64url') },
    },
  };
}

/** What the device does on receipt (RFC 8291), written apart from the server's code. */
function open(body: Buffer, phone: ReturnType<typeof device>): unknown {
  const hmac = (key: Buffer, data: Buffer): Buffer => createHmac('sha256', key).update(data).digest();
  const expand = (salt: Buffer, ikm: Buffer, info: string | Buffer, length: number): Buffer =>
    hmac(hmac(salt, ikm), Buffer.concat([Buffer.from(info), Buffer.from([1])])).subarray(0, length);
  const salt = body.subarray(0, 16);
  const serverKey = body.subarray(21, 21 + body.readUInt8(20));
  const record = body.subarray(21 + serverKey.length);
  const ikm = expand(
    phone.shared,
    phone.ecdh.computeSecret(serverKey),
    Buffer.concat([Buffer.from('WebPush: info\0'), phone.ecdh.getPublicKey(), serverKey]),
    32,
  );
  const decipher = createDecipheriv(
    'aes-128-gcm',
    expand(salt, ikm, 'Content-Encoding: aes128gcm\0', 16),
    expand(salt, ikm, 'Content-Encoding: nonce\0', 12),
  );
  decipher.setAuthTag(record.subarray(-16));
  const padded = Buffer.concat([decipher.update(record.subarray(0, -16)), decipher.final()]);
  return JSON.parse(padded.subarray(0, padded.lastIndexOf(2)).toString());
}

describe('push notifications (CR-01, /v1/notifications)', () => {
  let test: TestDb;
  let app: App;
  let server: Server;
  let owner: Record<string, string>;
  let creator: Record<string, string>;
  let creatorId: string;
  let ownerId: string;
  const config = () =>
    testConfig({
      DATABASE_URL: test.appUrl,
      DATABASE_SERVICE_URL: test.serviceUrl,
      CREDENTIALS_ENCRYPTION_KEYS: `v1:${randomBytes(32).toString('base64')}`,
    });
  let configured: ReturnType<typeof config>;

  beforeAll(async () => {
    test = await createTestDb(inject('pgSuperuserUrl'));
    configured = config();
    app = await createApp(configured, createLogger(configured));
    server = await buildServer({
      config: configured,
      logger: createLogger(configured),
      routes: app.routes,
      readiness: app.readiness,
    });
    ({ userId: ownerId } = await createOwner(app.auth, app.db.db, OWNER));
    ({ userId: creatorId } = await createOwner(app.auth, app.db.db, CREATOR));
    // A creator's account opens exactly one creator (CR-02, user_creator_link_check).
    const anna = newId(CreatorIdSchema);
    await test.admin.db
      .insert(schema.creators)
      .values({ id: anna, nameKey: anna, displayName: 'Créatrice Anna', timezone: 'Europe/Paris' });
    await test.admin.db
      .update(schema.user)
      .set({ role: 'creator', creatorIds: [anna] })
      .where(eq(schema.user.id, creatorId));
    owner = { cookie: await signIn(server, OWNER.email, OWNER.password), origin: DASHBOARD_ORIGIN };
    creator = { cookie: await signIn(server, CREATOR.email, CREATOR.password), origin: DASHBOARD_ORIGIN };
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  afterAll(async () => {
    await server.close();
    await app.shutdown();
    await test.close();
  });

  const call = (method: 'GET' | 'PUT' | 'DELETE' | 'POST', url: string, headers?: object, payload?: object) =>
    server.inject({ method, url, headers: { ...headers }, ...(payload === undefined ? {} : { payload }) });

  it('makes one server key, sealed, kept across restarts, and out of the application role’s reach', async () => {
    expect((await call('GET', '/v1/notifications/push-key')).statusCode).toBe(401);
    const first = PushPublicKeySchema.parse((await call('GET', '/v1/notifications/push-key', owner)).json());
    const second = PushPublicKeySchema.parse(
      (await call('GET', '/v1/notifications/push-key', creator)).json(),
    );
    expect(second.publicKey).toBe(first.publicKey);

    const again = await createApp(configured, createLogger(configured));
    try {
      const rows = await test.admin.db.select().from(schema.pushServerKeys);
      expect(rows).toHaveLength(1);
      expect(rows[0]?.privateKeyCiphertext.includes(rows[0].publicKey)).toBe(false);
      expect(again.modules.notifications.notify).not.toBeNull();
    } finally {
      await again.shutdown();
    }
    // 42501: insufficient_privilege.
    await expect(app.db.db.execute(sql`select * from push_server_keys`)).rejects.toMatchObject({
      cause: { code: '42501' },
    });
  });

  it('records a device only for a known push service, and rings it, encrypted, with the server’s signature', async () => {
    const phone = device('https://fcm.googleapis.com/fcm/send/creator-phone');
    const refused = await call('PUT', '/v1/notifications/subscriptions', creator, {
      ...phone.subscription,
      endpoint: 'https://169.254.169.254/latest/meta-data',
    });
    expect(refused.statusCode).toBe(400);
    expect((await call('POST', '/v1/notifications/test', creator)).statusCode).toBe(404);

    expect(
      (await call('PUT', '/v1/notifications/subscriptions', creator, phone.subscription)).statusCode,
    ).toBe(204);
    // Each opening says it again: still one device.
    expect(
      (await call('PUT', '/v1/notifications/subscriptions', creator, phone.subscription)).statusCode,
    ).toBe(204);

    const sent: { url: string; headers: Record<string, string>; body: Buffer }[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string, init: { headers: Record<string, string>; body: Buffer }) => {
        sent.push({ url, headers: init.headers, body: init.body });
        return Promise.resolve(new Response(null, { status: 201 }));
      }),
    );
    const result = await call('POST', '/v1/notifications/test', creator);
    expect(result.statusCode).toBe(200);
    expect(PushTestResultSchema.parse(result.json())).toEqual({ devices: 1, sent: 1 });
    expect(sent).toHaveLength(1);
    expect(sent[0]?.url).toBe(phone.subscription.endpoint);
    expect(sent[0]?.headers).toMatchObject({ 'Content-Encoding': 'aes128gcm', TTL: '86400' });
    expect(sent[0]?.headers['Authorization']).toMatch(/^vapid t=.+, k=.+$/u);
    expect(open(sent[0]?.body ?? Buffer.alloc(0), phone)).toMatchObject({
      title: 'Notifications activées',
      url: '/moi',
    });

    // The owner has no device: the creator's stays hers.
    expect((await call('POST', '/v1/notifications/test', owner)).statusCode).toBe(404);
  });

  it('moves a device to the account now signed in on it, and forgets a device its push service calls dead', async () => {
    const shared = device('https://web.push.apple.com/shared-phone');
    await call('PUT', '/v1/notifications/subscriptions', creator, shared.subscription);
    expect(
      (await call('PUT', '/v1/notifications/subscriptions', owner, shared.subscription)).statusCode,
    ).toBe(204);
    const rows = await test.admin.db
      .select({ userId: schema.pushSubscriptions.userId })
      .from(schema.pushSubscriptions)
      .where(eq(schema.pushSubscriptions.endpoint, shared.subscription.endpoint));
    expect(rows).toHaveLength(1);

    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(new Response(null, { status: 410 }))),
    );
    const result = PushTestResultSchema.parse((await call('POST', '/v1/notifications/test', owner)).json());
    expect(result).toEqual({ devices: 1, sent: 0 });
    expect((await call('POST', '/v1/notifications/test', owner)).statusCode).toBe(404);
  });

  it('forgets a device on request, never another account’s', async () => {
    const phone = device('https://updates.push.services.mozilla.com/wpush/v2/owner-laptop');
    await call('PUT', '/v1/notifications/subscriptions', owner, phone.subscription);
    const other = await call('DELETE', '/v1/notifications/subscriptions', creator, {
      endpoint: phone.subscription.endpoint,
    });
    expect(other.statusCode).toBe(204);
    const kept = await test.admin.db
      .select()
      .from(schema.pushSubscriptions)
      .where(eq(schema.pushSubscriptions.endpoint, phone.subscription.endpoint));
    expect(kept).toHaveLength(1);
    await call('DELETE', '/v1/notifications/subscriptions', owner, { endpoint: phone.subscription.endpoint });
    const gone = await test.admin.db
      .select()
      .from(schema.pushSubscriptions)
      .where(eq(schema.pushSubscriptions.endpoint, phone.subscription.endpoint));
    expect(gone).toHaveLength(0);
  });

  it('keeps each account’s quiet hours and cap, with the defaults until changed', async () => {
    const read = async (headers: object) =>
      NotificationPreferencesSchema.parse(
        (await call('GET', '/v1/notifications/preferences', headers)).json(),
      );
    expect(await read(creator)).toEqual({ quietHours: { startMinute: 1320, endMinute: 480 }, dailyCap: 6 });
    const late = { quietHours: { startMinute: 60, endMinute: 600 }, dailyCap: 3 };
    expect((await call('PUT', '/v1/notifications/preferences', creator, late)).statusCode).toBe(200);
    expect(await read(creator)).toEqual(late);
    expect(await read(owner)).toEqual({ quietHours: { startMinute: 1320, endMinute: 480 }, dailyCap: 6 });
    const wrong = await call('PUT', '/v1/notifications/preferences', creator, { ...late, dailyCap: 0 });
    expect(wrong.statusCode).toBe(400);
    expect(ErrorBodySchema.parse(wrong.json()).error.code).toBe('request_invalid');
  });

  it('keeps her sorts on until she turns one off, for herself only (ADR 0150 § 16 ter)', async () => {
    const read = async () =>
      NotificationKindsSchema.parse((await call('GET', '/v1/notifications/kinds', creator)).json());
    const allOn = { agency_request: true, week_to_validate: true, earnings: true, lives: true };
    expect(await read()).toEqual(allOn);
    const noLives = { ...allOn, lives: false };
    expect((await call('PUT', '/v1/notifications/kinds', creator, noLives)).statusCode).toBe(200);
    expect(await read()).toEqual(noLives);
    // Replayed: the same choices, no new row.
    expect((await call('PUT', '/v1/notifications/kinds', creator, noLives)).statusCode).toBe(200);
    const rows = await test.admin.db
      .select()
      .from(schema.notificationKindPreferences)
      .where(eq(schema.notificationKindPreferences.userId, creatorId));
    expect(rows).toHaveLength(4);
    // A sort she does not have, or one missing: refused.
    const extra = await call('PUT', '/v1/notifications/kinds', creator, { ...noLives, shifts: true });
    expect(extra.statusCode).toBe(400);
    const missing = { agency_request: true, week_to_validate: true, earnings: true };
    expect((await call('PUT', '/v1/notifications/kinds', creator, missing)).statusCode).toBe(400);
    // The agency never reads nor sets them.
    expect((await call('GET', '/v1/notifications/kinds', owner)).statusCode).toBe(403);
    expect((await call('PUT', '/v1/notifications/kinds', owner, allOn)).statusCode).toBe(403);
    expect((await call('PUT', '/v1/notifications/kinds', creator, allOn)).statusCode).toBe(200);
  });

  describe('notify (once, quiet hours, cap, bursts)', () => {
    const PARIS = 'Europe/Paris';
    // Only what reaches this phone: the account has the earlier test's device too.
    const sent: { body: Buffer }[] = [];
    let phone: ReturnType<typeof device>;
    let notify: NonNullable<App['modules']['notifications']['notify']>;
    let recap: NonNullable<App['modules']['notifications']['recap']>;
    const ask = (reason: NotificationReason, objectKey: string, at: string) =>
      notify(
        {
          userId: creatorId,
          reason,
          objectKey,
          timeZone: PARIS,
          message: { title: objectKey, url: '/agenda' },
        },
        new Date(at),
      );

    beforeAll(async () => {
      phone = device('https://fcm.googleapis.com/fcm/send/creator-notify');
      await call('PUT', '/v1/notifications/subscriptions', creator, phone.subscription);
      // Back to the defaults the earlier test changed: 22 h – 8 h, 6 a day.
      await call('PUT', '/v1/notifications/preferences', creator, {
        quietHours: { startMinute: 1320, endMinute: 480 },
        dailyCap: 6,
      });
      const { notify: n, recap: r } = app.modules.notifications;
      if (n === null || r === null) throw new Error('push is off');
      notify = n;
      recap = r;
    });

    beforeEach(() => {
      sent.length = 0;
      vi.stubGlobal(
        'fetch',
        vi.fn((url: string, init: { body: Buffer }) => {
          if (url === phone.subscription.endpoint) sent.push({ body: init.body });
          return Promise.resolve(new Response(null, { status: 201 }));
        }),
      );
    });

    it('rings once for an object, even replayed', async () => {
      expect(await ask('reminder', 'task-1', '2026-11-03T11:00:00Z')).toBe('rang');
      expect(await ask('reminder', 'task-1', '2026-11-03T11:00:05Z')).toBe('duplicate');
      expect(sent).toHaveLength(1);
      expect(open(sent[0]?.body ?? Buffer.alloc(0), phone)).toMatchObject({
        title: 'task-1',
        url: '/agenda',
      });
    });

    it('tells a paid order once, though its cam moves to this evening and its reason with it', async () => {
      expect(await ask('creator_now', 'order_paid:moved', '2026-11-03T11:10:00Z')).toBe('rang');
      expect(await ask('creator_tonight', 'order_paid:moved', '2026-11-03T11:15:00Z')).toBe('duplicate');
      // Told before the amendment, under the older reason.
      expect(await ask('decision', 'order_paid:older', '2026-11-03T11:20:00Z')).toBe('rang');
      expect(await ask('creator_now', 'order_paid:older', '2026-11-03T11:25:00Z')).toBe('duplicate');
      expect(sent).toHaveLength(2);
    });

    it('holds in the quiet hours, rings the start of one’s own shift, and recaps once at their end', async () => {
      // 23 h and 23 h 30 in Paris (UTC+1 in November), quiet 22 h – 8 h by default.
      expect(await ask('team', 'announce-1', '2026-11-03T22:00:00Z')).toBe('held');
      expect(await ask('routine', 'routine-1', '2026-11-03T22:30:00Z')).toBe('held');
      expect(await ask('own_shift_start', 'shift-1', '2026-11-03T22:45:00Z')).toBe('rang');
      expect(sent).toHaveLength(1);
      const jobs = await test.admin.db.execute(
        sql`select run_at from graphile_worker.jobs where key = ${`notifications.recap:${creatorId}`}`,
      );
      expect(jobs.rows).toHaveLength(1);
      expect(new Date(String(jobs.rows[0]?.['run_at'])).toISOString()).toBe('2026-11-04T07:00:00.000Z');

      expect(await recap(creatorId, new Date('2026-11-04T07:00:00Z'))).toBe(2);
      expect(open(sent[1]?.body ?? Buffer.alloc(0), phone)).toMatchObject({
        title: 'Pendant tes heures calmes',
        body: '2 notifications t’attendent dans Impera.',
        url: '/notifications',
      });
      expect(await recap(creatorId, new Date('2026-11-04T07:01:00Z'))).toBe(0);
      expect(sent).toHaveLength(2);
    });

    it('stays silent past the daily cap, in the account’s day, never for a sale', async () => {
      const capped = { quietHours: { startMinute: 1320, endMinute: 480 }, dailyCap: 2 };
      expect((await call('PUT', '/v1/notifications/preferences', creator, capped)).statusCode).toBe(200);
      // 5 November in Paris; the reminder of the 3rd (first test) is another day.
      expect(await ask('reminder', 'task-2', '2026-11-05T09:00:00Z')).toBe('rang');
      expect(await ask('streak', 'streak-1', '2026-11-05T10:00:00Z')).toBe('rang');
      expect(await ask('reminder', 'task-3', '2026-11-05T11:00:00Z')).toBe('silent');
      expect(await ask('sale', 'sale-0', '2026-11-05T11:05:00Z')).toBe('rang');
      // 00 h 30 on the 6th in Paris is a new day, but in the quiet hours.
      expect(await ask('reminder', 'task-4', '2026-11-05T23:30:00Z')).toBe('held');
      expect(sent).toHaveLength(3);
    });

    it('rings the first sale of the day, then updates its banner without a sound', async () => {
      const sale = (objectKey: string, at: string, bigSale = false) =>
        notify(
          {
            userId: creatorId,
            reason: 'sale',
            objectKey,
            timeZone: PARIS,
            message: { title: objectKey, body: '4 €', url: '/ventes', tag: 'sales:2026-11-06' },
            grouped: { title: '2 ventes aujourd’hui', body: '9 €' },
            bigSale,
          },
          new Date(at),
        );
      // What the tests before left for the recap.
      await recap(creatorId, new Date('2026-11-06T07:00:00Z'));
      sent.length = 0;
      // Kept for the night, it takes nothing from the first ring of the day.
      expect(await sale('sale-night', '2026-11-06T05:00:00Z')).toBe('held');
      expect(await recap(creatorId, new Date('2026-11-06T07:00:00Z'))).toBe(0);
      expect(sent).toHaveLength(0);
      expect(await sale('sale-1', '2026-11-06T12:00:00Z')).toBe('rang');
      expect(await sale('sale-2', '2026-11-06T15:00:00Z')).toBe('grouped');
      expect(open(sent[1]?.body ?? Buffer.alloc(0), phone)).toEqual({
        title: '2 ventes aujourd’hui',
        body: '9 €',
        url: '/ventes',
        tag: 'sales:2026-11-06',
        silent: true,
      });
      expect(await sale('sale-3', '2026-11-06T16:00:00Z', true)).toBe('rang');

      const choose = (sales: string) =>
        call('PUT', '/v1/notifications/choices', creator, {
          sales,
          bigSaleMinor: null,
          discreet: true,
          camReminderMinutes: null,
        });
      expect((await choose('none')).statusCode).toBe(200);
      expect(await sale('sale-4', '2026-11-06T17:00:00Z', true)).toBe('silent');
      expect((await choose('first')).statusCode).toBe(200);
      expect(await sale('sale-5', '2026-11-06T17:05:00Z', true)).toBe('rang');
      // Discreet: neither an amount nor a word of the trade leaves the server, nor is kept.
      expect(open(sent[3]?.body ?? Buffer.alloc(0), phone)).toEqual({
        title: 'Du nouveau pour toi',
        body: 'À voir dans Impera',
        url: '/ventes',
        tag: 'sales:2026-11-06',
      });
      const [kept] = await test.admin.db
        .select()
        .from(schema.notificationDeliveries)
        .where(eq(schema.notificationDeliveries.objectKey, 'sale-5'));
      expect(kept).toMatchObject({ title: 'Du nouveau pour toi', body: 'À voir dans Impera' });
      await test.admin.db.delete(schema.notificationChoices);
    });

    it('pauses everything but her appointments, until the hour she said', async () => {
      const inTwoHours = new Date(Date.now() + 2 * 3_600_000);
      const pause = (until: string | null, headers = creator) =>
        call('PUT', '/v1/notifications/pause', headers, { until });
      expect((await pause(inTwoHours.toISOString())).json()).toEqual({
        sales: 'first',
        bigSaleMinor: null,
        discreet: false,
        camReminderMinutes: null,
        pausedUntil: inTwoHours.toISOString(),
      });
      const now = new Date().toISOString();
      expect(await ask('reminder', 'paused-1', now)).toBe('silent');
      expect(await ask('own_cam_start', 'paused-cam', now)).toBe('rang');
      expect((await pause(null)).json()).toMatchObject({ pausedUntil: null });
      // Over already, or longer than two days: refused.
      expect((await pause('2026-01-01T00:00:00.000Z')).statusCode).toBe(422);
      expect((await pause(new Date(Date.now() + 72 * 3_600_000).toISOString())).statusCode).toBe(422);
      expect((await pause(null, owner)).statusCode).toBe(403);
      expect((await call('GET', '/v1/notifications/choices', owner)).statusCode).toBe(403);
      await test.admin.db.delete(schema.notificationChoices);
    });

    it('counts on her icon what she has not read, once she opened her list', async () => {
      const off = { quietHours: { startMinute: 0, endMinute: 0 }, dailyCap: 30 };
      await call('PUT', '/v1/notifications/preferences', creator, off);
      const badge = () => PushMessageSchema.parse(open(sent.at(-1)?.body ?? Buffer.alloc(0), phone)).badge;
      const soon = (ms: number) => new Date(Date.now() + ms).toISOString();
      await ask('reminder', 'badge-0', soon(0));
      expect(badge()).toBeUndefined();
      expect((await call('PUT', '/v1/notifications/inbox/seen', creator)).statusCode).toBe(204);
      await ask('reminder', 'badge-1', soon(1_000));
      expect(badge()).toBe(1);
      // A sale is good news, not something to read.
      await ask('sale', 'badge-sale', soon(2_000));
      expect(badge()).toBe(1);
      await ask('reminder', 'badge-2', soon(3_000));
      expect(badge()).toBe(2);
      expect((await call('PUT', '/v1/notifications/inbox/seen', owner)).statusCode).toBe(403);
      await test.admin.db.delete(schema.notificationChoices);
      // Today's rings count in the cap of the tests after.
      await test.admin.db.delete(schema.notificationDeliveries);
    });

    it('keeps a sort she turned off silent, and rings it again once she turns it back on', async () => {
      const earnings = (objectKey: string, at: string) =>
        notify(
          {
            userId: creatorId,
            reason: 'sale',
            objectKey,
            timeZone: PARIS,
            message: { title: objectKey, url: '/' },
            kind: 'earnings',
          },
          new Date(at),
        );
      const allOn = { agency_request: true, week_to_validate: true, earnings: true, lives: true };
      await call('PUT', '/v1/notifications/kinds', creator, { ...allOn, earnings: false });
      expect(await earnings('sale-off', '2026-11-07T12:00:00Z')).toBe('silent');
      // Not even at night: nothing waits for the recap.
      expect(await earnings('sale-off-night', '2026-11-07T23:00:00Z')).toBe('silent');
      expect(sent).toHaveLength(0);
      await call('PUT', '/v1/notifications/kinds', creator, allOn);
      expect(await earnings('sale-on', '2026-11-08T12:00:00Z')).toBe('rang');
      expect(sent).toHaveLength(1);
    });

    it('lists the account’s own notifications of the last days, rung or kept quiet (trou 9 du 21/11)', async () => {
      // No quiet hours, one a day: the second reminder of today stays in the app without ringing.
      const oneADay = { quietHours: { startMinute: 0, endMinute: 0 }, dailyCap: 1 };
      expect((await call('PUT', '/v1/notifications/preferences', creator, oneADay)).statusCode).toBe(200);
      const now = new Date().toISOString();
      expect(await ask('reminder', 'inbox-rung', now)).toBe('rang');
      expect(await ask('reminder', 'inbox-kept', now)).toBe('silent');
      await notify(
        {
          userId: ownerId,
          reason: 'team',
          objectKey: 'inbox-owner',
          timeZone: PARIS,
          message: { title: 'inbox-owner', url: '/' },
        },
        new Date(now),
      );

      const response = await call('GET', '/v1/notifications/inbox', creator);
      expect(response.statusCode).toBe(200);
      const { items } = NotificationInboxSchema.parse(response.json());
      const mine = items.filter((item) => item.title.startsWith('inbox-'));
      expect(mine.map((item) => [item.title, item.quiet, item.url])).toEqual(
        expect.arrayContaining([
          ['inbox-rung', false, '/agenda'],
          ['inbox-kept', true, '/agenda'],
        ]),
      );
      // Each account reads only its own (RLS own_rows), and nothing older than the window (the 3–6 November tests).
      expect(items.some((item) => item.title === 'inbox-owner')).toBe(false);
      expect(items.every((item) => Date.now() - Date.parse(item.at) <= 7 * 24 * 3600 * 1000)).toBe(true);
      const ownerInbox = NotificationInboxSchema.parse(
        (await call('GET', '/v1/notifications/inbox', owner)).json(),
      );
      expect(ownerInbox.items.map((item) => item.title)).toContain('inbox-owner');
      expect((await call('GET', '/v1/notifications/inbox')).statusCode).toBe(401);
    });
  });
});
