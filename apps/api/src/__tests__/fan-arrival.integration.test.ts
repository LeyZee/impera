import { randomUUID } from 'node:crypto';

import {
  ConversationIdSchema,
  CreatorIdSchema,
  FanArrivalSchema,
  FanIdSchema,
  HerArrivalSchema,
  MessageIdSchema,
  newId,
  PlatformAccountIdSchema,
  TeamMemberIdSchema,
  type CreatorId,
  type MessageOrigin,
  type PlatformAccountId,
} from '@impera/contracts';
import { eq, schema, withCreatorAccount, withTenantMember } from '@impera/db';
import { createTestDb, type TestDb } from '@impera/db/testing';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';

import { createOwner } from '../auth';
import { createApp, type App } from '../composition-root';
import { createLogger } from '../logger';
import { createFanArrivalModule } from '../modules/fan-arrival';
import { addDays, calendarDayIn } from '../modules/scheduling/pure';
import { buildServer, type Server } from '../server';

import { testConfig } from './support/config';
import { DASHBOARD_ORIGIN, signIn } from './support/sign-in';

const PASSWORD = 'correct horse battery';
const PARIS = 'Europe/Paris';
type Who = 'owner' | 'manager' | 'stranger' | 'chatter' | 'nora';

/**
 * A new subscriber's way in (Charles, 24/12/2026): who writes back, the texts the agency says it pasted, and who may
 * read or write them. Invented people, texts and figures only (ADR 0010).
 */
describe('a new subscriber’s arrival: the share who write, and her texts', () => {
  let test: TestDb;
  let app: App;
  let server: Server;
  const nora: CreatorId = newId(CreatorIdSchema);
  const account: PlatformAccountId = newId(PlatformAccountIdSchema);
  const cookies = new Map<Who, string>();
  const ids = new Map<Who, string>();
  const today = calendarDayIn(new Date(), PARIS);
  /** Noon UTC, `days` days ago: the same day in Paris all year. */
  const noon = (days: number, hours = 0) =>
    new Date(Date.parse(`${addDays(today, -days)}T12:00:00Z`) + hours * 3_600_000);

  const call = (method: 'GET' | 'POST', who: Who, body?: object) =>
    server.inject({
      method,
      url: `/v1/creators/${nora}/arrival${body === undefined ? '' : '/texts'}`,
      headers: { cookie: cookies.get(who) ?? '', origin: DASHBOARD_ORIGIN },
      ...(body === undefined ? {} : { payload: body }),
    });
  const read = async (who: Who = 'owner') => FanArrivalSchema.parse((await call('GET', who)).json());
  const text = (more: object) => ({
    id: randomUUID(),
    slot: 'welcome_1',
    texts: ['Bienvenue toi'],
    media: 'none',
    mediaSeconds: null,
    delaySeconds: 60,
    pasted: true,
    ...more,
  });

  async function person(who: Exclude<Who, 'owner'>, teamRole: 'manager' | 'chatter' | null, hers: boolean) {
    const email = `${who}@example.test`;
    const { userId } = await createOwner(app.auth, app.db.db, { email, name: who, password: PASSWORD });
    await test.admin.db
      .update(schema.user)
      .set({ role: teamRole === null ? 'creator' : 'operator', creatorIds: hers ? [nora] : [] })
      .where(eq(schema.user.id, userId));
    if (teamRole !== null)
      await test.admin.db.insert(schema.teamMembers).values({
        id: newId(TeamMemberIdSchema),
        userId,
        teamRole,
        firstName: 'Prénom',
        lastName: 'Inventé',
        displayName: `Membre ${who}`,
        country: 'BJ',
        timeZone: 'Africa/Porto-Novo',
        joinedOn: '2026-01-01',
      });
    ids.set(who, userId);
    cookies.set(who, await signIn(server, email, PASSWORD));
  }

  let fans = 0;
  async function fan(
    messages: readonly (readonly ['in' | 'out', Date, MessageOrigin?])[],
    more: Partial<typeof schema.fans.$inferInsert> = {},
  ): Promise<string> {
    fans += 1;
    const fanId = newId(FanIdSchema);
    const conversationId = newId(ConversationIdSchema);
    const platformFanId = `fan_test_${String(fans)}`;
    await test.admin.db.insert(schema.fans).values({
      id: fanId,
      creatorId: nora,
      platformAccountId: account,
      platformFanId,
      displayName: 'Fan inventé',
      ...more,
    });
    await test.admin.db.insert(schema.conversations).values({
      id: conversationId,
      creatorId: nora,
      platformAccountId: account,
      fanId,
      platformConversationId: `conv_${platformFanId}`,
    });
    await test.admin.db.insert(schema.messages).values(
      messages.map(([side, at, origin], index) => ({
        id: newId(MessageIdSchema),
        creatorId: nora,
        platformAccountId: account,
        conversationId,
        platformMessageId: `${platformFanId}_${String(index)}`,
        direction: side === 'in' ? ('inbound' as const) : ('outbound' as const),
        author: side === 'in' ? ('fan' as const) : ('human' as const),
        text: 'coucou',
        origin: origin ?? null,
        platformCreatedAt: at,
      })),
    );
    return platformFanId;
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
    await test.admin.db
      .insert(schema.creators)
      .values({ id: nora, nameKey: nora, displayName: 'Nora', timezone: PARIS });
    await test.admin.db.insert(schema.platformAccounts).values({
      id: account,
      creatorId: nora,
      platform: 'reveal',
      handle: 'creatrice_test',
      firstPollAt: noon(30),
    });
    const { userId } = await createOwner(app.auth, app.db.db, {
      email: 'owner@example.test',
      name: 'Owner',
      password: PASSWORD,
    });
    ids.set('owner', userId);
    cookies.set('owner', await signIn(server, 'owner@example.test', PASSWORD));
    await person('manager', 'manager', true);
    await person('stranger', 'manager', false);
    await person('chatter', 'chatter', true);
    await person('nora', null, true);
  });

  afterAll(async () => {
    await server.close();
    await app.shutdown();
    await test.close();
  });

  it('counts the last complete days: who wrote, who only tapped an opener, who is answered, who is no newcomer', async () => {
    await fan([
      ['out', noon(6), 'welcome'],
      ['in', noon(6, 1)],
    ]);
    await fan([
      ['out', noon(6), 'welcome'],
      ['out', noon(6, 4), 'welcome'],
      ['in', noon(6, 5)],
    ]);
    await fan([
      ['out', noon(5), 'welcome'],
      ['in', noon(5, 49)],
    ]);
    await fan([
      ['in', noon(5), 'hook'],
      ['out', noon(5, 1)],
    ]);
    await fan([
      ['in', noon(5), 'hook'],
      ['out', noon(5, 1), 'expiration_reminder'],
    ]);
    await fan([
      ['in', noon(5), 'hook'],
      ['in', noon(5, 2)],
    ]);
    // Not counted: followed before Impera, arrived before its first read, or not given his 48 hours yet.
    await fan([['in', noon(5)]], { resumed: true });
    await fan([
      ['in', noon(40)],
      ['in', noon(5)],
    ]);
    await fan([['in', noon(1)]]);

    const page = await read();
    expect(page).toMatchObject({ hours: 48, trial: null });
    expect(page.rate).toEqual({
      from: addDays(today, -16),
      to: addDays(today, -3),
      arrived: 6,
      official: false,
      wrote: 3,
      touched: 2,
      touchedAnswered: 1,
      silent: 1,
      wroteAfter: { openers: 1, welcome_1: 1, welcome_2: 1, welcome_3: 0 },
    });
  });

  it('takes the platform’s count as the base once it has every day', async () => {
    await test.admin.db.insert(schema.platformDailyStats).values(
      Array.from({ length: 14 }, (_, index) => ({
        platform: 'reveal' as const,
        platformAccountId: account,
        creatorId: nora,
        day: addDays(today, -16 + index),
        newSubscribers: 1,
        activeSubscribers: 1,
        ppvPurchased: 0,
        readAt: new Date(),
      })),
    );
    expect((await read()).rate).toMatchObject({
      arrived: 14,
      official: true,
      wrote: 3,
      touched: 2,
      silent: 9,
    });
  });

  it('says what the platform itself sends, once read there, the account read last', async () => {
    expect((await read()).slots.map((one) => one.seen)).toEqual([null, null, null, null, null]);
    const at = noon(1);
    await test.admin.db
      .update(schema.platformAccounts)
      .set({
        arrivalSeen: { welcome: 'Bienvenue toi', welcomeDelaySeconds: 90, openers: ['Coucou', ''] },
        arrivalSeenAt: at,
      })
      .where(eq(schema.platformAccounts.id, account));
    const { slots } = await read();
    const seen = (slot: string) => slots.find((one) => one.slot === slot)?.seen;
    expect(seen('openers')).toEqual({ texts: ['Coucou'], delaySeconds: null, at: at.toISOString() });
    expect(seen('welcome_1')).toEqual({ texts: ['Bienvenue toi'], delaySeconds: 90, at: at.toISOString() });
    expect(seen('welcome_2')).toBeNull();
  });

  it('keeps each version of a text, says what waits to be pasted, and opens a trial on a change', async () => {
    const first = text({ media: 'video', mediaSeconds: 12 });
    expect((await call('POST', 'owner', first)).statusCode).toBe(201);
    // The same gesture sent twice writes once.
    expect((await call('POST', 'owner', first)).statusCode).toBe(201);
    expect(await test.admin.db.select().from(schema.arrivalTexts)).toHaveLength(1);
    expect((await read()).trial).toBeNull();

    const voice = { slot: 'welcome_2', texts: ['Tu es encore là ?'], media: 'voice', mediaSeconds: 9 };
    const waiting = FanArrivalSchema.parse(
      (await call('POST', 'manager', text({ ...voice, pasted: false }))).json(),
    );
    expect(waiting.trial).toBeNull();
    expect(waiting.slots.find((one) => one.slot === 'welcome_2')).toMatchObject({
      inPlace: null,
      toPaste: { texts: ['Tu es encore là ?'], media: 'voice' },
    });

    const started = FanArrivalSchema.parse((await call('POST', 'manager', text(voice))).json());
    expect(started.slots.find((one) => one.slot === 'welcome_2')).toMatchObject({
      inPlace: { media: 'voice' },
      toPaste: null,
    });
    expect(started.trial).toMatchObject({
      changed: 'welcome_2',
      mediaBefore: ['video'],
      mediaAfter: ['video', 'voice'],
      // Up to the last complete day, as the rate: the fans of the last two days still have time to write.
      before: { from: addDays(today, -14), to: addDays(today, -3) },
      after: null,
      lastDay: addDays(today, 14),
      answerOn: addDays(today, 17),
      verdict: null,
    });
    // Nothing measured yet of the trial: the page still says the last complete days.
    expect(started.rate).toMatchObject({ to: addDays(today, -3), wrote: 3 });
  });

  it('gives the poll her welcome’s texts said pasted, never one that waits', async () => {
    expect(
      (await call('POST', 'owner', text({ slot: 'welcome_3', texts: ['Pas encore collé'], pasted: false })))
        .statusCode,
    ).toBe(201);
    const module = createFanArrivalModule({ db: app.db.db, requireRole: () => () => Promise.resolve() });
    expect(await module.reads.welcomeTexts(nora)).toEqual(['Tu es encore là ?', 'Bienvenue toi']);
    expect(await module.reads.welcomeTexts(newId(CreatorIdSchema))).toEqual([]);
  });

  it('lets her reread what goes out in her name, once per version, and nobody else say it', async () => {
    const hers = (who: Who, ids?: readonly string[]) =>
      server.inject({
        method: ids === undefined ? 'GET' : 'POST',
        url: `/v1/creator-space/arrival${ids === undefined ? '' : '/read'}`,
        headers: { cookie: cookies.get(who) ?? '', origin: DASHBOARD_ORIGIN },
        ...(ids === undefined ? {} : { payload: { ids } }),
      });
    const first = HerArrivalSchema.parse((await hers('nora')).json()).messages;
    expect(first.map((one) => [one.slot, one.text, one.media, one.read])).toEqual([
      ['welcome_1', 'Bienvenue toi', 'video', false],
      ['welcome_2', 'Tu es encore là ?', 'voice', false],
      ['welcome_3', 'Pas encore collé', 'none', false],
    ]);
    const ids = first.map((one) => one.id);
    // An id that is not hers writes nothing; the same ones again neither.
    expect((await hers('nora', [randomUUID()])).statusCode).toBe(200);
    expect(await test.admin.db.select().from(schema.arrivalReads)).toHaveLength(0);
    expect((await hers('nora', ids)).statusCode).toBe(200);
    const after = HerArrivalSchema.parse((await hers('nora', ids)).json()).messages;
    expect(after.every((one) => one.read)).toBe(true);
    // A text changed since asks again, that one alone.
    await call('POST', 'owner', text({ slot: 'welcome_3', texts: ['Une autre fin'], pasted: false }));
    const again = HerArrivalSchema.parse((await hers('nora')).json()).messages;
    expect(again.map((one) => one.read)).toEqual([true, true, false]);
    // Said pasted, the same words stay reread, and stand from the paste on.
    await hers('nora', [again[2]?.id ?? '']);
    await call('POST', 'owner', text({ slot: 'welcome_3', texts: ['Une autre fin'], pasted: true }));
    const pasted = HerArrivalSchema.parse((await hers('nora')).json()).messages[2];
    expect(pasted).toMatchObject({ text: 'Une autre fin', read: true, inPlace: true });
    expect(Date.parse(pasted?.since ?? '')).toBeGreaterThan(Date.parse(again[2]?.since ?? ''));
    for (const who of ['owner', 'manager', 'chatter'] as const) {
      expect((await hers(who)).statusCode).toBe(403);
      expect((await hers(who, ids)).statusCode).toBe(403);
    }
  });

  it('is the owner’s and her managers’: nobody else reads nor writes it', async () => {
    expect((await call('GET', 'manager')).statusCode).toBe(200);
    for (const who of ['stranger', 'chatter', 'nora'] as const) {
      expect((await call('GET', who)).statusCode).toBe(403);
      expect((await call('POST', who, text({}))).statusCode).toBe(403);
    }
    expect((await call('POST', 'owner', text({ slot: 'profile' }))).statusCode).toBe(400);
  });

  it('holds under her policies alone, the route aside', async () => {
    const row = (createdBy: string) => ({
      id: randomUUID(),
      creatorId: nora,
      slot: 'profile' as const,
      texts: ['Viens'],
      media: 'none' as const,
      pasted: true,
      createdBy,
    });
    const id = (who: Who) => ids.get(who) ?? '';
    const insert = (who: Who, createdBy = id(who)) =>
      withTenantMember(app.db.db, nora, id(who), (tx) =>
        tx.insert(schema.arrivalTexts).values(row(createdBy)),
      );
    await expect(insert('stranger')).rejects.toThrow();
    await expect(insert('chatter')).rejects.toThrow();
    await expect(insert('manager', id('owner'))).rejects.toThrow();
    await expect(insert('manager')).resolves.toBeDefined();
    // She reads her own, and writes none, whatever the route.
    await expect(
      withCreatorAccount(app.db.db, id('nora'), (tx) =>
        tx.insert(schema.arrivalTexts).values(row(id('nora'))),
      ),
    ).rejects.toThrow();
    // « J'ai relu » is hers alone to say, on a text of hers, and stays.
    const [text] = await test.admin.db.select().from(schema.arrivalTexts);
    const reread = { creatorId: nora, textId: text?.id ?? '', readBy: id('owner') };
    await expect(
      withTenantMember(app.db.db, nora, id('owner'), (tx) => tx.insert(schema.arrivalReads).values(reread)),
    ).rejects.toThrow();
    await expect(
      withCreatorAccount(app.db.db, id('nora'), (tx) => tx.delete(schema.arrivalReads)),
    ).rejects.toThrow();
    // One version is never rewritten nor erased, whoever asks.
    await expect(
      withTenantMember(app.db.db, nora, id('owner'), (tx) =>
        tx.update(schema.arrivalTexts).set({ pasted: false }),
      ),
    ).rejects.toThrow();
    await expect(
      withTenantMember(app.db.db, nora, id('owner'), (tx) => tx.delete(schema.arrivalTexts)),
    ).rejects.toThrow();
  });
});
