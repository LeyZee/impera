import {
  CreatorIdSchema,
  EverydaySubjectsSchema,
  EverydaySubjectIdSchema,
  newId,
  PlatformAccountIdSchema,
  TeamEverydaySubjectsSchema,
  type CreatorId,
  type PlatformAccountId,
} from '@impera/contracts';
import { eq, schema } from '@impera/db';
import { createTestDb, type TestDb } from '@impera/db/testing';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';

import { createOwner } from '../auth';
import { createApp, type App } from '../composition-root';
import { createLogger } from '../logger';
import type { DraftComposer } from '../modules/conversations';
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

  const call = (method: 'GET' | 'POST', url: string, who: keyof typeof cookies, body?: object) =>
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

  it('shows her team who spoke of it: the owner and a manager of hers, nobody else', async () => {
    const url = `/v1/creators/${nora}/everyday-subjects`;
    for (const who of ['owner', 'manager'] as const) {
      const response = await call('GET', url, who);
      expect(response.statusCode).toBe(200);
      const [subject] = TeamEverydaySubjectsSchema.parse(response.json()).subjects;
      expect(subject?.mentions.map((mention) => mention.fanName)).toEqual(['fan-c', 'fan-b', 'fan-a']);
    }
    for (const who of ['stranger', 'chatter', 'nora'] as const)
      expect((await call('GET', url, who)).statusCode).toBe(403);
  });
});
