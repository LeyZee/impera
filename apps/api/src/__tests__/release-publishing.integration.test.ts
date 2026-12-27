import { writeFile } from 'node:fs/promises';

import {
  ContentDropFileIdSchema,
  CreatorIdSchema,
  HerReleaseSchema,
  MediaAssetIdSchema,
  newId,
  PlatformAccountIdSchema,
  ReleasePublishingAnswerSchema,
  ReleaseSchema,
  ReleasesSchema,
  TeamMemberIdSchema,
  type Release,
  type ReleasePartKind,
  type ReleasePublishing,
} from '@impera/contracts';
import { and, eq, schema, sql } from '@impera/db';
import { createTestDb, type TestDb } from '@impera/db/testing';
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { z } from 'zod';

import { createOwner } from '../auth';
import { createApp, type App } from '../composition-root';
import { createLogger } from '../logger';
import { revealSalesFeed } from '../modules/connectors';
import { buildServer, type Server } from '../server';

import { createFakeCrm, FAKE_CRM_BASE_URL, FAKE_CRM_KEY, type FakeCrm } from './fake-reveal/crm';
import { testConfig } from './support/config';
import { pictureStorage, readyDrop } from './support/content-drop';
import { activateDemoPersona } from './support/persona';
import { DASHBOARD_ORIGIN, signIn } from './support/sign-in';

const PASSWORD = 'correct horse battery';
const MORNING = new Date('2026-11-21T08:00:00.000Z');
const at = (hour: number, minute = 0): Date => new Date(Date.UTC(2026, 10, 21, hour, minute));
const ALL: ReleasePublishing = { story: true, post: true, massDm: true, perDay: 20 };
const OFF: ReleasePublishing = { story: false, post: false, massDm: false, perDay: null };

type Who = 'owner' | 'manager' | 'nora';

/** One world: the real app, its base, and an invented Reveal. Invented people, creators and texts only (ADR 0010). */
async function openWorld(server: 'on' | 'off', automaticFolders = false) {
  let now = MORNING;
  const nora = newId(CreatorIdSchema);
  const account = newId(PlatformAccountIdSchema);
  const test: TestDb = await createTestDb(inject('pgSuperuserUrl'));
  const crm: FakeCrm = createFakeCrm({ now: () => now });
  const config = testConfig({
    DATABASE_URL: test.appUrl,
    DATABASE_SERVICE_URL: test.serviceUrl,
    CREDENTIALS_ENCRYPTION_KEYS: `v1:${Buffer.alloc(32, 9).toString('base64')}`,
    ...(server === 'on' && { REVEAL_PUBLISHING: 'on' }),
    ...(automaticFolders && { REVEAL_VAULT_FOLDER_CREATION: 'on' }),
  });
  const logger = createLogger(config);
  const app: App = await createApp(config, logger, {
    releasesClock: () => now,
    salesFeeds: {
      reveal: revealSalesFeed(crm.fetch, FAKE_CRM_BASE_URL, (url, headers, path) =>
        crm.vault.sendFile(url, headers, path),
      ),
    },
    dropStorage: {
      ...pictureStorage,
      download: async (_key, path) => {
        await writeFile(path, 'abc');
        return true;
      },
    },
  });
  const http: Server = await buildServer({ config, logger, routes: app.routes, readiness: app.readiness });
  const db = test.admin.db;
  await db
    .insert(schema.creators)
    .values({ id: nora, nameKey: 'nora', displayName: 'Nora', timezone: 'Europe/Paris' });
  await db
    .insert(schema.platformAccounts)
    .values({ id: account, creatorId: nora, platform: 'reveal', handle: 'compte_test' });
  await db.insert(schema.salesFeedModels).values({
    platform: 'reveal',
    platformModelId: 'model_test_01',
    platformAccountId: account,
    creatorId: nora,
  });
  const ids = { owner: '', manager: '', nora: '' };
  const cookies = { owner: '', manager: '', nora: '' };
  for (const who of ['owner', 'manager', 'nora'] as const) {
    const email = `${who}@example.test`;
    ids[who] = (await createOwner(app.auth, app.db.db, { email, name: who, password: PASSWORD })).userId;
    if (who !== 'owner')
      await db
        .update(schema.user)
        .set({ role: who === 'nora' ? 'creator' : 'operator', creatorIds: [nora] })
        .where(eq(schema.user.id, ids[who]));
    if (who === 'manager')
      await db.insert(schema.teamMembers).values({
        id: newId(TeamMemberIdSchema),
        userId: ids[who],
        teamRole: 'manager',
        firstName: 'Prénom',
        lastName: 'Inventé',
        displayName: 'Membre manager',
        country: 'BJ',
        timeZone: 'Africa/Porto-Novo',
        joinedOn: '2026-10-01',
      });
    cookies[who] = await signIn(http, email, PASSWORD);
  }
  await activateDemoPersona(app, nora);

  const call = (method: 'GET' | 'POST' | 'PATCH' | 'PUT', url: string, who: Who, body?: object) =>
    http.inject({
      method,
      url: `/v1${url}`,
      headers: { cookie: cookies[who], origin: DASHBOARD_ORIGIN },
      ...(body === undefined ? {} : { payload: body }),
    });
  expect(
    (await call('PUT', '/settings/sales-feeds/reveal/key', 'owner', { key: FAKE_CRM_KEY })).statusCode,
  ).toBe(200);

  const open = (publishing: ReleasePublishing, who: Who = 'owner') =>
    call('PUT', `/creators/${nora}/release-publishing`, who, publishing);
  const read = async (id: string): Promise<Release> => {
    const { releases } = ReleasesSchema.parse((await call('GET', '/releases', 'owner')).json());
    const found = releases.find((one) => one.id === id);
    if (found === undefined) throw new Error('the release is not listed');
    return found;
  };
  let titles = 0;
  /** A release approved for these parts, its media in her vault there unless said otherwise. */
  const approved = async (parts: ReleasePartKind[], more: { inVault?: boolean } = {}): Promise<Release> => {
    titles += 1;
    const title = `séance ${String(titles)}`;
    const dropId = await readyDrop(db, { creatorId: nora, by: ids.owner });
    if (more.inVault !== false) await putInVault(dropId);
    const media = { dropId, fileId: null };
    expect(
      await app.modules.releases.preparing.prepare({
        creatorId: nora,
        sourceDropId: dropId,
        title,
        audience: 'fans',
        day: '2026-11-21',
        context: 'Une séance inventée.',
        parts: [
          { kind: 'story', at: at(10).toISOString(), text: `Le pull bleu ${title}`, media },
          { kind: 'post', at: at(12).toISOString(), text: `Le pull bleu est de retour ${title}`, media },
          { kind: 'mass_dm', at: at(14).toISOString(), text: `Tu as vu le pull bleu ? ${title}`, media },
        ],
      }),
    ).toBe(true);
    const { releases } = ReleasesSchema.parse((await call('GET', '/releases', 'owner')).json());
    const release = releases.find((one) => one.title === title);
    if (release === undefined) throw new Error('the release is not listed');
    const yes = await call('POST', `/creators/${nora}/releases/${release.id}/approve`, 'manager', { parts });
    expect(yes.statusCode, yes.body).toBe(200);
    return ReleaseSchema.parse(yes.json());
  };
  const putInVault = async (dropId: string): Promise<void> => {
    const files = await db
      .select({ asset: schema.contentDropFiles.mediaAssetId })
      .from(schema.contentDropFiles)
      .where(eq(schema.contentDropFiles.dropId, dropId));
    for (const { asset } of files)
      await db.insert(schema.mediaPlatformRefs).values({
        id: newId(z.uuid()),
        creatorId: nora,
        platform: 'reveal',
        platformAccountId: account,
        platformMediaId: `vault_${String(asset)}`,
        mediaAssetId: asset,
        kind: 'image',
        folderPosition: 0,
        platformCreatedAt: MORNING,
        lastSyncedAt: MORNING,
      });
  };
  /** One more photo of hers in a drop, at this place. */
  const addPhoto = async (dropId: string, position: number): Promise<void> => {
    const [asset, file] = [newId(MediaAssetIdSchema), newId(ContentDropFileIdSchema)];
    const photo = { creatorId: nora, kind: 'image', mime: 'image/jpeg', bytes: 3 };
    await db.insert(schema.mediaAssets).values({
      ...photo,
      id: asset,
      origin: 'creator',
      storageKey: `media/${nora}/${asset}`,
      sha256: asset.replaceAll('-', '').padEnd(64, '0'),
    });
    await db
      .insert(schema.contentDropFiles)
      .values({ ...photo, id: file, dropId, position, state: 'kept', mediaAssetId: asset });
  };
  const statesOf = async (release: Release) =>
    Object.fromEntries((await read(release.id)).parts.map((part) => [part.kind, part.state]));
  const sendingOf = async (release: Release, kind: ReleasePartKind) =>
    (
      await db
        .select()
        .from(schema.releaseSendings)
        .where(and(eq(schema.releaseSendings.releaseId, release.id), eq(schema.releaseSendings.kind, kind)))
    )[0];
  const mine = (release: Release) =>
    crm.publications.all().filter((one) => one.content.endsWith(release.title));
  /** The calls made to Reveal's posts, stories, Mass DM and lists since the start. */
  const publishingCalls = () =>
    crm.calls.filter((one) => /posts|stories|mass-dms|fan-lists|vault/u.test(one.path));
  return {
    app,
    call,
    crm,
    db,
    nora,
    account,
    open,
    approved,
    putInVault,
    addPhoto,
    statesOf,
    sendingOf,
    mine,
    publishingCalls,
    pass: () => app.modules.releases.jobs.watch(nora),
    shelve: () => app.modules.releases.jobs.shelve(nora),
    say: (release: Release, part: string, said: string) =>
      call('POST', `/creators/${nora}/releases/${release.id}/parts/${part}/say`, 'manager', { said }),
    edit: (release: Release, part: string, body: object) =>
      call('PATCH', `/creators/${nora}/releases/${release.id}/parts/${part}`, 'manager', body),
    withdraw: async (release: Release, part: string) => {
      const answer = await call(
        'POST',
        `/creator-space/releases/${release.id}/parts/${part}/withdraw`,
        'nora',
      );
      expect(answer.statusCode, answer.body).toBe(200);
      return HerReleaseSchema.parse(answer.json());
    },
    hers: async (release: Release, kind: string) => {
      const { releases } = z
        .object({ releases: z.array(HerReleaseSchema) })
        .parse((await call('GET', '/creator-space/releases', 'nora')).json());
      return releases.find((one) => one.id === release.id)?.parts.find((part) => part.kind === kind);
    },
    setNow: (to: Date) => {
      now = to;
    },
    close: async () => {
      await http.close();
      await app.shutdown();
      await crm.app.close();
      await test.close();
    },
  };
}
type World = Awaited<ReturnType<typeof openWorld>>;
const ErrorSchema = z.object({ error: z.object({ code: z.string() }) });
const codeOf = (response: { readonly body: string }) =>
  ErrorSchema.parse(JSON.parse(response.body)).error.code;

/** What Impera programs at Reveal by itself (ADR 0205, avenant du 26/12/2026 au soir). */
describe('the releases Impera programs at Reveal, the server’s switch on', () => {
  let world: World;
  beforeAll(async () => {
    world = await openWorld('on');
    world.crm.publications.lists.push(
      { id: 'list_all', name: 'Tout le monde', type: 'custom' },
      { id: 'list_test', name: 'Test', type: 'custom' },
    );
    world.crm.vault.folders.push({ id: 'folder_feed', name: 'RÉSERVE · Feed' });
  }, 120_000);
  afterAll(async () => {
    await world.close();
  });
  beforeEach(async () => {
    world.setNow(MORNING);
    // Each case stands alone: what the last one left approved is no longer to send, nor counted.
    await world.db.execute(sql`update release_parts set state = 'set_aside' where state = 'approved'`);
    await world.db.execute(sql`update release_sendings set asked_at = asked_at - interval '2 days'`);
    expect((await world.open(ALL)).statusCode).toBe(200);
  });

  it('opens a gesture for the owner alone, password asked again, never without a ceiling', async () => {
    const url = `/creators/${world.nora}/release-publishing`;
    expect((await world.open(ALL, 'manager')).statusCode).toBe(403);
    expect((await world.open(ALL, 'nora')).statusCode).toBe(403);
    expect((await world.call('GET', url, 'manager')).statusCode).toBe(403);
    expect((await world.open({ ...ALL, perDay: null })).statusCode).toBe(400);
    const asked = ReleasePublishingAnswerSchema.parse((await world.call('GET', url, 'owner')).json());
    expect(asked).toEqual({ publishing: ALL, open: true });
    await world.db.update(schema.session).set({ reauthenticatedAt: sql`now() - interval '11 minutes'` });
    const stale = await world.open(OFF);
    expect(codeOf(stale)).toBe('reauthentication_forbidden');
    await world.db.update(schema.session).set({ reauthenticatedAt: sql`now()` });
  });

  it('calls nothing of Reveal while every gesture is off', async () => {
    await world.open(OFF);
    const release = await world.approved(['story', 'post', 'mass_dm']);
    const before = world.publishingCalls().length;
    await world.pass();
    expect(world.publishingCalls()).toHaveLength(before);
    expect(await world.statesOf(release)).toEqual({
      story: 'approved',
      post: 'approved',
      mass_dm: 'approved',
    });
  });

  it('programs what the agency said yes to, once, each at its hour, the Mass DM to the test list alone', async () => {
    const release = await world.approved(['story', 'post', 'mass_dm']);
    await world.pass();
    // The Mass DM waited for its post to be there.
    expect(await world.statesOf(release)).toEqual({
      story: 'scheduled',
      post: 'scheduled',
      mass_dm: 'approved',
    });
    await world.pass();
    await world.pass();
    expect(await world.statesOf(release)).toEqual({
      story: 'scheduled',
      post: 'scheduled',
      mass_dm: 'scheduled',
    });
    const made = Object.fromEntries(world.mine(release).map((one) => [one.kind, one]));
    expect(world.mine(release)).toHaveLength(3);
    expect(made['story']?.at).toBe(at(10).toISOString());
    expect(made['post']?.body).toMatchObject({ isPublic: false, planifiedAt: at(12).toISOString() });
    expect(made['mass_dm']?.body).toMatchObject({
      price: 0,
      fanListIncludeIds: ['list_test'],
      includeSubscribers: false,
    });
  });

  it('puts the photo of an approved release into her vault, once, then programs with it', async () => {
    const before = world.crm.vault.all().length;
    const release = await world.approved(['story', 'post'], { inVault: false });
    await world.pass();
    expect(world.mine(release)).toEqual([]);
    // Two runs at once, one photo for the two parts: it is added once, and linked in the library.
    await Promise.all([world.shelve(), world.shelve()]);
    await world.shelve();
    const [media] = world.crm.vault.all();
    expect(world.crm.vault.all()).toHaveLength(before + 1);
    expect(
      await world.db
        .select({
          kind: schema.mediaPlatformRefs.kind,
          folder: schema.mediaPlatformRefs.folderName,
          name: sql`${media?.name ?? ''}::text`,
        })
        .from(schema.mediaPlatformRefs)
        .where(
          and(
            eq(schema.mediaPlatformRefs.platformMediaId, media?.id ?? ''),
            sql`${schema.mediaPlatformRefs.mediaAssetId} is not null`,
          ),
        ),
    ).toEqual([
      { kind: 'image', folder: 'RÉSERVE · Feed', name: `2026-11-21 · ${release.title} · 01 photo` },
    ]);
    await world.pass();
    expect(world.mine(release).map((one) => one.body['mediaIds'])).toEqual([[media?.id], [media?.id]]);
  });

  it('files a session in her order, the last medium first, and stops where one has to wait', async () => {
    const release = await world.approved(['story', 'post'], { inVault: false });
    const dropId = z.string().parse(release.parts[0]?.media.dropId);
    for (const position of [1, 2]) await world.addPhoto(dropId, position);
    world.crm.vault.nextFile(500);
    expect(await world.shelve()).toBe(0);
    expect(await world.shelve()).toBe(3);
    const names = world.crm.vault.all().map((one) => one.name);
    // Reveal shows the last one added first: the session reads 01, 02, 03.
    expect(names.slice(0, 3)).toEqual(
      ['01', '02', '03'].map((place) => `2026-11-21 · ${release.title} · ${place} photo`),
    );
    await world.pass();
    const post = world.mine(release).find((one) => one.kind === 'post');
    expect(post?.body['mediaIds']).toEqual(
      world.crm.vault
        .all()
        .slice(0, 3)
        .map((one) => one.id),
    );
  });

  it('files nothing without its folder, and asks the owners for it once', async () => {
    const before = world.crm.vault.all().length;
    const folders = world.crm.vault.folders.splice(0);
    await world.approved(['story'], { inVault: false });
    expect(await world.shelve()).toBe(0);
    expect(await world.shelve()).toBe(0);
    expect(world.crm.vault.all()).toHaveLength(before);
    const { rows } = await world.db.execute(
      sql`select 1 from notification_deliveries where object_key like 'vault_folder_missing:%'`,
    );
    expect(rows).toHaveLength(1);
    world.crm.vault.folders.push(...folders);
    expect(await world.shelve()).toBe(1);
  });

  it('waits for Reveal to encode a video before it programs with it', async () => {
    const release = await world.approved(['story'], { inVault: false });
    const [part] = release.parts;
    await world.db
      .update(schema.contentDropFiles)
      .set({ kind: 'video', mime: 'video/mp4' })
      .where(eq(schema.contentDropFiles.dropId, z.string().parse(part?.media.dropId)));
    expect(await world.shelve()).toBe(1);
    world.setNow(new Date(MORNING.getTime() + 5 * 60_000));
    await world.pass();
    expect(world.mine(release)).toEqual([]);
    world.setNow(new Date(MORNING.getTime() + 11 * 60_000));
    await world.pass();
    expect(world.mine(release)).toHaveLength(1);
  });

  it('puts nothing into her vault without a yes, an open gesture, or once she took it back', async () => {
    const before = world.crm.vault.all().length;
    await world.open({ ...ALL, story: false });
    await world.approved(['story'], { inVault: false });
    expect(await world.shelve()).toBe(0);
    await world.open(ALL);
    await world.db.execute(sql`update release_parts set state = 'set_aside' where state = 'approved'`);
    const release = await world.approved(['story'], { inVault: false });
    await world.withdraw(release, 'story');
    expect(await world.shelve()).toBe(0);
    expect(world.crm.vault.all()).toHaveLength(before);
  });

  it('programs only the gestures that are open', async () => {
    await world.open({ ...ALL, post: false, massDm: false });
    const release = await world.approved(['story', 'post']);
    await world.pass();
    expect(world.mine(release).map((one) => one.kind)).toEqual(['story']);
  });

  it('sends once when two passes run at the same time', async () => {
    const release = await world.approved(['story', 'post']);
    await Promise.all([world.pass(), world.pass(), world.pass()]);
    await world.pass();
    expect(
      world
        .mine(release)
        .map((one) => one.kind)
        .sort(),
    ).toEqual(['post', 'story']);
  });

  it('never passes the ceiling of the day, two passes at once included', async () => {
    await world.open({ ...ALL, perDay: 1 });
    const release = await world.approved(['story', 'post']);
    await Promise.all([world.pass(), world.pass()]);
    await world.pass();
    expect(world.mine(release)).toHaveLength(1);
    // An hour before, the one that found no room goes back to a person.
    world.setNow(at(11, 30));
    await world.pass();
    expect(await world.sendingOf(release, 'post')).toMatchObject({ step: 'failed', reason: 'day_full' });
  });

  it('finds again one whose answer was lost, and holds its text and hour meanwhile', async () => {
    const release = await world.approved(['post']);
    world.crm.publications.nextCreation('lost');
    await world.pass();
    expect((await world.sendingOf(release, 'post'))?.step).toBe('programming');
    expect(codeOf(await world.edit(release, 'post', { text: 'Autre' }))).toBe(
      'release_part_programming_conflict',
    );
    expect(codeOf(await world.say(release, 'post', 'scheduled'))).toBe('release_part_programming_conflict');
    await world.pass();
    expect(await world.statesOf(release)).toMatchObject({ post: 'scheduled' });
    expect(world.mine(release)).toHaveLength(1);
  });

  it('gives back to a person one Reveal never answered for, and never sends it again', async () => {
    const release = await world.approved(['post']);
    world.crm.publications.nextCreation('dropped');
    await world.pass();
    world.setNow(at(8, 20));
    await world.pass();
    await world.pass();
    expect(await world.sendingOf(release, 'post')).toMatchObject({ step: 'failed', reason: 'unconfirmed' });
    expect(world.mine(release)).toEqual([]);
    expect((await world.say(release, 'post', 'scheduled')).statusCode).toBe(200);
  });

  it('waits for the media to be in her vault there, then gives the part back an hour before', async () => {
    const waiting = await world.approved(['post'], { inVault: false });
    const never = await world.approved(['post'], { inVault: false });
    await world.pass();
    expect(await world.sendingOf(waiting, 'post')).toBeUndefined();
    const drop = waiting.parts[0]?.media.dropId ?? '';
    await world.putInVault(drop);
    await world.pass();
    expect(await world.statesOf(waiting)).toMatchObject({ post: 'scheduled' });
    world.setNow(at(11, 5));
    await world.pass();
    expect(await world.sendingOf(never, 'post')).toMatchObject({ step: 'failed', reason: 'media_missing' });
    // The post is a person's to do, and its Mass DM with it.
    expect(await world.statesOf(never)).toMatchObject({ post: 'approved' });
  });

  it('sends no Mass DM when the test list is missing, or named twice', async () => {
    const release = await world.approved(['post', 'mass_dm']);
    const lists = world.crm.publications.lists;
    lists.push({ id: 'list_twin', name: 'test ', type: 'custom' });
    await world.pass();
    await world.pass();
    lists.pop();
    const [test] = lists.splice(1, 1);
    await world.pass();
    expect(world.mine(release).map((one) => one.kind)).toEqual(['post']);
    if (test !== undefined) lists.push(test);
    await world.pass();
    expect(
      world
        .mine(release)
        .map((one) => one.kind)
        .sort(),
    ).toEqual(['mass_dm', 'post']);
  });

  it('deletes at Reveal what she takes back, and says it once it is gone', async () => {
    const release = await world.approved(['post', 'mass_dm']);
    await world.pass();
    await world.pass();
    expect(world.mine(release)).toHaveLength(2);
    await world.withdraw(release, 'post');
    expect(await world.statesOf(release)).toMatchObject({ post: 'removal_due', mass_dm: 'removal_due' });
    expect(await world.pass()).toMatchObject({ waiting: 0 });
    expect(world.mine(release)).toEqual([]);
    expect(await world.statesOf(release)).toMatchObject({ post: 'removed', mass_dm: 'removed' });
    expect(await world.hers(release, 'post')).toMatchObject({ deletedInReveal: true });
    // A gesture turned off since still lets her take back what was programmed before.
    const other = await world.approved(['post']);
    await world.pass();
    await world.open(OFF);
    await world.withdraw(other, 'post');
    await world.pass();
    expect(world.mine(other)).toEqual([]);
  });

  it('deletes one she takes back while its answer is lost', async () => {
    const release = await world.approved(['post']);
    world.crm.publications.nextCreation('lost');
    await world.pass();
    await world.withdraw(release, 'post');
    expect(await world.statesOf(release)).toMatchObject({ post: 'removal_due' });
    await world.pass();
    expect(world.mine(release)).toEqual([]);
    expect(await world.statesOf(release)).toMatchObject({ post: 'removed' });
  });

  it('leaves to a person a removal Reveal refuses', async () => {
    const release = await world.approved(['post', 'mass_dm']);
    await world.pass();
    await world.pass();
    const massDm = world.mine(release).find((one) => one.kind === 'mass_dm');
    world.crm.publications.leave(massDm?.id ?? '');
    await world.withdraw(release, 'mass_dm');
    await world.pass();
    expect(await world.sendingOf(release, 'mass_dm')).toMatchObject({
      step: 'failed',
      reason: 'already_leaving',
    });
    expect(await world.statesOf(release)).toMatchObject({ mass_dm: 'removal_due' });
    expect((await world.say(release, 'mass_dm', 'removed')).statusCode).toBe(200);
    expect(await world.sendingOf(release, 'mass_dm')).toMatchObject({ step: 'removed' });
  });

  it('says a part online once Reveal shows it after its hour', async () => {
    const release = await world.approved(['story', 'post']);
    await world.pass();
    world.setNow(at(10, 1));
    await world.pass();
    expect(await world.statesOf(release)).toMatchObject({ story: 'online', post: 'scheduled' });
    world.setNow(at(12, 1));
    await world.pass();
    expect(await world.statesOf(release)).toMatchObject({ post: 'online' });
    // She takes it back once it is out: it leaves Reveal too.
    await world.withdraw(release, 'post');
    await world.pass();
    expect(world.mine(release).map((one) => one.kind)).toEqual(['story']);
  });

  it('says a post that never came out, and takes back the Mass DM that announces it', async () => {
    const release = await world.approved(['post', 'mass_dm']);
    await world.pass();
    await world.pass();
    world.crm.publications.drop(world.mine(release).find((one) => one.kind === 'post')?.id ?? '');
    world.setNow(at(12, 5));
    await world.pass();
    expect(await world.statesOf(release)).toMatchObject({ post: 'scheduled' });
    world.setNow(at(12, 16));
    await world.pass();
    expect(await world.statesOf(release)).toMatchObject({ post: 'not_online', mass_dm: 'removal_due' });
    await world.pass();
    expect(world.mine(release)).toEqual([]);
    // It may announce the post another evening: a person's to do, Impera tries a part once.
    await world.pass();
    expect(await world.statesOf(release)).toMatchObject({ mass_dm: 'approved' });
    expect(world.mine(release)).toEqual([]);
  });
});

it('reserves the Feed folder only after approval and account permission, then shelves in it once', async () => {
  const world = await openWorld('on', true);
  try {
    expect((await world.open(ALL)).statusCode).toBe(200);
    expect(await world.shelve()).toBe(0);
    await world.approved(['story'], { inVault: false });
    expect(await world.shelve()).toBe(0);
    expect(world.crm.vault.folders).toEqual([]);
    await world.db
      .update(schema.platformAccounts)
      .set({ connectorConfig: { writes: true } })
      .where(eq(schema.platformAccounts.id, world.account));
    await Promise.all([world.shelve(), world.shelve()]);
    await world.shelve();
    expect(world.crm.vault.folders).toMatchObject([
      { name: 'RÉSERVE · Feed', parentId: null, modelId: 'model_test_01' },
    ]);
    expect(world.crm.vault.all()).toMatchObject([{ folderId: world.crm.vault.folders[0]?.id }]);
    expect(world.crm.calls.filter((c) => c.method === 'POST' && c.path === '/v1/vault/folders')).toHaveLength(
      1,
    );
  } finally {
    await world.close();
  }
}, 120_000);

describe('the releases, the server’s switch off', () => {
  let world: World;
  beforeAll(async () => {
    world = await openWorld('off');
  }, 120_000);
  afterAll(async () => {
    await world.close();
  });

  it('calls nothing of Reveal, whatever the owner opened', async () => {
    expect((await world.open(ALL)).statusCode).toBe(200);
    const url = `/creators/${world.nora}/release-publishing`;
    expect((await world.call('GET', url, 'owner')).json()).toMatchObject({ open: false });
    const release = await world.approved(['story', 'post', 'mass_dm']);
    await world.pass();
    const bare = await world.approved(['story'], { inVault: false });
    expect(bare.parts).toHaveLength(3);
    expect(await world.shelve()).toBe(0);
    await world.withdraw(release, 'post');
    await world.pass();
    expect(world.publishingCalls()).toEqual([]);
    expect(world.crm.publications.all()).toEqual([]);
    expect(world.crm.vault.all()).toEqual([]);
  });
});
