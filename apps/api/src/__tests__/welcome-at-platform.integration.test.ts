import { randomUUID } from 'node:crypto';

import {
  CreatorIdSchema,
  FanArrivalSchema,
  newId,
  PlatformAccountIdSchema,
  TeamMemberIdSchema,
  WelcomeAnswerSchema,
  WelcomeAtPlatformSchema,
  WelcomeMediaSchema,
  type WelcomeAtPlatform,
  type WelcomeGesture,
} from '@impera/contracts';
import { eq, schema, sql, withCreatorAccount, withTenantMember } from '@impera/db';
import { createTestDb, type TestDb } from '@impera/db/testing';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { z } from 'zod';

import { createOwner } from '../auth';
import { createApp, type App } from '../composition-root';
import { createLogger } from '../logger';
import { revealSalesFeed } from '../modules/connectors';
import { createFanArrivalModule } from '../modules/fan-arrival';
import { buildServer, type Server } from '../server';

import { createFakeCrm, FAKE_CRM_BASE_URL, FAKE_CRM_KEY, type FakeCrm } from './fake-reveal/crm';
import { testConfig } from './support/config';
import { DASHBOARD_ORIGIN, signIn } from './support/sign-in';

const PASSWORD = 'correct horse battery';
const MODEL = 'model_test_01';
type Who = 'owner' | 'manager' | 'stranger' | 'chatter' | 'nora';

/**
 * Her welcome put in the platform from Impera (ADR 0214), through the real routes, tables and adapter, on FakeReveal:
 * in place only once read there, never over a change made there, and a lost answer read again. Nothing is ever written
 * at the real one. Invented texts, delays and media only (ADR 0010).
 */
describe('her welcome put in the platform with the key', () => {
  let test: TestDb;
  let app: App;
  let server: Server;
  let off: { readonly app: App; readonly server: Server };
  let crm: FakeCrm;
  const nora = newId(CreatorIdSchema);
  const account = newId(PlatformAccountIdSchema);
  const cookies = new Map<Who, string>();
  const ids = new Map<Who, string>();

  const send = (
    who: Who,
    method: 'GET' | 'POST' | 'PUT',
    url: string,
    payload?: object,
    to: Server = server,
  ) =>
    to.inject({
      method,
      url: `/v1${url}`,
      headers: { cookie: cookies.get(who) ?? '', origin: DASHBOARD_ORIGIN },
      ...(payload === undefined ? {} : { payload }),
    });
  const PATH = `/creators/${nora}/arrival`;
  const view = async (who: Who = 'owner'): Promise<WelcomeAtPlatform> => {
    const response = await send(who, 'GET', `${PATH}/welcome`);
    expect(response.statusCode, response.body).toBe(200);
    return WelcomeAtPlatformSchema.parse(response.json());
  };
  /** Written and kept, not in the platform yet; `null` takes the message out. */
  const write = async (slot: string, text: string | null, more: object = {}) => {
    const response = await send('manager', 'POST', `${PATH}/texts`, {
      id: randomUUID(),
      slot,
      texts: text === null ? [] : [text],
      media: 'none',
      mediaSeconds: null,
      delaySeconds: text === null ? null : 60,
      pasted: false,
      ...more,
    });
    expect(response.statusCode, response.body).toBe(201);
  };
  const targetOf = (gesture: WelcomeGesture, seen: WelcomeAtPlatform) =>
    gesture === 'put'
      ? seen.next
      : gesture === 'restore'
        ? seen.told
        : gesture === 'keep'
          ? (seen.current ?? [])
          : gesture === 'before'
            ? (seen.before?.steps ?? [])
            : [];
  const bodyOf = (gesture: WelcomeGesture, seen: WelcomeAtPlatform, id: string = randomUUID()) => ({
    id,
    gesture,
    current: seen.current ?? [],
    target: targetOf(gesture, seen),
  });
  const ask = async (gesture: WelcomeGesture, seen?: WelcomeAtPlatform, id?: string) => {
    const response = await send(
      'owner',
      'POST',
      `${PATH}/welcome`,
      bodyOf(gesture, seen ?? (await view()), id),
    );
    expect(response.statusCode, response.body).toBe(200);
    return WelcomeAnswerSchema.parse(response.json());
  };
  const there = () => crm.welcome.chain(MODEL).map((step) => step.content);
  const textsOf = (steps: WelcomeAtPlatform['next'] | null | undefined) => steps?.map((step) => step.text);
  const puts = () => crm.welcome.written.length;

  beforeAll(async () => {
    test = await createTestDb(inject('pgSuperuserUrl'));
    crm = createFakeCrm();
    const make = async (writes: 'on' | 'off') => {
      const config = testConfig({
        DATABASE_URL: test.appUrl,
        DATABASE_SERVICE_URL: test.serviceUrl,
        CREDENTIALS_ENCRYPTION_KEYS: `v1:${Buffer.alloc(32, 9).toString('base64')}`,
        REVEAL_WELCOME_WRITES: writes,
      });
      const logger = createLogger(config);
      const made = await createApp(config, logger, {
        salesFeeds: { reveal: revealSalesFeed(crm.fetch, FAKE_CRM_BASE_URL) },
      });
      return {
        app: made,
        server: await buildServer({ config, logger, routes: made.routes, readiness: made.readiness }),
      };
    };
    ({ app, server } = await make('on'));
    off = await make('off');
    await test.admin.db
      .insert(schema.creators)
      .values({ id: nora, nameKey: 'nora', displayName: 'Nora', timezone: 'Europe/Paris' });
    await test.admin.db
      .insert(schema.platformAccounts)
      .values({ id: account, creatorId: nora, platform: 'reveal', handle: 'compte_test' });
    for (const who of ['owner', 'manager', 'stranger', 'chatter', 'nora'] as const) {
      const email = `${who}@example.test`;
      const { userId } = await createOwner(app.auth, app.db.db, { email, name: who, password: PASSWORD });
      ids.set(who, userId);
      if (who !== 'owner') {
        await test.admin.db
          .update(schema.user)
          .set({
            role: who === 'nora' ? 'creator' : 'operator',
            creatorIds: who === 'stranger' ? [] : [nora],
          })
          .where(eq(schema.user.id, userId));
        if (who !== 'nora')
          await test.admin.db.insert(schema.teamMembers).values({
            id: newId(TeamMemberIdSchema),
            userId,
            teamRole: who === 'chatter' ? 'chatter' : 'manager',
            firstName: 'Prénom',
            lastName: 'Inventé',
            displayName: `Membre ${who}`,
            country: 'BJ',
            timeZone: 'Africa/Porto-Novo',
            joinedOn: '2026-10-01',
          });
      }
      cookies.set(who, await signIn(server, email, PASSWORD));
    }
    for (const [ref, kind, seconds] of [
      ['clip_libre', 'video', 12],
      ['photo_vendue', 'image', null],
    ] as const)
      await test.admin.db.insert(schema.mediaPlatformRefs).values({
        id: newId(z.uuid()),
        creatorId: nora,
        platform: 'reveal',
        platformAccountId: account,
        platformMediaId: ref,
        kind,
        durationSeconds: seconds,
        folderPosition: 0,
        platformCreatedAt: new Date('2026-11-01T20:00:00Z'),
        lastSyncedAt: new Date('2026-11-01T20:00:00Z'),
      });
    // In a script in preparation: it is for sale.
    await test.admin.db.execute(sql`
      insert into prepared_scripts (id, creator_id, platform_account_id, content, created_by, updated_by)
      values (${newId(z.uuid())}, ${nora}, ${account},
        ${JSON.stringify({ steps: [{ branches: [{ media: [{ ref: 'photo_vendue' }] }] }] })}::jsonb,
        ${ids.get('owner')}, ${ids.get('owner')})`);
  }, 120_000);

  afterAll(async () => {
    await server.close();
    await app.shutdown();
    await off.server.close();
    await off.app.shutdown();
    await crm.app.close();
    await test.close();
  });

  it('neither reads nor writes there while the server’s switch is off', async () => {
    const response = await send('owner', 'GET', `${PATH}/welcome`, undefined, off.server);
    const seen = WelcomeAtPlatformSchema.parse(response.json());
    expect(seen).toMatchObject({ access: 'off', current: null });
    const asked = await send('owner', 'POST', `${PATH}/welcome`, bodyOf('cut', seen), off.server);
    expect(asked.statusCode).toBe(409);
    expect(crm.calls).toEqual([]);
  });

  it('says what is missing: her account tied to no model, no key, then an access the key lacks', async () => {
    expect((await view()).access).toBe('not_linked');
    await test.admin.db.insert(schema.salesFeedModels).values({
      platform: 'reveal',
      platformModelId: MODEL,
      platformAccountId: account,
      creatorId: nora,
    });
    expect((await view()).access).toBe('no_access');
    const saved = await send('owner', 'PUT', '/settings/sales-feeds/reveal/key', { key: FAKE_CRM_KEY });
    expect(saved.statusCode).toBe(200);
    crm.withhold('welcome:manage');
    expect((await view()).access).toBe('no_access');
    expect((await ask('cut')).outcome).toBe('later');
    crm.restore();
    expect(await view()).toMatchObject({ access: 'ready', current: [], next: [], before: null, cut: false });
    expect(puts()).toBe(0);
  });

  it('learns the chain the platform already sends, without a trial, and gives it to the poll', async () => {
    crm.welcome.set(MODEL, [
      { content: 'Bienvenue toi', delaySeconds: 90 },
      { content: 'Tu es encore là ?', delaySeconds: 600 },
    ]);
    const seen = await view('manager');
    expect(seen).toMatchObject({ mayPut: false, changedThere: false, problems: [], checking: false });
    expect(textsOf(seen.told)).toEqual(['Bienvenue toi', 'Tu es encore là ?']);
    const page = FanArrivalSchema.parse((await send('owner', 'GET', PATH)).json());
    expect(page.trial).toBeNull();
    expect(puts()).toBe(0);
    const module = createFanArrivalModule({ db: app.db.db, requireRole: () => () => Promise.resolve() });
    expect(await module.reads.welcomeTexts(nora)).toEqual(['Bienvenue toi', 'Tu es encore là ?']);
  });

  it('puts what was written in one gesture, in place only once read there, and dates it', async () => {
    await write('welcome_2', 'Je devine ce que tu cherches ?', { delaySeconds: 900 });
    await write('welcome_3', 'Je te laisse tranquille', {
      delaySeconds: 1200,
      media: 'video',
      mediaSeconds: 12,
      mediaRefs: ['clip_libre'],
    });
    const before = await view();
    expect(textsOf(before.current)).toEqual(['Bienvenue toi', 'Tu es encore là ?']);
    expect(textsOf(before.next)).toEqual([
      'Bienvenue toi',
      'Je devine ce que tu cherches ?',
      'Je te laisse tranquille',
    ]);
    const id = randomUUID();
    const done = await ask('put', before, id);
    expect(done.outcome).toBe('done');
    expect(done.welcome).toMatchObject({ changedThere: false, checking: false });
    expect(done.welcome.since).not.toBeNull();
    expect(textsOf(done.welcome.before?.steps)).toEqual(['Bienvenue toi', 'Tu es encore là ?']);
    expect(crm.welcome.chain(MODEL)[2]).toEqual({
      content: 'Je te laisse tranquille',
      mediaIds: ['clip_libre'],
      delaySeconds: 1200,
    });
    const page = FanArrivalSchema.parse((await send('owner', 'GET', PATH)).json());
    expect(page.trial).not.toBeNull();
    expect(page.slots.every((slot) => slot.toPaste === null)).toBe(true);
    // Sent to every new subscriber from now on: never sold after (ADR 0145 § 2).
    const [clip] = await test.admin.db
      .select()
      .from(schema.mediaPlatformRefs)
      .where(eq(schema.mediaPlatformRefs.platformMediaId, 'clip_libre'));
    expect(clip?.sentForFreeAt).not.toBeNull();
    // The same gesture again writes nothing more.
    const written = puts();
    expect((await ask('put', before, id)).outcome).toBe('done');
    expect(puts()).toBe(written);
  });

  it('writes nothing when the page was read before a change, there or here', async () => {
    const seen = await view();
    const written = puts();
    crm.welcome.set(MODEL, [{ content: 'Écrit là-bas', delaySeconds: 60 }]);
    expect((await ask('cut', seen)).outcome).toBe('moved');
    const changed = await view();
    expect(changed.changedThere).toBe(true);
    await write('welcome_1', 'Un nouveau texte');
    expect((await ask('put', changed)).outcome).toBe('moved');
    expect(puts()).toBe(written);
    expect(there()).toEqual(['Écrit là-bas']);
  });

  it('puts ours back over a change made there, or keeps theirs, on one choice', async () => {
    const back = await ask('restore');
    expect(back.outcome).toBe('done');
    expect(there()).toEqual(['Bienvenue toi', 'Je devine ce que tu cherches ?', 'Je te laisse tranquille']);
    // What was being written stays to be put.
    expect(textsOf(back.welcome.next)?.[0]).toBe('Un nouveau texte');

    crm.welcome.set(MODEL, [{ content: 'Écrit là-bas', delaySeconds: 60 }]);
    const written = puts();
    const kept = await ask('keep');
    expect(kept.outcome).toBe('done');
    expect(kept.welcome.changedThere).toBe(false);
    expect(textsOf(kept.welcome.told)).toEqual(['Écrit là-bas']);
    expect(puts()).toBe(written);
  });

  it('says the platform refuses a text, changes nothing, and forgets it once corrected', async () => {
    await write('welcome_1', 'Viens sur https://exemple.test');
    const refused = await ask('put');
    expect(refused.outcome).toBe('refused');
    expect(refused.welcome).toMatchObject({ refusal: 'text', checking: false });
    expect(there()).toEqual(['Écrit là-bas']);
    await write('welcome_1', 'Viens me parler');
    expect((await view()).refusal).toBeNull();
  });

  it('refuses here a media for sale or gone, and never offers one for sale', async () => {
    const offered = WelcomeMediaSchema.parse((await send('owner', 'GET', `${PATH}/media`)).json());
    expect(offered.media.map((one) => [one.ref, one.kind])).toEqual([['clip_libre', 'video']]);
    const written = puts();
    for (const [ref, reason] of [
      ['photo_vendue', 'media_for_sale'],
      ['jamais_vue', 'media_gone'],
    ] as const) {
      await write('welcome_1', 'Viens me parler', { media: 'photo', mediaRefs: [ref] });
      const blocked = await ask('put');
      expect(blocked.outcome).toBe('blocked');
      expect(blocked.welcome.problems).toEqual([{ slot: 'welcome_1', reason }]);
    }
    expect(puts()).toBe(written);
  });

  it('reads again after a lost answer instead of asking twice', async () => {
    await write('welcome_1', 'Viens me parler');
    crm.welcome.nextWrite('lost');
    expect((await ask('put')).outcome).toBe('done');
    expect(there()).toEqual(['Viens me parler']);

    await write('welcome_1', 'Tu dors ?');
    const seen = await view();
    crm.welcome.nextWrite('dropped');
    const lost = await ask('put', seen);
    expect(lost.outcome).toBe('checking');
    expect(lost.welcome).toMatchObject({ checking: true, changedThere: false });
    expect((await ask('put', seen)).outcome).toBe('busy');
    // A minute later the platform still sends the one before: it was not done, and can be asked again.
    await test.admin.db.execute(sql`update welcome_writes set asked_at = asked_at - interval '2 minutes'
      where outcome is null`);
    const known = await view('manager');
    expect(known).toMatchObject({ checking: false, refusal: null });
    expect(textsOf(known.next)).toEqual(['Tu dors ?']);
    expect((await ask('put')).outcome).toBe('done');
    expect(there()).toEqual(['Tu dors ?']);
  });

  it('says the platform is silent, with what was last read there, and never writes blind', async () => {
    const written = puts();
    crm.welcome.breakReads(1, 'odd');
    const silent = await view();
    expect(silent.access).toBe('silent');
    expect(textsOf(silent.current)).toEqual(['Tu dors ?']);
    crm.welcome.breakReads(1, 'silent');
    expect(
      WelcomeAnswerSchema.parse(
        (await send('owner', 'POST', `${PATH}/welcome`, bodyOf('cut', silent))).json(),
      ).outcome,
    ).toBe('later');
    expect(puts()).toBe(written);
  });

  it('stops the welcome keeping the texts as drafts, puts it back, and comes back to the one before', async () => {
    const cut = await ask('cut');
    expect(cut.outcome).toBe('done');
    expect(cut.welcome.cut).toBe(true);
    expect(there()).toEqual([]);
    expect(textsOf(cut.welcome.next)).toEqual(['Tu dors ?']);
    expect(FanArrivalSchema.parse((await send('owner', 'GET', PATH)).json()).trial).toBeNull();
    expect((await ask('put')).welcome.cut).toBe(false);

    await write('welcome_2', 'Alors ?', { delaySeconds: 300 });
    expect((await ask('put')).outcome).toBe('done');
    const back = await ask('before');
    expect(back.outcome).toBe('done');
    expect(there()).toEqual(['Tu dors ?']);
    expect(textsOf(back.welcome.next)).toEqual(['Tu dors ?', 'Alors ?']);
  });

  it('is the owner’s alone to write, and closed to her account and to a chatter', async () => {
    const seen = await view();
    expect((await send('manager', 'POST', `${PATH}/welcome`, bodyOf('cut', seen))).statusCode).toBe(403);
    for (const who of ['stranger', 'chatter', 'nora'] as const) {
      expect((await send(who, 'GET', `${PATH}/welcome`)).statusCode).toBe(403);
      expect((await send(who, 'GET', `${PATH}/media`)).statusCode).toBe(403);
      expect((await send(who, 'POST', `${PATH}/welcome`, bodyOf('cut', seen))).statusCode).toBe(403);
    }
    // The base refuses it too, whatever the code would do.
    const row = (who: Who) => ({
      id: randomUUID(),
      creatorId: nora,
      platformAccountId: account,
      gesture: 'cut' as const,
      before: [],
      steps: [],
      askedBy: ids.get(who) ?? '',
      askedAt: new Date(),
    });
    await expect(
      withTenantMember(app.db.db, nora, ids.get('manager') ?? '', (tx) =>
        tx.insert(schema.welcomeWrites).values(row('manager')),
      ),
    ).rejects.toThrow();
    const hers = await withCreatorAccount(app.db.db, ids.get('nora') ?? '', (tx) =>
      Promise.all([tx.select().from(schema.welcomeWrites), tx.select().from(schema.welcomeReads)]),
    );
    expect(hers).toEqual([[], []]);
  });
});
