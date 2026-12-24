import {
  ContentDropFileIdSchema,
  ContentDropIdSchema,
  CreatorIdSchema,
  HerReleaseSchema,
  HerReleasesSchema,
  MediaAssetIdSchema,
  newId,
  ReleaseSchema,
  ReleasesSchema,
  TeamMemberIdSchema,
  type ContentDropId,
  type CreatorId,
  type NewRelease,
  type Release,
} from '@impera/contracts';
import { eq, schema } from '@impera/db';
import { createTestDb, type TestDb } from '@impera/db/testing';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { z } from 'zod';

import { createOwner } from '../auth';
import { createApp, type App } from '../composition-root';
import { createLogger } from '../logger';
import { handDescription } from '../modules/content-drops/domain/describe';
import { buildServer, type Server } from '../server';

import { testConfig } from './support/config';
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
  type Who = 'owner' | 'manager' | 'elsewhere' | 'chatter' | 'nora' | 'ines';
  const cookies: Record<Who, string> = {
    owner: '',
    manager: '',
    elsewhere: '',
    chatter: '',
    nora: '',
    ines: '',
  };

  const call = (method: 'GET' | 'POST' | 'PATCH', url: string, who: Who, body?: object) =>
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

  /** A drop of hers with one photo, described at this level. */
  async function drop(creatorId: CreatorId, level: 'soft' | 'explicit' = 'soft'): Promise<ContentDropId> {
    const dropId = newId(ContentDropIdSchema);
    const asset = newId(MediaAssetIdSchema);
    const db = test.admin.db;
    await db
      .insert(schema.contentDrops)
      .values({ id: dropId, creatorId, category: 'feed_shoot', state: 'ready', createdBy: ownerId });
    await db.insert(schema.mediaAssets).values({
      id: asset,
      creatorId,
      kind: 'image',
      origin: 'creator',
      storageKey: `media/${creatorId}/${asset}`,
      mime: 'image/jpeg',
      bytes: 3,
      sha256: asset.replaceAll('-', '').padEnd(64, '0'),
    });
    await db.insert(schema.contentDropFiles).values({
      id: newId(ContentDropFileIdSchema),
      creatorId,
      dropId,
      position: 0,
      kind: 'image',
      mime: 'image/jpeg',
      bytes: 3,
      state: 'kept',
      mediaAssetId: asset,
    });
    await db.insert(schema.mediaDescriptions).values({
      id: newId(z.uuid()),
      creatorId,
      mediaAssetId: asset,
      vocabularyVersion: '1.0.0',
      content: handDescription({ kind: 'image', durationMs: null }, 'Elle sourit.', level),
      model: 'test',
      promptHash: 'test',
      validatedBy: ownerId,
      validatedAt: new Date(),
    });
    return dropId;
  }

  /** A release prepared from a new drop, as the agency reads it. */
  async function prepared(
    title: string,
    more: Partial<NewRelease> = {},
    level: 'soft' | 'explicit' = 'soft',
  ): Promise<Release> {
    const creatorId = more.creatorId ?? nora;
    const dropId = await drop(creatorId, level);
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
    app = await createApp(config, logger, { releasesClock: () => now });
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
});
