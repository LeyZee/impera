import { randomUUID } from 'node:crypto';

import {
  ApiErrorSchema,
  ContentDropFileIdSchema,
  ContentDropIdSchema,
  ContentDropRefusalsSchema,
  ContentDropSchema,
  ContentRequestIdSchema,
  ContentRequestSchema,
  CreatorContentSchema,
  CreatorIdSchema,
  newId,
  TeamMemberIdSchema,
  type CreatorId,
} from '@impera/contracts';
import { eq, schema } from '@impera/db';
import { createTestDb, type TestDb } from '@impera/db/testing';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';

import { createOwner } from '../auth';
import { createApp, type App } from '../composition-root';
import { createLogger } from '../logger';
import { createDrizzleReceiptStore } from '../modules/content-drops/infra/db/store';
import { buildServer, type Server } from '../server';

import { testConfig } from './support/config';
import { DASHBOARD_ORIGIN, signIn } from './support/sign-in';

/** A day ahead of the server's real clock: a request is never asked for a day already past (recette MED-10). */
const DUE_ON = new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10);

const PASSWORD = 'correct horse battery';
const PARIS = 'Europe/Paris';
const MB = 1024 * 1024;

/**
 * Her drops and the agency's requests (CR-06, ADR 0044 § 1, ADR 0055): through her own door and the agency's, the
 * format checked before anything is stored, a script only from a request, her refusal and the agency's correction.
 * Invented data only (ADR 0010).
 */
describe('/v1/creator-space/content and the agency’s requests', () => {
  let test: TestDb;
  let app: App;
  let server: Server;
  let nora: CreatorId;
  let ines: CreatorId;
  let ownerId = '';
  const cookies: Record<'nora' | 'ines' | 'owner' | 'manager' | 'chatter', string> = {
    nora: '',
    ines: '',
    owner: '',
    manager: '',
    chatter: '',
  };
  const call = (
    method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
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

  async function account(email: string, set: Partial<typeof schema.user.$inferInsert>) {
    const { userId } = await createOwner(app.auth, app.db.db, { email, name: email, password: PASSWORD });
    await test.admin.db.update(schema.user).set(set).where(eq(schema.user.id, userId));
    return { userId, cookie: await signIn(server, email, PASSWORD) };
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
    nora = newId(CreatorIdSchema);
    ines = newId(CreatorIdSchema);
    for (const [id, label] of [
      [nora, 'Nora'],
      [ines, 'Ines'],
    ] as const)
      await test.admin.db
        .insert(schema.creators)
        .values({ id, nameKey: id, displayName: label, timezone: PARIS });
    ({ userId: ownerId } = await createOwner(app.auth, app.db.db, {
      email: 'owner@example.test',
      name: 'Owner',
      password: PASSWORD,
    }));
    cookies.owner = await signIn(server, 'owner@example.test', PASSWORD);
    for (const teamRole of ['manager', 'chatter'] as const) {
      // Both creators are on his list: a manager reaches only those (recette 05/11, reco 8).
      const member = await account(`${teamRole}@example.test`, {
        role: 'operator',
        creatorIds: [nora, ines],
      });
      await test.admin.db.insert(schema.teamMembers).values({
        id: newId(TeamMemberIdSchema),
        userId: member.userId,
        teamRole,
        firstName: 'Prénom',
        lastName: 'Inventé',
        displayName: `Membre ${teamRole}`,
        country: 'BJ',
        timeZone: 'Africa/Porto-Novo',
        joinedOn: '2026-10-01',
      });
      cookies[teamRole] = member.cookie;
    }
    cookies.nora = (await account('nora@example.test', { role: 'creator', creatorIds: [nora] })).cookie;
    cookies.ines = (await account('ines@example.test', { role: 'creator', creatorIds: [ines] })).cookie;
  });

  afterAll(async () => {
    await server.close();
    await app.shutdown();
    await test.close();
  });

  const content = async (who: 'nora' | 'ines' = 'nora') => {
    const response = await call('GET', '/v1/creator-space/content', who);
    expect(response.statusCode, response.body).toBe(200);
    return CreatorContentSchema.parse(response.json());
  };
  const photo = (bytes = 2 * MB) => ({ id: newId(ContentDropFileIdSchema), mime: 'image/jpeg', bytes });
  const video = (bytes = 40 * MB) => ({ id: newId(ContentDropFileIdSchema), mime: 'video/mp4', bytes });
  /** Its receipt, called by hand as the job would: an invented medium kept, or the file refused. */
  const settle = async (fileId: string, outcome: 'kept' | 'refused') => {
    const receipts = createDrizzleReceiptStore(test.service.db);
    await receipts.settle(fileId, { state: 'received' }, new Date(), 'test');
    const sha256 = randomUUID().replaceAll('-', '').padEnd(64, '0');
    await receipts.settle(
      fileId,
      outcome === 'refused'
        ? { state: 'refused', refusal: 'Photo illisible' }
        : {
            state: 'kept',
            media: {
              kind: 'image',
              mime: 'image/jpeg',
              bytes: MB,
              sha256,
              storageKey: `media/${nora}/${sha256}.jpg`,
              durationMs: null,
              uploaded: true,
            },
          },
      new Date(),
      'test',
    );
  };
  const dropRow = async (dropId: string) => {
    const [row] = await test.admin.db
      .select()
      .from(schema.contentDrops)
      .where(eq(schema.contentDrops.id, dropId));
    return row;
  };

  it('opens her content to her alone, and the agency’s side to the owner and a manager', async () => {
    expect(await content()).toEqual({ requests: [], drops: [], redone: [] });
    for (const who of ['owner', 'manager', 'chatter'] as const)
      expect((await call('GET', '/v1/creator-space/content', who)).statusCode).toBe(403);
    expect((await call('GET', `/v1/creators/${nora}/content`, 'manager')).statusCode).toBe(200);
    const chatter = await call('GET', `/v1/creators/${nora}/content`, 'chatter');
    expect(chatter.statusCode).toBe(403);
    expect(chatter.json()).toMatchObject({ error: { code: 'content_drop_forbidden' } });
    expect((await call('GET', `/v1/creators/${nora}/content`, 'nora')).statusCode).toBe(403);
  });

  it('drops once whatever her phone replays, and refuses another content under its id', async () => {
    const drop = {
      id: newId(ContentDropIdSchema),
      category: 'feed_shoot',
      sentence: 'Séance lingerie rouge au salon',
      files: [photo(), photo(), video()],
    };
    const first = await call('POST', '/v1/creator-space/drops', 'nora', drop);
    expect(first.statusCode, first.body).toBe(200);
    const stored = ContentDropSchema.parse(first.json());
    expect(stored).toMatchObject({ state: 'uploading', category: 'feed_shoot', correctedFrom: null });
    expect(stored.files.map((file) => [file.position, file.kind, file.state])).toEqual([
      [0, 'image', 'awaiting'],
      [1, 'image', 'awaiting'],
      [2, 'video', 'awaiting'],
    ]);
    const replay = await call('POST', '/v1/creator-space/drops', 'nora', drop);
    expect(replay.statusCode).toBe(200);
    expect(replay.json()).toEqual(first.json());
    const changed = await call('POST', '/v1/creator-space/drops', 'nora', {
      ...drop,
      sentence: 'Autre chose',
    });
    expect(changed.statusCode).toBe(409);
    expect(changed.json()).toMatchObject({ error: { code: 'content_drop_id_conflict' } });
    // Inès never sees it, and her own id clash is a conflict too.
    expect((await content('ines')).drops).toEqual([]);
    expect((await call('POST', '/v1/creator-space/drops', 'ines', drop)).statusCode).toBe(409);
    expect((await content()).drops.map((one) => one.id)).toContain(drop.id);
  });

  it('refuses a file that does not fit its category before anything is stored, with her sentence', async () => {
    const tooHeavy = photo(31 * MB);
    const response = await call('POST', '/v1/creator-space/drops', 'nora', {
      id: newId(ContentDropIdSchema),
      category: 'instagram_reel',
      files: [video(), tooHeavy],
    });
    expect(response.statusCode).toBe(422);
    const body: unknown = response.json();
    expect(body).toMatchObject({
      error: { code: 'content_drop_format_unprocessable', message: '« Reel Insta » prend un seul fichier' },
    });
    const { refusals } = ContentDropRefusalsSchema.parse(ApiErrorSchema.parse(body).error.details);
    expect(refusals).toEqual([
      { fileId: null, sentence: '« Reel Insta » prend un seul fichier' },
      { fileId: tooHeavy.id, sentence: '« Reel Insta » prend seulement des vidéos' },
    ]);
    const unknownType = await call('POST', '/v1/creator-space/drops', 'nora', {
      id: newId(ContentDropIdSchema),
      category: 'feed_shoot',
      files: [{ id: newId(ContentDropFileIdSchema), mime: 'application/pdf', bytes: MB }],
    });
    expect(unknownType.statusCode).toBe(400);
  });

  it('takes a script only from her request for it, answered once; she may refuse another', async () => {
    const structureId = randomUUID();
    const [owner] = await test.admin.db
      .select({ id: schema.user.id })
      .from(schema.user)
      .where(eq(schema.user.role, 'owner'));
    await test.admin.db
      .insert(schema.scriptStructures)
      .values({ id: structureId, createdBy: owner?.id ?? '' });
    const [version] = await test.admin.db
      .insert(schema.scriptStructureVersions)
      .values({
        id: randomUUID(),
        structureId,
        version: 1,
        name: 'La douche',
        moment: 'night',
        segments: [
          {
            kind: 'stage',
            key: 'douche',
            name: 'Douche',
            intention: 'Elle se dévoile',
            access: 'paid',
            mood: null,
            outfit: null,
            place: null,
            mediaSlots: [{ kind: 'image', optional: false, hint: null }],
            variants: [],
          },
        ],
        updatedBy: owner?.id ?? '',
      })
      .returning({ id: schema.scriptStructureVersions.id });
    const noScript = await call('POST', '/v1/creator-space/drops', 'nora', {
      id: newId(ContentDropIdSchema),
      category: 'script',
      files: [video()],
    });
    expect(noScript.statusCode).toBe(422);
    expect(noScript.json()).toMatchObject({ error: { code: 'content_drop_script_unprocessable' } });
    const asked = {
      id: newId(ContentRequestIdSchema),
      category: 'script',
      dueOn: DUE_ON,
      reason: 'Ton prochain script : la douche',
      structureId,
    };
    const created = await call('POST', `/v1/creators/${nora}/content-requests`, 'manager', asked);
    expect(created.statusCode, created.body).toBe(200);
    // Asked by hand, it shoots its version frozen now (SC-02 lot b).
    expect(ContentRequestSchema.parse(created.json())).toMatchObject({
      state: 'open',
      origin: 'agency',
      dropId: null,
      structureVersionId: version?.id,
    });
    // A script request names its structure, and only it does.
    expect(
      (
        await call('POST', `/v1/creators/${nora}/content-requests`, 'owner', {
          ...asked,
          id: newId(ContentRequestIdSchema),
          structureId: null,
        })
      ).statusCode,
    ).toBe(400);
    // A structure kept for Inès, or archived, is never asked of Nora.
    const kept = randomUUID();
    const archived = randomUUID();
    await test.admin.db.insert(schema.scriptStructures).values([
      { id: kept, createdBy: owner?.id ?? '', reservedCreatorId: ines },
      { id: archived, createdBy: owner?.id ?? '', archivedAt: new Date(Date.now() + 60_000) },
    ]);
    for (const other of [kept, archived, randomUUID()]) {
      const refused = await call('POST', `/v1/creators/${nora}/content-requests`, 'owner', {
        ...asked,
        id: newId(ContentRequestIdSchema),
        structureId: other,
      });
      expect(refused.statusCode, refused.body).toBe(422);
      expect(refused.json()).toMatchObject({ error: { code: 'content_request_structure_unprocessable' } });
    }
    // Never for a day already past where she lives (recette MED-10); the same id replayed still answers.
    const past = await call('POST', `/v1/creators/${nora}/content-requests`, 'owner', {
      ...asked,
      id: newId(ContentRequestIdSchema),
      dueOn: new Date(Date.now() - 2 * 86_400_000).toISOString().slice(0, 10),
    });
    expect(past.statusCode, past.body).toBe(422);
    expect(past.json()).toMatchObject({ error: { code: 'content_request_due_unprocessable' } });
    expect((await call('POST', `/v1/creators/${nora}/content-requests`, 'manager', asked)).statusCode).toBe(
      200,
    );
    const answer = {
      id: newId(ContentDropIdSchema),
      category: 'script',
      requestId: asked.id,
      files: [video(), photo()],
    };
    expect((await call('POST', '/v1/creator-space/drops', 'nora', answer)).statusCode).toBe(200);
    const again = await call('POST', '/v1/creator-space/drops', 'nora', {
      ...answer,
      id: newId(ContentDropIdSchema),
    });
    expect(again.statusCode).toBe(422);
    expect(again.json()).toMatchObject({ error: { code: 'content_drop_request_unprocessable' } });
    const seen = await content();
    expect(seen.requests.find((one) => one.id === asked.id)?.dropId).toBe(answer.id);
    // Answered: no refusal any more. Withdrawn: open again, and she may refuse it.
    expect(
      (await call('POST', `/v1/creator-space/content-requests/${asked.id}/refuse`, 'nora', {})).statusCode,
    ).toBe(409);
    {
      const r = await call('DELETE', `/v1/creator-space/drops/${answer.id}`, 'nora');
      expect(r.statusCode, r.body).toBe(204);
    }
    {
      const r = await call('DELETE', `/v1/creator-space/drops/${answer.id}`, 'nora');
      expect(r.statusCode, r.body).toBe(204);
    }
    const refused = await call('POST', `/v1/creator-space/content-requests/${asked.id}/refuse`, 'nora', {
      reason: 'Pas de douche chez moi cette semaine',
    });
    expect(refused.statusCode, refused.body).toBe(204);
    expect((await content()).requests.find((one) => one.id === asked.id)).toMatchObject({
      state: 'refused',
      refusalReason: 'Pas de douche chez moi cette semaine',
      dropId: null,
    });
    // Closed: the agency no longer cancels it.
    expect(
      (await call('DELETE', `/v1/creators/${nora}/content-requests/${asked.id}`, 'owner')).statusCode,
    ).toBe(409);
  });

  it('lets the agency correct her category, which she sees, and cancel a request she no longer sees', async () => {
    const drop = { id: newId(ContentDropIdSchema), category: 'feed_shoot', files: [photo()] };
    expect((await call('POST', '/v1/creator-space/drops', 'nora', drop)).statusCode).toBe(200);
    const corrected = await call('PATCH', `/v1/creators/${nora}/drops/${drop.id}`, 'manager', {
      category: 'reveal_story',
    });
    expect(corrected.statusCode, corrected.body).toBe(200);
    expect(corrected.json()).toMatchObject({ category: 'reveal_story', correctedFrom: 'feed_shoot' });
    expect((await content()).drops.find((one) => one.id === drop.id)).toMatchObject({
      category: 'reveal_story',
      correctedFrom: 'feed_shoot',
    });
    // A correction that does not fit the files is refused: a Reel takes only videos.
    const reel = await call('PATCH', `/v1/creators/${nora}/drops/${drop.id}`, 'owner', {
      category: 'instagram_reel',
    });
    expect(reel.statusCode).toBe(422);
    // Back to her choice: the mark goes.
    const back = await call('PATCH', `/v1/creators/${nora}/drops/${drop.id}`, 'owner', {
      category: 'feed_shoot',
    });
    expect(back.json()).toMatchObject({ category: 'feed_shoot', correctedFrom: null });
    expect(
      (await call('PATCH', `/v1/creators/${nora}/drops/${drop.id}`, 'chatter', { category: 'mass_dm' }))
        .statusCode,
    ).toBe(403);
    const asked = {
      id: newId(ContentRequestIdSchema),
      category: 'mass_dm',
      dueOn: DUE_ON,
      reason: 'Plus que deux relances en stock',
    };
    expect((await call('POST', `/v1/creators/${nora}/content-requests`, 'owner', asked)).statusCode).toBe(
      200,
    );
    expect((await content()).requests.map((one) => one.id)).toContain(asked.id);
    expect(
      (await call('DELETE', `/v1/creators/${nora}/content-requests/${asked.id}`, 'owner')).statusCode,
    ).toBe(204);
    expect((await content()).requests.map((one) => one.id)).not.toContain(asked.id);
    const agencySide = CreatorContentSchema.parse(
      (await call('GET', `/v1/creators/${nora}/content`, 'owner')).json(),
    );
    expect(agencySide.requests.find((one) => one.id === asked.id)?.state).toBe('cancelled');
  });

  it('lets her withdraw a drop the cleaning blocked (grande recette du 21/11)', async () => {
    const drop = { id: newId(ContentDropIdSchema), category: 'reveal_story', files: [video()] };
    expect((await call('POST', '/v1/creator-space/drops', 'nora', drop)).statusCode).toBe(200);
    await test.admin.db
      .update(schema.contentDrops)
      .set({ state: 'blocked', blockedReason: 'Aucun fichier de ce dépôt n’a pu être gardé' })
      .where(eq(schema.contentDrops.id, drop.id));
    const withdrawn = await call('DELETE', `/v1/creator-space/drops/${drop.id}`, 'nora');
    expect(withdrawn.statusCode, withdrawn.body).toBe(204);
    expect((await content()).drops.map((one) => one.id)).not.toContain(drop.id);
  });

  it('« À refaire » sends her drop back with a sentence; her request opens again with it (trou 7 du 21/11)', async () => {
    const asked = {
      id: newId(ContentRequestIdSchema),
      category: 'feed_shoot',
      dueOn: DUE_ON,
      reason: 'Une séance au salon pour le feed',
    };
    expect((await call('POST', `/v1/creators/${nora}/content-requests`, 'owner', asked)).statusCode).toBe(
      200,
    );
    const first = {
      id: newId(ContentDropIdSchema),
      category: 'feed_shoot',
      requestId: asked.id,
      files: [photo()],
    };
    expect((await call('POST', '/v1/creator-space/drops', 'nora', first)).statusCode).toBe(200);
    const redo = (dropId: string, who: 'owner' | 'manager' | 'chatter' | 'nora', sentence: string) =>
      call('POST', `/v1/creators/${nora}/drops/${dropId}/redo`, who, { sentence });
    expect((await redo(first.id, 'chatter', 'Trop sombre')).statusCode).toBe(403);
    expect((await redo(first.id, 'nora', 'Trop sombre')).statusCode).toBe(403);
    expect((await redo(first.id, 'manager', '   ')).statusCode).toBe(400);
    {
      const r = await redo(first.id, 'manager', 'Trop sombre, refais-la avec plus de lumière');
      expect(r.statusCode, r.body).toBe(204);
    }
    // Replayed, it answers the same and keeps the first sentence.
    expect((await redo(first.id, 'manager', 'Autre chose')).statusCode).toBe(204);
    const seen = (await content()).requests.find((one) => one.id === asked.id);
    expect(seen).toMatchObject({
      state: 'open',
      dropId: null,
      redo: { sentence: 'Trop sombre, refais-la avec plus de lumière' },
    });
    expect((await content()).drops.find((one) => one.id === first.id)?.state ?? 'withdrawn').toBe(
      'withdrawn',
    );
    // She drops again: the sentence goes.
    const again = {
      id: newId(ContentDropIdSchema),
      category: 'feed_shoot',
      requestId: asked.id,
      files: [photo()],
    };
    expect((await call('POST', '/v1/creator-space/drops', 'nora', again)).statusCode).toBe(200);
    expect((await content()).requests.find((one) => one.id === asked.id)).toMatchObject({
      dropId: again.id,
      redo: null,
    });
    // Published, it is out: nothing to redo from here.
    await test.admin.db
      .update(schema.contentDrops)
      .set({ state: 'published' })
      .where(eq(schema.contentDrops.id, again.id));
    expect((await redo(again.id, 'owner', 'Trop tard')).json()).toMatchObject({
      error: { code: 'content_drop_settled_conflict' },
    });
  });

  it('shows her a drop sent back without a request, and lets a drop that kept nothing give way', async () => {
    const story = { id: newId(ContentDropIdSchema), category: 'reveal_story', files: [video()] };
    expect((await call('POST', '/v1/creator-space/drops', 'nora', story)).statusCode).toBe(200);
    expect(
      (await call('POST', `/v1/creators/${nora}/drops/${story.id}/redo`, 'owner', { sentence: 'C’est flou' }))
        .statusCode,
    ).toBe(204);
    const back = (await content()).redone.find((one) => one.dropId === story.id);
    expect([back?.category, back?.redo.sentence]).toEqual(['reveal_story', 'C’est flou']);
    // Another creator never reads it.
    expect((await content('ines')).redone).toEqual([]);

    const asked = {
      id: newId(ContentRequestIdSchema),
      category: 'feed_video',
      dueOn: DUE_ON,
      reason: 'Une vidéo verticale pour le feed',
    };
    expect((await call('POST', `/v1/creators/${nora}/content-requests`, 'owner', asked)).statusCode).toBe(
      200,
    );
    const lost = {
      id: newId(ContentDropIdSchema),
      category: 'feed_video',
      requestId: asked.id,
      files: [video()],
    };
    expect((await call('POST', '/v1/creator-space/drops', 'nora', lost)).statusCode).toBe(200);
    // The cleaning kept none of its files: blocked, the request is hers to answer again.
    await test.admin.db
      .update(schema.contentDrops)
      .set({ state: 'blocked', blockedReason: 'Aucun fichier de ce dépôt n’a pu être gardé' })
      .where(eq(schema.contentDrops.id, lost.id));
    expect((await content()).requests.find((one) => one.id === asked.id)).toMatchObject({
      dropId: null,
      redo: { sentence: 'Aucun fichier de ce dépôt n’a pu être gardé' },
    });
    const again = {
      id: newId(ContentDropIdSchema),
      category: 'feed_video',
      requestId: asked.id,
      files: [video()],
    };
    const r = await call('POST', '/v1/creator-space/drops', 'nora', again);
    expect(r.statusCode, r.body).toBe(200);
    const [gone] = await test.admin.db
      .select()
      .from(schema.contentDrops)
      .where(eq(schema.contentDrops.id, lost.id));
    expect(gone?.state).toBe('withdrawn');
    expect((await content()).requests.find((one) => one.id === asked.id)).toMatchObject({
      dropId: again.id,
      redo: null,
    });
  });

  it('« À refaire » on one medium: she replaces it where it is, its receipt settles the drop again (trou 7 du 21/11)', async () => {
    const first = photo();
    const second = photo();
    const seance = { id: newId(ContentDropIdSchema), category: 'feed_shoot', files: [first, second] };
    expect((await call('POST', '/v1/creator-space/drops', 'nora', seance)).statusCode).toBe(200);
    // Not received yet: nothing to ask again.
    const redoFile = (
      fileId: string,
      who: 'owner' | 'manager' | 'chatter' | 'nora',
      sentence = 'Trop sombre',
    ) => call('POST', `/v1/creators/${nora}/drops/${seance.id}/files/${fileId}/redo`, who, { sentence });
    expect((await redoFile(first.id, 'owner')).statusCode).toBe(409);
    // The cleaning refused the second, kept nothing of the first here (a refusal stands for a medium in this test).
    await test.admin.db
      .update(schema.contentDropFiles)
      .set({ state: 'refused', refusal: 'Photo illisible' })
      .where(eq(schema.contentDropFiles.dropId, seance.id));
    await test.admin.db
      .update(schema.contentDrops)
      .set({ state: 'blocked', blockedReason: 'Aucun fichier de ce dépôt n’a pu être gardé' })
      .where(eq(schema.contentDrops.id, seance.id));
    expect((await redoFile(first.id, 'chatter')).statusCode).toBe(403);
    expect((await redoFile(first.id, 'nora')).statusCode).toBe(403);
    expect((await redoFile(first.id, 'manager')).statusCode, 'manager').toBe(204);
    expect((await redoFile(first.id, 'owner', 'Autre chose')).statusCode).toBe(204);
    const asked = (await content()).drops.find((one) => one.id === seance.id);
    expect(asked?.files.find((one) => one.id === first.id)?.redo?.sentence).toBe('Trop sombre');
    // Its archive waits for her replacement.
    await test.admin.db
      .update(schema.contentDrops)
      .set({ state: 'ready', blockedReason: null })
      .where(eq(schema.contentDrops.id, seance.id));
    const archive = await call('GET', `/v1/creators/${nora}/drops/${seance.id}/export`, 'owner');
    expect(archive.statusCode).toBe(422);
    expect(archive.json()).toMatchObject({ error: { details: { reason: 'redo_pending' } } });

    const replace = (fileId: string, file: { id: string; mime: string; bytes: number }) =>
      call('POST', `/v1/creator-space/drops/${seance.id}/files/${fileId}/replace`, 'nora', file);
    // A vocal never stands in a séance.
    const vocal = { id: newId(ContentDropFileIdSchema), mime: 'audio/mpeg', bytes: MB };
    expect((await replace(first.id, vocal)).statusCode).toBe(422);
    // Another creator: not found, nothing replaced.
    const hers = await call(
      'POST',
      `/v1/creator-space/drops/${seance.id}/files/${first.id}/replace`,
      'ines',
      photo(),
    );
    expect(hers.statusCode, hers.body).toBe(404);
    const better = photo();
    const replaced = await replace(first.id, better);
    expect(replaced.statusCode, replaced.body).toBe(200);
    const drop = ContentDropSchema.parse(replaced.json());
    // The drop does not move: the receipt of the new file settles it.
    expect(drop.state).toBe('ready');
    expect(drop.files.map((one) => [one.id, one.state, one.redo])).toEqual([
      [better.id, 'awaiting', null],
      [second.id, 'refused', null],
    ]);
    // Its archive waits for the new medium too.
    const waiting = await call('GET', `/v1/creators/${nora}/drops/${seance.id}/export`, 'owner');
    expect(waiting.json()).toMatchObject({ error: { details: { reason: 'redo_pending' } } });
    // Replayed: the same drop. Another file under its id: a conflict.
    expect((await replace(first.id, better)).statusCode).toBe(200);
    expect((await replace(first.id, { ...better, bytes: better.bytes + 1 })).statusCode).toBe(409);
    // The refused one is hers to replace too; the new one, on its way, is not.
    const other = photo();
    expect((await replace(second.id, other)).statusCode).toBe(200);
    expect((await replace(better.id, photo())).statusCode).toBe(409);
    // Its bytes go up in a drop that stays ready meanwhile.
    const upload = await call(
      'POST',
      `/v1/creator-space/drops/${seance.id}/files/${better.id}/upload`,
      'nora',
    );
    expect(upload.statusCode, upload.body).not.toBe(409);
    // Both refused again: blocked; one kept: ready again.
    await settle(better.id, 'refused');
    expect(await dropRow(seance.id)).toMatchObject({ state: 'ready' });
    await settle(other.id, 'refused');
    expect(await dropRow(seance.id)).toMatchObject({ state: 'blocked' });
    const fresh = photo();
    expect((await replace(other.id, fresh)).statusCode).toBe(200);
    await settle(fresh.id, 'kept');
    expect(await dropRow(seance.id)).toMatchObject({ state: 'ready', blockedReason: null });
  });

  it('never lets the team say a public Reveal output went out unread or explicit (recette L08-B01)', async () => {
    const shot = photo();
    const story = { id: newId(ContentDropIdSchema), category: 'reveal_story', files: [shot] };
    expect((await call('POST', '/v1/creator-space/drops', 'nora', story)).statusCode).toBe(200);
    await settle(shot.id, 'kept');
    expect(await dropRow(story.id)).toMatchObject({ state: 'ready' });
    const confirm = () => call('POST', `/v1/creators/${nora}/drops/${story.id}/export/confirm`, 'owner');
    // No validated description: refused, with the sentence the screen says.
    const unread = await confirm();
    expect(unread.statusCode, unread.body).toBe(422);
    const refusal = ApiErrorSchema.parse(unread.json()).error;
    expect(refusal.details).toMatchObject({ reason: 'not_described_for_public' });
    expect(refusal.message).toContain('valide d’abord la description');
    const [file] = await test.admin.db
      .select()
      .from(schema.contentDropFiles)
      .where(eq(schema.contentDropFiles.id, shot.id));
    const describe = async (intensity: string, validated: boolean) =>
      test.admin.db.insert(schema.mediaDescriptions).values({
        id: randomUUID(),
        creatorId: nora,
        mediaAssetId: file?.mediaAssetId ?? '',
        vocabularyVersion: 'test',
        content: { detailed: 'Une photo inventée', intensity },
        model: 'vision-test',
        // One description per describer and medium: each row its own (`media_descriptions_drop_unique`).
        promptHash: `drop-test-${intensity}`,
        ...(validated ? { validatedBy: ownerId, validatedAt: new Date() } : {}),
      });
    // Described but not validated yet: still refused.
    await describe('soft', false);
    expect((await confirm()).json()).toMatchObject({
      error: { details: { reason: 'not_described_for_public' } },
    });
    // Validated, but more than suggestive: never in public.
    await describe('explicit', true);
    const explicit = await confirm();
    expect(explicit.statusCode).toBe(422);
    expect(explicit.json()).toMatchObject({ error: { details: { reason: 'too_explicit_for_public' } } });
    expect(await dropRow(story.id)).toMatchObject({ exportedAt: null });
    // A newer validated description says suggestive: it goes out.
    await new Promise((resolve) => setTimeout(resolve, 5));
    await describe('suggestive', true);
    const out = await confirm();
    expect(out.statusCode, out.body).toBe(200);
    expect((await dropRow(story.id))?.exportedAt).not.toBeNull();
  });

  it('asks a medium of a script already copied into Reveal again: it is to copy again once its new one is kept', async () => {
    const reel = video();
    // An invented sent script, copied into Reveal, whose video the cleaning refused.
    const [owner] = await test.admin.db
      .select({ id: schema.user.id })
      .from(schema.user)
      .where(eq(schema.user.email, 'owner@example.test'));
    const structureId = randomUUID();
    const requestId = newId(ContentRequestIdSchema);
    const drop = { id: newId(ContentDropIdSchema) };
    await test.admin.db
      .insert(schema.scriptStructures)
      .values({ id: structureId, createdBy: owner?.id ?? '' });
    await test.admin.db.insert(schema.contentRequests).values({
      id: requestId,
      creatorId: nora,
      category: 'script',
      dueOn: DUE_ON,
      reason: 'Un script inventé',
      structureId,
      origin: 'agency',
      createdBy: owner?.id,
    });
    await test.admin.db.insert(schema.contentDrops).values({
      id: drop.id,
      creatorId: nora,
      category: 'script',
      requestId,
      scriptNumber: 901,
      state: 'ready',
      exportedAt: new Date(),
      exportedBy: owner?.id,
      createdBy: owner?.id ?? '',
    });
    await test.admin.db.insert(schema.contentDropFiles).values({
      ...reel,
      creatorId: nora,
      dropId: drop.id,
      position: 0,
      kind: 'video',
      state: 'refused',
      refusal: 'Vidéo floue',
      slotKey: 'salon::0',
    });
    expect(
      (
        await call('POST', `/v1/creators/${nora}/drops/${drop.id}/files/${reel.id}/redo`, 'owner', {
          sentence: 'Floue',
        })
      ).statusCode,
    ).toBe(204);
    const again = video();
    const r = await call(
      'POST',
      `/v1/creator-space/drops/${drop.id}/files/${reel.id}/replace`,
      'nora',
      again,
    );
    expect(r.statusCode, r.body).toBe(200);
    // Still copied while the new video is on its way; its receipt takes « Copié dans Reveal » off.
    expect(ContentDropSchema.parse(r.json()).exportedAt).not.toBeNull();
    await settle(again.id, 'kept');
    expect(await dropRow(drop.id)).toMatchObject({ state: 'ready', exportedAt: null, exportedBy: null });
    // Copied again. A step she changed while filling it is no replacement: its late receipt leaves the copy alone.
    const copied = new Date();
    await test.admin.db
      .update(schema.contentDrops)
      .set({ exportedAt: copied, exportedBy: owner?.id })
      .where(eq(schema.contentDrops.id, drop.id));
    const swapped = video();
    const late = video();
    await test.admin.db.insert(schema.contentDropFiles).values([
      {
        ...swapped,
        creatorId: nora,
        dropId: drop.id,
        position: 1,
        kind: 'video',
        slotKey: 'salon::1',
        replacedAt: copied,
      },
      {
        ...late,
        creatorId: nora,
        dropId: drop.id,
        position: 1,
        kind: 'video',
        slotKey: 'salon::1',
        state: 'received',
      },
    ]);
    await settle(late.id, 'kept');
    expect((await dropRow(drop.id))?.exportedAt).toEqual(copied);
    // A drop of another kind, published, is out: never asked again.
    const story = { id: newId(ContentDropIdSchema), category: 'reveal_story', files: [video()] };
    expect((await call('POST', '/v1/creator-space/drops', 'nora', story)).statusCode).toBe(200);
    await test.admin.db
      .update(schema.contentDrops)
      .set({ state: 'ready', exportedAt: new Date(), exportedBy: owner?.id })
      .where(eq(schema.contentDrops.id, story.id));
    await test.admin.db
      .update(schema.contentDropFiles)
      .set({ state: 'refused', refusal: 'Vidéo floue' })
      .where(eq(schema.contentDropFiles.dropId, story.id));
    const [storyFile] = await test.admin.db
      .select({ id: schema.contentDropFiles.id })
      .from(schema.contentDropFiles)
      .where(eq(schema.contentDropFiles.dropId, story.id));
    expect(
      (
        await call(
          'POST',
          `/v1/creators/${nora}/drops/${story.id}/files/${storyFile?.id ?? ''}/redo`,
          'owner',
          { sentence: 'Floue' },
        )
      ).statusCode,
    ).toBe(409);
  });

  it('never lets her withdraw what is already scheduled; the agency drops for her', async () => {
    const drop = { id: newId(ContentDropIdSchema), category: 'telegram_post', files: [video()] };
    const byAgency = await call('POST', `/v1/creators/${nora}/drops`, 'owner', drop);
    expect(byAgency.statusCode, byAgency.body).toBe(200);
    await test.admin.db
      .update(schema.contentDrops)
      .set({ state: 'scheduled' })
      .where(eq(schema.contentDrops.id, drop.id));
    const withdrawn = await call('DELETE', `/v1/creator-space/drops/${drop.id}`, 'nora');
    expect(withdrawn.statusCode).toBe(409);
    expect(withdrawn.json()).toMatchObject({ error: { code: 'content_drop_settled_conflict' } });
    expect((await call('DELETE', `/v1/creators/${nora}/drops/${drop.id}`, 'manager')).statusCode).toBe(204);
    expect((await content()).drops.map((one) => one.id)).not.toContain(drop.id);
  });
});
