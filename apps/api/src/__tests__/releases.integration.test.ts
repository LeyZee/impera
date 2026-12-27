import {
  ContentRequestIdSchema,
  ConversationIdSchema,
  CreatorIdSchema,
  FanIdSchema,
  HerReleaseReviewAnswerSchema,
  HerReleaseSchema,
  HerReleasesSchema,
  mechanicAsks,
  MessageIdSchema,
  newId,
  ok,
  PlatformAccountIdSchema,
  ReleaseSchema,
  ReleaseDaysListSchema,
  ReleaseReviewsSchema,
  ReleaseSettingsSchema,
  ReleasesSchema,
  SalesLineIdSchema,
  TeamMemberIdSchema,
  type NewRelease,
  type Release,
  type ReleaseTexts,
} from '@impera/contracts';
import { and, eq, schema, sql } from '@impera/db';
import { createTestDb, type TestDb } from '@impera/db/testing';
import type { ReleaseTextsInput } from '@impera/llm';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';

import { createOwner } from '../auth';
import { createApp, type App } from '../composition-root';
import { createLogger } from '../logger';
import { addDays } from '../modules/scheduling/pure';
import { buildServer, type Server } from '../server';

import { testConfig } from './support/config';
import { readyDrop } from './support/content-drop';
import { activateDemoPersona } from './support/persona';
import { DASHBOARD_ORIGIN, signIn } from './support/sign-in';

const PASSWORD = 'correct horse battery';
const DAY = '2026-11-21';
const at = (hour: number): string => `${DAY}T${String(hour).padStart(2, '0')}:00:00.000Z`;

/**
 * Her releases (ADR 0205) through the real app: the code prepares, the owner or her manager says yes and declares
 * what was done in Reveal, she takes a part back. Invented people, creators, hours and texts only (ADR 0010).
 */
describe('her releases (ADR 0205)', () => {
  let test: TestDb;
  let app: App;
  let server: Server;
  const nora = newId(CreatorIdSchema);
  const ines = newId(CreatorIdSchema);
  let ownerId = '';
  let now = new Date(at(8));
  const asked: ReleaseTextsInput[] = [];
  const texts: ReleaseTexts = {
    title: 'le pull bleu',
    context: 'Un pull bleu inventé.',
    story: 'Pull bleu ou chemise blanche ?',
    post: 'Tu devines ce que je lisais juste avant ?',
    massDm: 'Coucou toi, j’ai ressorti le pull bleu. Tu le mettrais avec quoi ?',
  };
  type Who = 'owner' | 'manager' | 'elsewhere' | 'chatter' | 'nora' | 'ines';
  const cookies: Record<Who, string> = {
    owner: '',
    manager: '',
    elsewhere: '',
    chatter: '',
    nora: '',
    ines: '',
  };

  const call = (method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE', url: string, who: Who, body?: object) =>
    server.inject({
      method,
      url: `/v1${url}`,
      headers: { cookie: cookies[who], origin: DASHBOARD_ORIGIN },
      ...(body === undefined ? {} : { payload: body }),
    });
  const list = async (who: Who) =>
    ReleasesSchema.parse((await call('GET', '/releases', who)).json()).releases;
  const hers = async (who: 'nora' | 'ines') =>
    HerReleasesSchema.parse((await call('GET', '/creator-space/releases', who)).json()).releases;
  const urlOf = (release: Release, rest: string) =>
    `/creators/${release.creatorId}/releases/${release.id}${rest}`;
  const approve = (release: Release, parts: string[], who: Who = 'manager') =>
    call('POST', urlOf(release, '/approve'), who, { parts });
  const say = (release: Release, part: string, said: string, who: Who = 'manager') =>
    call('POST', urlOf(release, `/parts/${part}/say`), who, { said });
  const statesOf = (response: Awaited<ReturnType<typeof call>>) => {
    expect(response.statusCode, response.body).toBe(200);
    return Object.fromEntries(
      ReleaseSchema.parse(response.json()).parts.map((part) => [part.kind, part.state]),
    );
  };
  const herStates = (response: Awaited<ReturnType<typeof call>>) => {
    expect(response.statusCode, response.body).toBe(200);
    return Object.fromEntries(
      HerReleaseSchema.parse(response.json()).parts.map((part) => [part.kind, part.state]),
    );
  };

  /** A release prepared from a new drop, as the agency reads it. */
  async function prepared(
    title: string,
    more: Partial<NewRelease> = {},
    level: 'soft' | 'explicit' = 'soft',
  ): Promise<Release> {
    const creatorId = more.creatorId ?? nora;
    const dropId = await readyDrop(test.admin.db, { creatorId, by: ownerId, level });
    const media = { dropId, fileId: null };
    const release: NewRelease = {
      creatorId,
      sourceDropId: dropId,
      title,
      audience: 'fans',
      day: DAY,
      context: 'Une séance inventée.',
      parts: [
        { kind: 'story', at: at(10), text: 'Une story.', media },
        { kind: 'post', at: at(12), text: 'Un post.', media },
        { kind: 'mass_dm', at: at(14), text: 'Un message.', media },
      ],
      ...more,
    };
    expect(await app.modules.releases.preparing.prepare(release)).toBe(true);
    // Prepared again, it is written once.
    expect(await app.modules.releases.preparing.prepare(release)).toBe(false);
    const found = (await list('owner')).find((one) => one.title === title);
    if (found === undefined) throw new Error('the release is not listed');
    return found;
  }

  async function account(email: string, set: Partial<typeof schema.user.$inferInsert>) {
    const { userId } = await createOwner(app.auth, app.db.db, { email, name: email, password: PASSWORD });
    await test.admin.db.update(schema.user).set(set).where(eq(schema.user.id, userId));
    return { userId, cookie: await signIn(server, email, PASSWORD) };
  }

  beforeAll(async () => {
    test = await createTestDb(inject('pgSuperuserUrl'));
    const config = testConfig({ DATABASE_URL: test.appUrl, DATABASE_SERVICE_URL: test.serviceUrl });
    const logger = createLogger(config);
    app = await createApp(config, logger, {
      releasesClock: () => now,
      releaseVoice: {
        writeRelease: (input) => {
          asked.push(input);
          const meta = {
            provider: 'xai',
            model: 'voice-test',
            isFallback: false,
            latencyMs: 1,
            promptHash: 'r-v1',
          } as const;
          // The hook is drawn: one that asks nothing takes no question mark.
          const asks = input.story !== null && mechanicAsks(input.story.mechanic);
          const story = asks ? texts.story : 'Le pull bleu est de retour.';
          return Promise.resolve(ok({ output: { ...texts, story }, meta }));
        },
      },
    });
    server = await buildServer({ config, logger, routes: app.routes, readiness: app.readiness });
    for (const [id, label] of [
      [nora, 'Nora'],
      [ines, 'Ines'],
    ] as const)
      await test.admin.db
        .insert(schema.creators)
        .values({ id, nameKey: id, displayName: label, timezone: 'Europe/Paris' });
    const owner = await account('owner@example.test', { name: 'Propriétaire' });
    ownerId = owner.userId;
    cookies.owner = owner.cookie;
    for (const [who, teamRole, creatorIds] of [
      ['manager', 'manager', [nora]],
      ['elsewhere', 'manager', [ines]],
      ['chatter', 'chatter', [nora]],
    ] as const) {
      const member = await account(`${who}@example.test`, {
        name: `Compte ${who}`,
        role: 'operator',
        creatorIds: [...creatorIds],
      });
      cookies[who] = member.cookie;
      await test.admin.db.insert(schema.teamMembers).values({
        id: newId(TeamMemberIdSchema),
        userId: member.userId,
        teamRole,
        firstName: 'Prénom',
        lastName: 'Inventé',
        displayName: `Membre ${who}`,
        country: 'BJ',
        timeZone: 'Africa/Porto-Novo',
        joinedOn: '2026-10-01',
      });
    }
    for (const [who, creatorId] of [
      ['nora', nora],
      ['ines', ines],
    ] as const)
      cookies[who] = (
        await account(`${who}@example.test`, { role: 'creator', creatorIds: [creatorId] })
      ).cookie;
  });

  afterAll(async () => {
    await server.close();
    await app.shutdown();
    await test.close();
  });

  it('is read by the owner, the manager of her list and her; a chatter and another list reach nothing', async () => {
    const release = await prepared('lecture');
    expect((await list('manager')).map((one) => one.id)).toContain(release.id);
    expect(await list('elsewhere')).toEqual([]);
    expect((await call('GET', '/releases', 'chatter')).statusCode).toBe(403);
    expect((await call('GET', '/releases', 'nora')).statusCode).toBe(403);
    for (const who of ['elsewhere', 'chatter', 'nora'] as const) {
      expect((await approve(release, ['post'], who)).statusCode).toBe(403);
      expect((await say(release, 'post', 'scheduled', who)).statusCode).toBe(403);
      for (const rest of ['', '/parts/post'])
        expect(
          (await call('PATCH', urlOf(release, rest), who, rest === '' ? { context: 'x' } : { text: 'x' }))
            .statusCode,
        ).toBe(403);
    }
    // Under another creator, the release is not there.
    expect((await approve({ ...release, creatorId: ines }, ['post'], 'owner')).statusCode).toBe(404);
    expect(await hers('ines')).toEqual([]);
    const [mine] = await hers('nora');
    expect(mine).toMatchObject({ id: release.id, title: 'lecture' });
    // Nothing of what Lyah is told, nor who said what.
    expect(JSON.stringify(mine)).not.toMatch(/séance inventée|said|creatorId/u);
  });

  it('goes out on the manager’s yes alone, each part declared by a person, the missed post stopping its message', async () => {
    const release = await prepared('soirée');
    expect((await approve(release, ['mass_dm'])).statusCode).toBe(422);
    expect(statesOf(await approve(release, ['post', 'mass_dm']))).toEqual({
      story: 'set_aside',
      post: 'approved',
      mass_dm: 'approved',
    });
    expect((await approve(release, ['post'])).statusCode).toBe(409);
    statesOf(await say(release, 'post', 'scheduled'));
    const scheduled = ReleaseSchema.parse((await say(release, 'mass_dm', 'scheduled', 'owner')).json());
    expect(scheduled.parts.map((part) => part.said)).toEqual([
      null,
      { byName: 'Compte manager', byYou: false, at: now.toISOString() },
      { byName: 'Propriétaire', byYou: true, at: now.toISOString() },
    ]);
    expect((await say(release, 'post', 'online')).statusCode).toBe(422);
    now = new Date(at(13));
    const waiting = (await list('manager')).find((one) => one.id === release.id);
    expect(waiting?.parts.map((part) => part.unconfirmed)).toEqual([false, true, false]);
    expect(statesOf(await say(release, 'post', 'not_online'))).toEqual({
      story: 'set_aside',
      post: 'not_online',
      mass_dm: 'removal_due',
    });
    // To delete in Reveal: on top of the list.
    expect((await list('manager'))[0]?.id).toBe(release.id);
    expect(statesOf(await say(release, 'mass_dm', 'removed'))['mass_dm']).toBe('approved');
    // Another evening for both.
    for (const [part, hour] of [
      ['post', 18],
      ['mass_dm', 20],
    ] as const)
      statesOf(await call('PATCH', urlOf(release, `/parts/${part}`), 'manager', { at: at(hour) }));
    expect(statesOf(await say(release, 'post', 'scheduled'))['post']).toBe('scheduled');
    now = new Date(at(8));
    const lines = await test.admin.db
      .select({ action: schema.auditLog.action, details: schema.auditLog.details })
      .from(schema.auditLog)
      .where(eq(schema.auditLog.entityId, release.id));
    expect(lines.map((line) => line.action)).toContain('release.approve');
    expect(JSON.stringify(lines)).not.toMatch(/Un post|Un message/u);
  });

  it('she takes her post back with the message that announces it, and it never comes out again', async () => {
    const release = await prepared('retrait');
    statesOf(await approve(release, ['story', 'post', 'mass_dm']));
    statesOf(await say(release, 'post', 'scheduled'));
    const back = (part: string, who: 'nora' | 'ines' = 'nora') =>
      call('POST', `/creator-space/releases/${release.id}/parts/${part}/withdraw`, who);
    expect((await back('post', 'ines')).statusCode).toBe(404);
    expect((await back('post', 'nora')).statusCode).toBe(200);
    // The post is in Reveal, to delete there; the message was not scheduled, it is simply out.
    expect(herStates(await back('post'))).toEqual({
      story: 'approved',
      post: 'removal_due',
      mass_dm: 'removed',
    });
    expect((await say(release, 'post', 'scheduled')).statusCode).toBe(409);
    expect(statesOf(await say(release, 'post', 'removed'))['post']).toBe('removed');
    // The post was deleted there by a person; the message never was in Reveal.
    const read = (await hers('nora')).find((one) => one.id === release.id);
    expect(read?.parts.map((part) => part.deletedInReveal)).toEqual([false, true, false]);
    expect((await say(release, 'mass_dm', 'scheduled', 'owner')).statusCode).toBe(409);
  });

  it('a message already gone is not taken back, and the code says so', async () => {
    const release = await prepared('trop tard');
    statesOf(await approve(release, ['post', 'mass_dm']));
    statesOf(await say(release, 'post', 'scheduled'));
    statesOf(await say(release, 'mass_dm', 'scheduled'));
    now = new Date(at(15));
    const refused = await call(
      'POST',
      `/creator-space/releases/${release.id}/parts/mass_dm/withdraw`,
      'nora',
    );
    now = new Date(at(8));
    expect(refused.statusCode).toBe(409);
    expect(refused.body).toContain('déjà parti');
  });

  it('she proposes her words, the agency’s next text answers them; what Lyah is told changes too', async () => {
    const release = await prepared('ses mots');
    const words = (who: 'nora' | 'ines') =>
      call('POST', `/creator-space/releases/${release.id}/parts/story/words`, who, { text: 'Mes mots.' });
    expect((await words('ines')).statusCode).toBe(404);
    expect((await words('nora')).statusCode).toBe(200);
    const read = (await list('manager')).find((one) => one.id === release.id);
    expect(read?.parts[0]).toMatchObject({ text: 'Une story.', herWords: 'Mes mots.' });
    const taken = await call('PATCH', urlOf(release, '/parts/story'), 'manager', { text: 'Mes mots.' });
    expect(ReleaseSchema.parse(taken.json()).parts[0]).toMatchObject({ text: 'Mes mots.', herWords: null });
    const told = await call('PATCH', urlOf(release, ''), 'manager', { context: 'Autre contexte.' });
    expect(ReleaseSchema.parse(told.json()).context).toBe('Autre contexte.');
  });

  it('she reads what goes out soonest first, by the hours its parts moved to', async () => {
    const early = await prepared('au plus tôt', { creatorId: ines });
    const late = await prepared('un autre jour', { creatorId: ines, day: '2099-01-01' });
    const day = 24 * 3_600_000;
    for (const part of late.parts)
      expect(
        (
          await call('PATCH', urlOf(late, `/parts/${part.kind}`), 'owner', {
            at: new Date(Date.parse(part.at) + day).toISOString(),
          })
        ).statusCode,
      ).toBe(200);
    const order = [early.id, late.id];
    expect((await hers('ines')).map((one) => one.id)).toEqual(order);
    expect((await list('elsewhere')).map((one) => one.id)).toEqual(order);
  });

  it('what a stranger sees stays soft, and a drop she took back goes nowhere', async () => {
    const forFans = await prepared('osée', {}, 'explicit');
    expect((await approve(forFans, ['story', 'post'])).body).toContain('plus que suggestif');
    expect(statesOf(await approve(forFans, ['post']))['post']).toBe('approved');
    const forAll = await prepared('osée pour tous', { audience: 'everyone' }, 'explicit');
    for (const part of ['post', 'mass_dm']) expect((await approve(forAll, [part])).statusCode).toBe(422);
    // Withdrawn between the yes and the gesture in Reveal.
    const dropId = forFans.parts[1]?.media.dropId ?? '';
    await test.admin.db
      .update(schema.contentDrops)
      .set({ state: 'withdrawn', withdrawnBy: ownerId, withdrawnAt: new Date() })
      .where(eq(schema.contentDrops.id, dropId));
    expect((await say(forFans, 'post', 'scheduled')).statusCode).toBe(422);
  });

  it('the owner enters the days and hours, her manager reads them, nobody else', async () => {
    const url = `/creators/${ines}/release-settings`;
    const settings = {
      days: [7, 1],
      storyMinute: 601,
      postMinute: 1111,
      massDmMinute: 1222,
      reviewDays: 3,
      quietDays: null,
    };
    const read = async (who: Who) =>
      ReleaseDaysListSchema.parse((await call('GET', '/release-days', who)).json()).creators;
    // The releases of the test before already wait for a yes.
    const none = { settings: null, next: null, prepared: true };
    // By name, each with the creators in their reach alone.
    expect(await read('owner')).toMatchObject([{ creatorId: ines, ...none }, { creatorId: nora }]);
    expect((await read('manager')).map((one) => one.creatorId)).toEqual([nora]);
    for (const who of ['elsewhere', 'manager', 'chatter', 'ines'] as const)
      expect((await call('PUT', url, who, settings)).statusCode).toBe(403);
    expect((await call('PUT', url, 'owner', { ...settings, massDmMinute: 1111 })).statusCode).toBe(400);
    for (let twice = 0; twice < 2; twice += 1)
      expect(ReleaseSettingsSchema.parse((await call('PUT', url, 'owner', settings)).json()).days).toEqual([
        1, 7,
      ]);
    expect(await read('elsewhere')).toMatchObject([
      { creatorId: ines, settings: { ...settings, days: [1, 7] }, next: { lacks: 'session' } },
    ]);
    // Asked of her once: nobody is told to ask it again, until its day has passed (recette 24/12).
    const next = (await read('owner'))[0]?.next?.day ?? '';
    const request = { creatorId: ines, category: 'feed_shoot' as const, reason: 'Pour la sortie' };
    await test.admin.db.insert(schema.contentRequests).values({
      ...request,
      id: newId(ContentRequestIdSchema),
      dueOn: '2020-01-01',
      origin: 'agency',
      createdBy: ownerId,
    });
    expect((await read('owner'))[0]?.next?.lacks).toBe('session');
    const [open] = await test.admin.db
      .insert(schema.contentRequests)
      .values({
        ...request,
        id: newId(ContentRequestIdSchema),
        dueOn: addDays(next, -1),
        origin: 'agency',
        createdBy: ownerId,
      })
      .returning({ id: schema.contentRequests.id });
    expect((await read('elsewhere'))[0]?.next?.lacks).toBe('session_asked');
    await test.admin.db
      .update(schema.contentRequests)
      .set({ state: 'cancelled', decidedAt: new Date() })
      .where(eq(schema.contentRequests.id, open?.id ?? ''));
    expect((await read('owner'))[0]?.next?.lacks).toBe('session');
    for (const who of ['chatter', 'ines'] as const)
      expect((await call('GET', '/release-days', who)).statusCode).toBe(403);
    const lines = await test.admin.db
      .select({ details: schema.auditLog.details })
      .from(schema.auditLog)
      .where(eq(schema.auditLog.action, 'release_settings.save'));
    expect(lines).toEqual([{ details: { days: 2 } }]);
  });

  it('a session described and validated becomes a release, once, and leaves with the session', async () => {
    const { jobs } = app.modules.releases;
    await activateDemoPersona(app, ines);
    const waiting = await readyDrop(test.admin.db, { creatorId: ines, by: ownerId, validated: false });
    // Not read by a person yet: it waits, and costs nothing.
    expect(await jobs.prepare(ines)).toBe('nothing');
    expect(asked).toEqual([]);
    await test.admin.db
      .update(schema.mediaDescriptions)
      .set({ validatedBy: ownerId, validatedAt: new Date() })
      .where(
        and(
          eq(schema.mediaDescriptions.creatorId, ines),
          sql`${schema.mediaDescriptions.validatedAt} is null`,
        ),
      );
    expect(await jobs.prepare(ines)).toBe('prepared');
    expect(await jobs.prepare(ines)).toBe('nothing');
    expect(asked).toHaveLength(1);
    expect(asked[0]).toMatchObject({ mediaDescriptions: ['Elle sourit.'], massDm: true });
    const inList = async () => (await list('elsewhere')).find((one) => one.title === texts.title);
    const release = await inList();
    if (release === undefined) throw new Error('nothing was prepared');
    // Saturday is over at the clock of this world: Sunday is the next day entered.
    expect(release).toMatchObject({ title: texts.title, day: '2026-11-22', audience: 'fans' });
    expect(release.parts.map((part) => [part.at, part.state])).toEqual([
      ['2026-11-22T09:01:00.000Z', 'to_review'],
      ['2026-11-22T17:31:00.000Z', 'to_review'],
      ['2026-11-22T19:22:00.000Z', 'to_review'],
    ]);

    statesOf(await approve(release, ['story', 'post', 'mass_dm'], 'elsewhere'));
    statesOf(await say(release, 'post', 'scheduled', 'elsewhere'));
    expect(await jobs.watch(ines)).toEqual({ takenBack: 0, waiting: 0 });
    const withdrawn = await call('DELETE', `/creator-space/drops/${waiting}`, 'ines');
    expect(withdrawn.statusCode, withdrawn.body).toBeLessThan(300);
    expect((await jobs.watch(ines)).takenBack).toBe(3);
    expect((await jobs.watch(ines)).takenBack).toBe(0);
    const after = await inList();
    expect(after?.parts.map((part) => [part.kind, part.state, part.removalReason])).toEqual([
      ['story', 'removed', 'withdrawn'],
      ['post', 'removal_due', 'withdrawn'],
      ['mass_dm', 'removed', 'withdrawn'],
    ]);
    // Its hour passed and nobody deleted it: the owners hear of it.
    now = new Date('2026-11-22T17:32:00Z');
    expect((await jobs.watch(ines)).waiting).toBe(1);
    now = new Date(at(8));
  });

  it('what followed a release: who wrote and what they bought, each reader with his own part of it', async () => {
    const db = test.admin.db;
    const account = newId(PlatformAccountIdSchema);
    const on = (day: number, hour: number) => new Date(Date.UTC(2026, 10, day, hour));
    await db.insert(schema.platformAccounts).values({
      id: account,
      creatorId: nora,
      platform: 'reveal',
      handle: 'nora_test',
      sessionState: 'valid',
      lastPollAt: on(22, 9),
      firstPollAt: on(1, 9),
    });
    const fan = async (
      name: string,
      messages: readonly (readonly [Date, 'story_reply' | 'hook' | null])[],
    ) => {
      const fanId = newId(FanIdSchema);
      const conversationId = newId(ConversationIdSchema);
      const shared = { creatorId: nora, platformAccountId: account };
      await db
        .insert(schema.fans)
        .values({ id: fanId, ...shared, platformFanId: name, displayName: 'Fan inventé' });
      await db
        .insert(schema.conversations)
        .values({ id: conversationId, ...shared, fanId, platformConversationId: `conv_${name}` });
      await db.insert(schema.messages).values(
        messages.map(([platformCreatedAt, origin], index) => ({
          id: newId(MessageIdSchema),
          ...shared,
          conversationId,
          platformMessageId: `${name}_${String(index)}`,
          direction: 'inbound' as const,
          author: 'fan' as const,
          text: 'coucou',
          origin,
          platformCreatedAt,
        })),
      );
    };
    const sale = (id: string, name: string, at: Date, net: number, more = {}) =>
      db.insert(schema.platformSales).values({
        id: newId(SalesLineIdSchema),
        creatorId: nora,
        platformAccountId: account,
        platform: 'reveal',
        platformSaleId: id,
        event: 'sale',
        saleType: 'ppv',
        status: 'paid',
        occurredAt: at,
        platformModelId: 'model_test_nora',
        platformFanId: name,
        currency: 'EUR',
        grossInclVatMinor: net * 2,
        grossExclVatMinor: net * 2,
        netMinor: net,
        agencyMinor: net,
        creatorMinor: 0,
        position: `${id}:${JSON.stringify(more)}`,
        inputsHash: 'hash_test',
        ...more,
      });
    // The story goes at 10 h, the Mass DM at 14 h, on the 21st.
    await fan('fan_story', [
      [on(20, 12), null],
      [on(21, 11), 'story_reply'],
    ]);
    await fan('fan_both', [
      [on(2, 12), null],
      [on(21, 11), 'story_reply'],
      [on(21, 15), null],
    ]);
    await fan('fan_buyer', [[on(22, 11), null]]);
    // Before the message, an opener of the platform, and after the days are over.
    await fan('fan_before', [[on(21, 12), null]]);
    await fan('fan_hook', [[on(21, 16), 'hook']]);
    await fan('fan_after', [[on(23, 11), null]]);
    await sale('sale_early', 'fan_buyer', on(22, 10), 9900);
    await sale('sale_one', 'fan_buyer', on(22, 12), 1500);
    await sale('sale_two', 'fan_both', on(21, 16), 800);
    await sale('sale_two', 'fan_both', on(24, 16), 800, { event: 'refund', status: 'refunded' });
    await sale('sale_renewal', 'fan_story', on(21, 18), 700, { saleType: 'renewal' });

    const review = async (who: Who) => {
      const response = await call('GET', '/release-reviews', who);
      expect(response.statusCode, response.body).toBe(200);
      return ReleaseReviewsSchema.parse(response.json()).reviews;
    };
    const herReview = async (who: 'nora' | 'ines') =>
      HerReleaseReviewAnswerSchema.parse((await call('GET', '/creator-space/release-review', who)).json())
        .review;

    const release = await prepared('bilan');
    statesOf(await approve(release, ['story', 'post', 'mass_dm']));
    for (const part of ['story', 'post', 'mass_dm']) statesOf(await say(release, part, 'scheduled'));
    now = on(22, 9);
    const settings = { days: [], storyMinute: 601, postMinute: 1111, massDmMinute: 1222, quietDays: 10 };
    const enter = (reviewDays: number | null) =>
      call('PUT', `/creators/${nora}/release-settings`, 'owner', { ...settings, reviewDays });
    expect((await enter(2)).statusCode).toBe(200);
    // Nobody said it online: nothing is counted from an hour that merely passed.
    expect(await review('owner')).toEqual([]);
    for (const part of ['story', 'mass_dm']) statesOf(await say(release, part, 'online'));

    // Its days run: who wrote so far, no amount yet, and nothing for her.
    expect(await review('owner')).toMatchObject([
      { releaseId: release.id, creatorName: 'Nora', state: 'running', wrote: 3, money: null },
    ]);
    expect(await herReview('nora')).toBeNull();

    // Over, read to the end, her sales not linked: the fans without an amount.
    now = on(24, 9);
    await db.update(schema.platformAccounts).set({ lastPollAt: on(24, 8) });
    expect(await review('manager')).toMatchObject([{ state: 'done', wrote: 3, both: 1, money: null }]);

    await db.insert(schema.salesFeedModels).values({
      platform: 'reveal',
      platformModelId: 'model_test_nora',
      platformAccountId: account,
      creatorId: nora,
    });
    await db.insert(schema.salesFeedCursors).values({ platform: 'reveal', caughtUpAt: on(24, 8) });
    const [read] = await review('manager');
    expect(read).toMatchObject({
      title: 'bilan',
      days: 2,
      state: 'done',
      wrote: 3,
      both: 1,
      parts: [
        { kind: 'story', state: 'counted', wrote: 2, quiet: 1, bought: 0 },
        { kind: 'mass_dm', state: 'counted', wrote: 2, quiet: 1, bought: 2 },
      ],
      money: { buyers: 2, netMinor: 1500, refundedMinor: 800 },
      unsubscribed: null,
      history: null,
    });
    // Never a fan, whoever reads.
    expect(JSON.stringify(read)).not.toMatch(/fan_/u);
    expect(await herReview('nora')).toEqual({ title: 'bilan', days: 2, wrote: 3, quiet: 1 });
    expect(await herReview('ines')).toBeNull();
    expect(await review('elsewhere')).toEqual([]);
    for (const who of ['chatter', 'nora'] as const)
      expect((await call('GET', '/release-reviews', who)).statusCode).toBe(403);
    for (const who of ['owner', 'manager', 'chatter'] as const)
      expect((await call('GET', '/creator-space/release-review', who)).statusCode).toBe(403);

    // Impera stopped reading her before the end: it says so rather than count half of it.
    await db.update(schema.platformAccounts).set({ lastPollAt: on(22, 20), sessionState: 'expired' });
    expect(await review('owner')).toMatchObject([{ state: 'stopped', money: null }]);
    expect((await enter(null)).statusCode).toBe(200);
    expect(await review('owner')).toEqual([]);
    now = new Date(at(8));
  });
});
