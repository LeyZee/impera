import { randomUUID } from 'node:crypto';

import {
  CONTENT_DROP_EVERYDAY_UNPROCESSABLE,
  ContentDropFileIdSchema,
  ContentDropIdSchema,
  ConversationIdSchema,
  CreatorIdSchema,
  EverydaySubjectIdSchema,
  EverydaySubjectSchema,
  EverydaySubjectsSchema,
  FanIdSchema,
  MEDIA_VOCABULARY_VERSION,
  MediaAssetIdSchema,
  newId,
  PlatformAccountIdSchema,
  TeamEverydaySubjectsSchema,
  type CreatorId,
  type DropMediaDescription,
  type PlatformAccountId,
} from '@impera/contracts';
import { eq, schema } from '@impera/db';
import { createTestDb, type TestDb } from '@impera/db/testing';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';

import { createOwner } from '../auth';
import { createApp, type App } from '../composition-root';
import { createLogger } from '../logger';
import { everydayForFan } from '../modules/content-drops/infra/db/everyday-folder';
import type { DraftComposer } from '../modules/conversations';
import { OPENED_BY_FAN_MAX, WAITING_MAX } from '../modules/everyday-media/domain/subjects';
import { buildServer, type Server } from '../server';

import { testConfig } from './support/config';
import { DASHBOARD_ORIGIN, signIn } from './support/sign-in';
import { giveTeamPlace } from './support/team-place';

type Composed = Awaited<ReturnType<DraftComposer['compose']>>;
type ComposeInput = Parameters<DraftComposer['compose']>[0];
type Wish = NonNullable<Extract<Composed, { kind: 'draft' }>['everydayWish']>;

const PASSWORD = 'correct horse battery';
const NO_LOG = { info: () => undefined, warn: () => undefined };

/**
 * Her everyday subjects (ADR 0203), from a fan's message to her answer, as the real app runs it: one ask per subject
 * whatever the number of fans, hers alone to answer, her team's to read. Invented data only (ADR 0010).
 */
describe('her everyday subjects, from a message to her answer', () => {
  let test: TestDb;
  let app: App;
  let server: Server;
  let nora: CreatorId;
  let ines: CreatorId;
  let platformAccountId: PlatformAccountId;
  let wish: Wish | undefined;
  let seen: ComposeInput | undefined;
  let messages = 0;
  let owner = '';
  const cookies = { nora: '', ines: '', owner: '', manager: '', stranger: '', chatter: '' };

  const composer: DraftComposer = {
    compose: (input) => {
      seen = input;
      return Promise.resolve({
        kind: 'draft',
        bubbles: ['mmh raconte'],
        softViolations: [],
        costUsd: 0,
        ...(wish !== undefined && { everydayWish: wish }),
      });
    },
  };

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
  const hers = async (who: 'nora' | 'ines' = 'nora') =>
    EverydaySubjectsSchema.parse((await call('GET', '/v1/creator-space/everyday-subjects', who)).json())
      .subjects;
  const answer = (id: string, state: string, who: keyof typeof cookies = 'nora') =>
    call('POST', `/v1/creator-space/everyday-subjects/${id}/answer`, who, { state });

  async function account(
    email: string,
    set: Partial<typeof schema.user.$inferInsert>,
    teamRole?: 'manager' | 'chatter',
  ) {
    const { userId } = await createOwner(app.auth, app.db.db, { email, name: email, password: PASSWORD });
    await test.admin.db.update(schema.user).set(set).where(eq(schema.user.id, userId));
    if (set.role === 'operator') await giveTeamPlace(test.admin.db, userId, teamRole);
    return signIn(server, email, PASSWORD);
  }

  /** A fan writes, the agent answers: the turn hands in what he would like to see of her. */
  async function speaks(fan: string, about: Wish | undefined): Promise<void> {
    wish = about;
    messages += 1;
    const { conversationId } = await app.modules.conversations.ingestMessage({
      creatorId: nora,
      platformAccountId,
      platformConversationId: `c-${fan}`,
      platformFanId: fan,
      fanDisplayName: fan,
      message: {
        ref: { platform: 'reveal', id: `m-${String(messages)}` },
        conversationRef: { platform: 'reveal', id: `c-${fan}` },
        direction: 'inbound',
        text: 'Un message inventé',
        media: [],
        priceMinor: null,
        currency: null,
        isPaid: false,
        createdAt: new Date(Date.UTC(2026, 11, 20, 20, messages)).toISOString(),
      },
      correlationId: 'test',
    });
    await app.modules.conversations.jobs.respond(
      { creatorId: nora, conversationId, correlationId: 'test' },
      NO_LOG,
    );
  }

  /** Its file received, cleaned and described by the vision: nobody validated it yet. */
  async function arrives(
    drop: { readonly id: string; readonly files: readonly { readonly id: string }[] },
    intensity: DropMediaDescription['intensity'],
  ): Promise<string> {
    const mediaAssetId = randomUUID();
    await test.admin.db.insert(schema.mediaAssets).values({
      id: mediaAssetId,
      creatorId: nora,
      kind: 'image',
      origin: 'creator',
      storageKey: `creators/${nora}/${mediaAssetId}`,
      mime: 'image/jpeg',
      bytes: 1000,
      sha256: mediaAssetId.replace(/-/gu, '').padEnd(64, '0'),
    });
    await test.admin.db
      .update(schema.contentDropFiles)
      .set({ state: 'kept', mediaAssetId })
      .where(eq(schema.contentDropFiles.id, drop.files[0]?.id ?? ''));
    await test.admin.db
      .update(schema.contentDrops)
      .set({ state: 'ready' })
      .where(eq(schema.contentDrops.id, drop.id));
    await test.admin.db.insert(schema.mediaDescriptions).values({
      id: randomUUID(),
      creatorId: nora,
      mediaAssetId,
      vocabularyVersion: MEDIA_VOCABULARY_VERSION,
      content: {
        vocabularyVersion: MEDIA_VOCABULARY_VERSION,
        kind: 'image',
        detailed: 'Média inventé pour le test.',
        factualDescription: 'Média inventé.',
        durationS: null,
        segments: [],
        intensity,
        anatomyVisible: [],
        castMode: 'solo',
        mood: [],
        setting: null,
        audio: null,
        textVisible: null,
        quality: 'good',
        confidenceLow: false,
        notVisible: false,
        flags: [],
      },
      model: 'vision-test',
      promptHash: 'drop-v2',
      author: 'sense',
      reviewReasons: [],
    });
    return mediaAssetId;
  }

  beforeAll(async () => {
    test = await createTestDb(inject('pgSuperuserUrl'));
    const config = testConfig({ DATABASE_URL: test.appUrl, DATABASE_SERVICE_URL: test.serviceUrl });
    app = await createApp(config, createLogger(config), { composer });
    server = await buildServer({
      config,
      logger: createLogger(config),
      routes: app.routes,
      readiness: app.readiness,
    });
    nora = newId(CreatorIdSchema);
    ines = newId(CreatorIdSchema);
    platformAccountId = newId(PlatformAccountIdSchema);
    for (const [id, label] of [
      [nora, 'Nora'],
      [ines, 'Ines'],
    ] as const)
      await test.admin.db
        .insert(schema.creators)
        .values({ id, nameKey: id, displayName: label, timezone: 'Europe/Paris' });
    await test.admin.db
      .insert(schema.platformAccounts)
      .values({ id: platformAccountId, creatorId: nora, platform: 'reveal', handle: 'everyday' });
    cookies.owner = await account('owner@example.test', { role: 'owner' });
    owner =
      (await test.admin.db.select().from(schema.user).where(eq(schema.user.role, 'owner')))[0]?.id ?? '';
    cookies.manager = await account(
      'manager@example.test',
      { role: 'operator', creatorIds: [nora] },
      'manager',
    );
    cookies.stranger = await account(
      'stranger@example.test',
      { role: 'operator', creatorIds: [ines] },
      'manager',
    );
    cookies.chatter = await account(
      'chatter@example.test',
      { role: 'operator', creatorIds: [nora] },
      'chatter',
    );
    cookies.nora = await account('nora@example.test', { role: 'creator', creatorIds: [nora] });
    cookies.ines = await account('ines@example.test', { role: 'creator', creatorIds: [ines] });
  });

  afterAll(async () => {
    await server.close();
    await app.shutdown();
    await test.close();
  });

  it('asks once for a subject, whoever speaks of it, however it is said and however often', async () => {
    await speaks('fan-a', { label: 'en train de dessiner', medium: 'photo' });
    await speaks('fan-a', { label: 'Toi en train de dessiner', medium: 'photo' });
    await speaks('fan-b', { label: 'en train de dessiner', medium: 'video' });
    await speaks('fan-b', undefined);

    const subjects = await hers();
    expect(subjects).toHaveLength(1);
    expect(subjects[0]).toMatchObject({
      label: 'en train de dessiner',
      medium: 'photo',
      state: 'asked',
      fans: 2,
    });
    // The next turn reads it back, so the brain recognises it instead of naming it again.
    expect(seen?.everydaySubjects).toEqual([{ id: subjects[0]?.id, label: 'en train de dessiner' }]);
  });

  it('counts a fan on a subject the brain recognised, and keeps her no whatever comes after', async () => {
    const [subject] = await hers();
    if (subject === undefined) throw new Error('no subject');
    const answered = await answer(subject.id, 'declined');
    expect(answered.statusCode).toBe(200);
    await speaks('fan-c', { subjectId: subject.id });
    expect(await hers()).toMatchObject([{ id: subject.id, state: 'declined', fans: 3 }]);
    // « Annuler »: neither yes nor no, it waits for her again.
    await answer(subject.id, 'asked');
    expect(await hers()).toMatchObject([{ state: 'asked', fans: 3 }]);
    await answer(subject.id, 'accepted');
    expect(await hers()).toMatchObject([{ state: 'accepted' }]);
  });

  it('ignores a subject that is not hers', async () => {
    await speaks('fan-a', { subjectId: newId(EverydaySubjectIdSchema) });
    expect(await hers()).toHaveLength(1);
  });

  it('is hers alone to answer, and another creator sees nothing of it', async () => {
    const [subject] = await hers();
    if (subject === undefined) throw new Error('no subject');
    expect(await hers('ines')).toEqual([]);
    expect((await answer(subject.id, 'declined', 'ines')).statusCode).toBe(404);
    for (const who of ['owner', 'manager', 'chatter'] as const)
      expect((await answer(subject.id, 'declined', who)).statusCode).toBe(403);
    expect(await hers()).toMatchObject([{ state: 'accepted' }]);
  });

  it('keeps one photo a drop under its subject, sendable once validated and dressed, and hers to take back', async () => {
    const name = (label: string, who: keyof typeof cookies = 'nora') =>
      call('POST', '/v1/creator-space/everyday-subjects', who, { label, medium: 'photo' });
    const named = EverydaySubjectSchema.parse((await name('Mon jardin')).json());
    expect(named).toMatchObject({ label: 'Mon jardin', state: 'accepted', fans: 0, media: [] });
    // The same said another way answers the one she has.
    expect(EverydaySubjectSchema.parse((await name('le jardin')).json()).id).toBe(named.id);
    expect((await name('Mon jardin', 'owner')).statusCode).toBe(403);

    const file = () => ({ id: newId(ContentDropFileIdSchema), mime: 'image/jpeg', bytes: 1000 });
    const body = (over: object = {}) => ({
      id: newId(ContentDropIdSchema),
      category: 'everyday',
      sentence: null,
      everydaySubjectId: named.id,
      files: [file()],
      ...over,
    });
    const drops = (payload: object, who: keyof typeof cookies = 'nora') =>
      call('POST', '/v1/creator-space/drops', who, payload);
    for (const refused of [
      body({ everydaySubjectId: null }),
      body({ category: 'whale_gift' }),
      body({ everydaySubjectId: newId(EverydaySubjectIdSchema) }),
    ]) {
      const response = await drops(refused);
      expect(response.statusCode).toBe(422);
      expect(response.json()).toMatchObject({ error: { code: CONTENT_DROP_EVERYDAY_UNPROCESSABLE } });
    }
    expect((await drops(body({ files: [file(), file()] }))).statusCode).toBe(422);
    // Another creator's subject is none of hers.
    expect((await drops(body(), 'ines')).statusCode).toBe(422);

    const dressed = body();
    const undressed = body();
    for (const drop of [dressed, undressed]) expect((await drops(drop)).statusCode).toBe(200);
    const media = async () => (await hers()).find((subject) => subject.id === named.id)?.media ?? [];
    expect((await media()).map((medium) => medium.state)).toEqual(['pending', 'pending']);

    const shown = await arrives(dressed, 'soft');
    await arrives(undressed, 'explicit');
    const stateOf = async (dropId: string) =>
      (await media()).find((medium) => medium.dropId === dropId)?.state;
    expect(await stateOf(dressed.id)).toBe('to_validate');
    expect(await stateOf(undressed.id)).toBe('not_everyday');
    const [fan] = await test.admin.db
      .select()
      .from(schema.fans)
      .where(eq(schema.fans.platformFanId, 'fan-a'));
    const fanId = FanIdSchema.parse(fan?.id);
    const offers = async () =>
      (await everydayForFan(app.db.db, { creatorId: nora, fanId, since: new Date(0) })).offers;
    expect(await offers()).toEqual([]);
    await test.admin.db.update(schema.mediaDescriptions).set({ validatedAt: new Date(), validatedBy: owner });
    expect(await stateOf(dressed.id)).toBe('ready');
    expect(await stateOf(undressed.id)).toBe('not_everyday');
    expect(await offers()).toEqual([
      { subjectId: named.id, mediaAssetId: shown, kind: 'photo', shows: 'Média inventé.' },
    ]);

    // The owner's settings decide (ADR 0203 § 9): off, then without its number, nothing leaves.
    const { photos } = app.modules.everydayMedia;
    const now = new Date('2026-12-21T12:00:00.000Z');
    const leaves = async (hasBought = false) =>
      (await photos.offersFor({ creatorId: nora, fanId, hasBought, now })).map((photo) => photo.mediaAssetId);
    const settings = `/v1/creators/${nora}/everyday-settings`;
    const set = (over: object, who: keyof typeof cookies = 'owner') =>
      call('PUT', settings, who, { enabled: true, beforePurchase: null, perWeek: null, ...over });
    const sending = async () =>
      EverydaySubjectsSchema.parse((await call('GET', '/v1/creator-space/everyday-subjects', 'nora')).json())
        .sending;
    expect((await call('GET', settings, 'owner')).json()).toEqual({
      enabled: false,
      beforePurchase: null,
      perWeek: null,
    });
    expect(await sending()).toBe('off');
    expect(await leaves()).toEqual([]);
    expect((await set({ beforePurchase: 7 })).statusCode).toBe(200);
    expect(await sending()).toBe('incomplete');
    expect(await leaves()).toEqual([]);
    for (const who of ['manager', 'chatter', 'nora'] as const) {
      expect((await set({ perWeek: 8 }, who)).statusCode).toBe(403);
      expect((await call('GET', settings, who)).statusCode).toBe(403);
    }
    // Invented numbers: the owner types hers.
    expect((await set({ beforePurchase: 1, perWeek: 2 })).statusCode).toBe(200);
    expect(await sending()).toBe('on');
    expect(await leaves()).toEqual([shown]);
    expect(await leaves(true)).toEqual([shown]);
    const gone = await photos.fileFor({
      creatorId: nora,
      fanId,
      mediaAssetId: MediaAssetIdSchema.parse(shown),
    });
    // No storage in this test: nothing to send, said before anything leaves.
    expect(gone).toBeNull();

    // One left: never the same again, and he has had his one before a purchase.
    const other = body();
    expect((await drops(other)).statusCode).toBe(200);
    const second = await arrives(other, 'soft');
    await test.admin.db
      .update(schema.mediaDescriptions)
      .set({ validatedAt: new Date(), validatedBy: owner })
      .where(eq(schema.mediaDescriptions.mediaAssetId, second));
    const [conversation] = await test.admin.db
      .select()
      .from(schema.conversations)
      .where(eq(schema.conversations.fanId, fanId));
    const sent = {
      creatorId: nora,
      fanId,
      conversationId: ConversationIdSchema.parse(conversation?.id),
      mediaAssetId: MediaAssetIdSchema.parse(shown),
      messageId: null,
      sentAt: new Date('2026-12-20T12:00:00.000Z'),
    };
    await photos.noteSent(sent);
    await photos.noteSent(sent);
    expect(await leaves()).toEqual([]);
    expect(await leaves(true)).toEqual([second]);
    expect((await set({ beforePurchase: 1, perWeek: 1 })).statusCode).toBe(200);
    expect(await leaves(true)).toEqual([]);
    // Eight days later the week is over.
    const later = new Date('2026-12-28T12:00:01.000Z');
    expect(await photos.offersFor({ creatorId: nora, fanId, hasBought: true, now: later })).toMatchObject([
      { mediaAssetId: second, spokenBefore: false },
    ]);
    expect((await media()).find((medium) => medium.dropId === dressed.id)?.sentTo).toBe(1);
    expect((await call('DELETE', `/v1/creator-space/drops/${other.id}`, 'nora')).statusCode).toBe(204);

    // She takes it back: alone in its drop, the other one stays.
    expect((await call('DELETE', `/v1/creator-space/drops/${dressed.id}`, 'nora')).statusCode).toBe(204);
    expect((await media()).map((medium) => medium.dropId)).toEqual([undressed.id]);
    expect(await offers()).toEqual([]);
  });

  it('opens a few subjects a fan, and none more once too many wait; one she has keeps counting', async () => {
    const labels = async (state?: string) =>
      (await hers()).filter((one) => state === undefined || one.state === state).map((one) => one.label);
    const names = ['jongler', 'le piano', 'la poterie', 'le jardinage', 'le tricot'];
    for (const label of names) await speaks('fan-d', { label, medium: 'photo' });
    expect((await labels()).filter((label) => names.includes(label)).toSorted()).toEqual(
      names.slice(0, OPENED_BY_FAN_MAX).toSorted(),
    );
    // Another fan is not held by him, and speaking of one she has still counts.
    await speaks('fan-e', { label: 'le tricot', medium: 'photo' });
    await speaks('fan-d', { label: 'le tricot', medium: 'photo' });
    expect((await hers()).find((one) => one.label === 'le tricot')?.fans).toBe(2);

    const at = new Date('2026-12-01T10:00:00.000Z');
    const waiting = await labels('asked');
    await test.admin.db.insert(schema.everydaySubjects).values(
      Array.from({ length: WAITING_MAX - waiting.length }, (_, index) => ({
        id: newId(EverydaySubjectIdSchema),
        creatorId: nora,
        label: `inventé ${String(index)}`,
        labelKey: `invente ${String(index)}`,
        medium: 'photo',
        lastMentionAt: at,
        createdAt: at,
      })),
    );
    await speaks('fan-f', { label: 'la voile', medium: 'photo' });
    expect(await labels()).not.toContain('la voile');
    const [answered] = (await hers()).filter((one) => one.state === 'asked');
    expect((await answer(answered?.id ?? '', 'declined')).statusCode).toBe(200);
    await speaks('fan-f', { label: 'la voile', medium: 'photo' });
    expect(await labels('asked')).toContain('la voile');
  });

  it('shows her team who spoke of it: the owner and a manager of hers, nobody else', async () => {
    const url = `/v1/creators/${nora}/everyday-subjects`;
    for (const who of ['owner', 'manager'] as const) {
      const response = await call('GET', url, who);
      expect(response.statusCode).toBe(200);
      const subject = TeamEverydaySubjectsSchema.parse(response.json()).subjects.find(
        (one) => one.label === 'en train de dessiner',
      );
      expect(subject?.mentions.map((mention) => mention.fanName)).toEqual(['fan-c', 'fan-b', 'fan-a']);
    }
    for (const who of ['stranger', 'chatter', 'nora'] as const)
      expect((await call('GET', url, who)).statusCode).toBe(403);
  });
});
