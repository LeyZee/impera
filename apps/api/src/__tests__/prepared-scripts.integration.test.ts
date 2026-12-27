import { randomBytes } from 'node:crypto';

import {
  CreatorIdSchema,
  MediaAssetIdSchema,
  newId,
  PlatformAccountIdSchema,
  PreparedScriptIdSchema,
  PreparedScriptListSchema,
  PreparedScriptViewSchema,
  TeamMemberIdSchema,
  type CreatorId,
  type PlatformAccountId,
  type PreparedScriptContent,
} from '@impera/contracts';
import { and, eq, schema } from '@impera/db';
import { createTestDb, type TestDb } from '@impera/db/testing';
import type { LlmGateway, ScriptTextsInput } from '@impera/llm';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { z } from 'zod';

import { createOwner } from '../auth';
import { createApp, type App } from '../composition-root';
import { createLogger } from '../logger';
import { buildServer, type Server } from '../server';

import { fixedComposer } from './support/composer';
import { testConfig } from './support/config';
import { META } from './support/llm';
import { activateDemoPersona } from './support/persona';
import { DASHBOARD_ORIGIN, signIn } from './support/sign-in';

const SESSION_KEYS = `v1:${randomBytes(32).toString('base64')}`;
const PASSWORD = 'correct horse battery';
const PARIS = 'Europe/Paris';

const ErrorSchema = z.object({ error: z.object({ code: z.string() }) });

/** Invented keys: a UUID per step and branch. */
const key = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

/** Two steps, the second paid; its media `media_01` and `media_02` of her vault. Invented texts only (ADR 0010). */
const CONTENT: PreparedScriptContent = {
  name: 'Soirée inventée',
  description: 'Un soir de pluie inventé.',
  moment: 'night',
  steps: [1, 2].map((n) => ({
    key: key(100 + n),
    rhythm: 3,
    branches: [
      {
        key: key(n),
        condition: null,
        teaser: 'Accroche inventée',
        offerText: 'Texte d’offre inventé',
        media: [{ ref: `media_0${String(n)}` }],
        afterMedia: { justAfter: '', unread: '', readNotBought: '' },
        priceMinor: n === 1 ? 0 : 1500,
        currency: 'EUR',
      },
    ],
  })),
};

/**
 * Her scripts in preparation (ADR 0112 §§ 20-22) through the real routes and tables: created under the client's id,
 * saved on a revision, made « prêt à copier » only without a gap. The owner and the active managers of her list read
 * and write them; a chatter of her list gets the same 404 for a script that exists and one that does not, her own
 * account and the manager of another creator a 403. Invented data only.
 */
describe('the scripts in preparation', () => {
  let test: TestDb;
  let app: App;
  let server: Server;
  let nora: CreatorId;
  let ines: CreatorId;
  let noraAccount: PlatformAccountId;
  let inesAccount: PlatformAccountId;
  const ids: Record<'owner' | 'manager' | 'chatter' | 'nora' | 'other', string> = {
    owner: '',
    manager: '',
    chatter: '',
    nora: '',
    other: '',
  };

  async function account(email: string, set: Partial<typeof schema.user.$inferInsert>) {
    const { userId } = await createOwner(app.auth, app.db.db, { email, name: email, password: PASSWORD });
    await test.admin.db.update(schema.user).set(set).where(eq(schema.user.id, userId));
    return userId;
  }

  type Who = keyof typeof ids;
  /** One sign-in per person: the sign-in is rate-limited per account. */
  const cookies = new Map<Who, string>();
  async function cookieOf(who: Who): Promise<string> {
    const known = cookies.get(who);
    if (known !== undefined) return known;
    const cookie = await signIn(server, `${who}@example.test`, PASSWORD);
    cookies.set(who, cookie);
    return cookie;
  }
  const call = async (who: Who, method: 'GET' | 'POST' | 'PUT', url: string, payload?: object) =>
    server.inject({
      method,
      url,
      headers: { cookie: await cookieOf(who), origin: DASHBOARD_ORIGIN },
      ...(payload === undefined ? {} : { payload }),
    });
  const base = (creatorId: CreatorId) => `/v1/creators/${creatorId}/prepared-scripts`;
  const codeOf = (body: string) => ErrorSchema.parse(JSON.parse(body)).error.code;

  /** Lyah's answers for « Écrire les textes », in order, and what she was asked: never a real call. */
  const textsAnswers: string[] = [];
  const textsAsked: ScriptTextsInput[] = [];
  const textsVoice: Pick<LlmGateway, 'writeScriptTexts'> = {
    writeScriptTexts: (input) => {
      textsAsked.push(input);
      const offerText = textsAnswers.shift() ?? 'Une offre inventée';
      return Promise.resolve({
        ok: true,
        value: {
          output: {
            teaser: 'Un teaser inventé',
            offerText,
            justAfter: 'Alors ?',
            unread: 'Pas lu ?',
            readNotBought: 'Tu hésites ?',
          },
          meta: META,
        },
      });
    },
  };

  async function vaultMedia(ref: string, kind: 'image' | 'video'): Promise<void> {
    await test.admin.db.insert(schema.mediaPlatformRefs).values({
      id: newId(z.uuid()),
      creatorId: nora,
      platform: 'reveal',
      platformAccountId: noraAccount,
      platformMediaId: ref,
      kind,
      folderPosition: 0,
      platformCreatedAt: new Date('2026-11-01T20:00:00Z'),
      lastSyncedAt: new Date('2026-11-01T20:00:00Z'),
    });
  }

  /** Her media read and described, the description validated by the owner. */
  async function describe_(ref: string): Promise<void> {
    const asset = newId(MediaAssetIdSchema);
    await test.admin.db.insert(schema.mediaAssets).values({
      id: asset,
      creatorId: nora,
      kind: 'image',
      origin: 'creator',
      storageKey: `test/${asset}`,
      mime: 'image/jpeg',
      bytes: 1000,
      sha256: asset,
    });
    await test.admin.db.insert(schema.mediaDescriptions).values({
      id: newId(z.uuid()),
      creatorId: nora,
      mediaAssetId: asset,
      vocabularyVersion: '1',
      content: { detailed: 'Une photo inventée.' },
      model: 'test',
      promptHash: 'test',
      validatedBy: ids.owner,
      validatedAt: new Date(),
    });
    await test.admin.db
      .update(schema.mediaPlatformRefs)
      .set({ mediaAssetId: asset })
      .where(
        and(
          eq(schema.mediaPlatformRefs.platformAccountId, noraAccount),
          eq(schema.mediaPlatformRefs.platformMediaId, ref),
        ),
      );
  }

  beforeAll(async () => {
    test = await createTestDb(inject('pgSuperuserUrl'));
    const config = testConfig({
      DATABASE_URL: test.appUrl,
      DATABASE_SERVICE_URL: test.serviceUrl,
      SESSION_ENCRYPTION_KEYS: SESSION_KEYS,
    });
    const logger = createLogger(config);
    app = await createApp(config, logger, { composer: fixedComposer, scriptTextsVoice: textsVoice });
    server = await buildServer({ config, logger, routes: app.routes, readiness: app.readiness });
    nora = newId(CreatorIdSchema);
    ines = newId(CreatorIdSchema);
    noraAccount = newId(PlatformAccountIdSchema);
    inesAccount = newId(PlatformAccountIdSchema);
    for (const [id, label, accountId] of [
      [nora, 'Nora', noraAccount],
      [ines, 'Ines', inesAccount],
    ] as const) {
      await test.admin.db
        .insert(schema.creators)
        .values({ id, nameKey: id, displayName: label, timezone: PARIS });
      await test.admin.db.insert(schema.platformAccounts).values({
        id: accountId,
        creatorId: id,
        platform: 'reveal',
        handle: `compte_${label.toLowerCase()}`,
        sessionState: 'none',
      });
    }
    ids.owner = (
      await createOwner(app.auth, app.db.db, {
        email: 'owner@example.test',
        name: 'Owner',
        password: PASSWORD,
      })
    ).userId;
    for (const [who, teamRole, creatorId] of [
      ['manager', 'manager', nora],
      ['chatter', 'chatter', nora],
      ['other', 'manager', ines],
    ] as const) {
      ids[who] = await account(`${who}@example.test`, { role: 'operator', creatorIds: [creatorId] });
      await test.admin.db.insert(schema.teamMembers).values({
        id: newId(TeamMemberIdSchema),
        userId: ids[who],
        teamRole,
        firstName: 'Prénom',
        lastName: 'Inventé',
        displayName: `Membre ${who}`,
        country: 'BJ',
        timeZone: 'Africa/Porto-Novo',
        joinedOn: '2026-10-01',
      });
    }
    ids.nora = await account('nora@example.test', { role: 'creator', creatorIds: [nora] });
    await vaultMedia('media_01', 'image');
    await vaultMedia('media_02', 'image');
  });

  afterAll(async () => {
    await server.close();
    await app.shutdown();
    await test.close();
  });

  it('creates a script under the client’s id, replays the same send, refuses another content on that id', async () => {
    const id = newId(PreparedScriptIdSchema);
    const body = { id, platformAccountId: noraAccount, content: CONTENT };
    const created = await call('manager', 'POST', base(nora), body);
    expect(created.statusCode).toBe(201);
    const view = PreparedScriptViewSchema.parse(created.json());
    expect(view).toMatchObject({
      state: 'editing',
      revision: 1,
      matchedPlatformScriptId: null,
      copyDifferences: null,
    });
    // Both media listed by her vault, neither described yet.
    expect(view.gaps.map((gap) => [gap.code, gap.step])).toEqual([
      ['media_not_described', 0],
      ['media_not_described', 1],
    ]);
    expect((await call('manager', 'POST', base(nora), body)).statusCode).toBe(200);
    const other = await call('manager', 'POST', base(nora), {
      ...body,
      content: { ...CONTENT, name: 'Autre' },
    });
    expect(other.statusCode).toBe(409);
    expect(codeOf(other.body)).toBe('prepared_script_conflict');
    const audit = await test.admin.db
      .select({ action: schema.auditLog.action })
      .from(schema.auditLog)
      .where(eq(schema.auditLog.entityId, id));
    expect(audit.map((row) => row.action)).toEqual(['prepared_script.created']);
  });

  it('refuses an id another creator holds, with a conflict and not a failure', async () => {
    const id = newId(PreparedScriptIdSchema);
    expect(
      (await call('owner', 'POST', base(nora), { id, platformAccountId: noraAccount, content: CONTENT }))
        .statusCode,
    ).toBe(201);
    // Hidden from Inès's side by Nora's RLS: only the key finds it.
    const taken = await call('owner', 'POST', base(ines), {
      id,
      platformAccountId: inesAccount,
      content: CONTENT,
    });
    expect(taken.statusCode).toBe(409);
    expect(codeOf(taken.body)).toBe('prepared_script_conflict');
  });

  it('refuses an account that is not one of hers', async () => {
    const response = await call('owner', 'POST', base(nora), {
      id: newId(PreparedScriptIdSchema),
      platformAccountId: inesAccount,
      content: CONTENT,
    });
    expect(response.statusCode).toBe(400);
    expect(codeOf(response.body)).toBe('prepared_script_account_invalid');
  });

  it('becomes « prêt à copier » only without a gap, on the revision the person saw', async () => {
    const id = newId(PreparedScriptIdSchema);
    expect(
      (await call('owner', 'POST', base(nora), { id, platformAccountId: noraAccount, content: CONTENT }))
        .statusCode,
    ).toBe(201);
    const ready = () => call('owner', 'POST', `${base(nora)}/${id}/ready`, { basedOnRevision: 1 });
    const refused = await ready();
    expect(refused.statusCode).toBe(422);
    expect(codeOf(refused.body)).toBe('prepared_script_gaps_unprocessable');
    // Described since: the gaps are counted at each read, without a save.
    await describe_('media_01');
    await describe_('media_02');
    const accepted = await ready();
    expect(accepted.statusCode).toBe(200);
    expect(PreparedScriptViewSchema.parse(accepted.json())).toMatchObject({
      state: 'ready_to_copy',
      revision: 2,
      gaps: [],
      // Not copied into Reveal yet: no native script of its name.
      copyDifferences: [{ code: 'name_not_found' }],
      matchedAt: null,
    });
    // An import lists another script of her account: its date says the verdict is that import's (audit 06/12).
    const importedAt = new Date('2026-12-06T10:00:00Z');
    await test.admin.db.insert(schema.platformScripts).values({
      id: newId(z.uuid()),
      creatorId: nora,
      platformAccountId: noraAccount,
      platformScriptRef: 'sequence_autre_inventee',
      name: 'Autre soirée inventée',
      fingerprint: 'empreinte-autre-inventee',
      syncedAt: importedAt,
      versionAt: importedAt,
    });
    const afterImport = PreparedScriptViewSchema.parse(
      (await call('owner', 'GET', `${base(nora)}/${id}`)).json(),
    );
    expect(afterImport.lastImportAt).not.toBeNull();
    expect(afterImport.copyDifferences).toEqual([{ code: 'name_not_found' }]);
    // A save on an old revision is refused; on the current one it goes back to editing.
    const stale = await call('manager', 'PUT', `${base(nora)}/${id}`, {
      basedOnRevision: 1,
      content: CONTENT,
    });
    expect(stale.statusCode).toBe(409);
    expect(codeOf(stale.body)).toBe('prepared_script_stale_conflict');
    const saved = await call('manager', 'PUT', `${base(nora)}/${id}`, {
      basedOnRevision: 2,
      content: { ...CONTENT, name: 'Soirée renommée' },
    });
    expect(saved.statusCode).toBe(200);
    expect(PreparedScriptViewSchema.parse(saved.json())).toMatchObject({
      state: 'editing',
      revision: 3,
      content: { name: 'Soirée renommée' },
    });
  });

  it('never lets a paid step sell a media offered once (ADR 0145 § 2)', async () => {
    const id = newId(PreparedScriptIdSchema);
    expect(
      (await call('owner', 'POST', base(nora), { id, platformAccountId: noraAccount, content: CONTENT }))
        .statusCode,
    ).toBe(201);
    const offered = (ref: string, at: Date | null) =>
      test.admin.db
        .update(schema.mediaPlatformRefs)
        .set({ sentForFreeAt: at })
        .where(
          and(
            eq(schema.mediaPlatformRefs.platformAccountId, noraAccount),
            eq(schema.mediaPlatformRefs.platformMediaId, ref),
          ),
        );
    const gaps = async () =>
      PreparedScriptViewSchema.parse((await call('manager', 'GET', `${base(nora)}/${id}`)).json()).gaps.map(
        (gap) => [gap.code, gap.step],
      );
    // The offered step's media, sent for free: nothing sold, nothing said.
    await offered('media_01', new Date());
    expect(await gaps()).toEqual([]);
    // The paid step's: never sold again, « prêt à copier » refused.
    await offered('media_02', new Date());
    expect(await gaps()).toEqual([['media_offered', 1]]);
    const refused = await call('owner', 'POST', `${base(nora)}/${id}/ready`, { basedOnRevision: 1 });
    expect(refused.statusCode).toBe(422);
    await offered('media_01', null);
    await offered('media_02', null);
    expect(await gaps()).toEqual([]);
  });

  it('closes a script an import recognised: no save, no state changed', async () => {
    const id = newId(PreparedScriptIdSchema);
    await call('owner', 'POST', base(nora), { id, platformAccountId: noraAccount, content: CONTENT });
    // The recognition is lot 2's: set here as the service role would, its native script invented.
    const platformScriptId = newId(z.uuid());
    await test.admin.db.insert(schema.platformScripts).values({
      id: platformScriptId,
      creatorId: nora,
      platformAccountId: noraAccount,
      platformScriptRef: 'sequence_inventee',
      name: 'Soirée inventée',
      fingerprint: 'empreinte-inventee',
      syncedAt: new Date(),
      versionAt: new Date(),
    });
    await test.admin.db
      .update(schema.preparedScripts)
      .set({ state: 'matched', matchedPlatformScriptId: platformScriptId, matchedAt: new Date() })
      .where(eq(schema.preparedScripts.id, id));
    // Recognised: the screen says when, and no import date is kept for a script no longer waiting.
    const recognised = PreparedScriptViewSchema.parse(
      (await call('owner', 'GET', `${base(nora)}/${id}`)).json(),
    );
    expect(recognised.matchedAt).not.toBeNull();
    expect(recognised.lastImportAt).toBeNull();
    const save = await call('owner', 'PUT', `${base(nora)}/${id}`, { basedOnRevision: 1, content: CONTENT });
    expect(save.statusCode).toBe(409);
    expect(codeOf(save.body)).toBe('prepared_script_closed_conflict');
    const back = await call('owner', 'POST', `${base(nora)}/${id}/editing`, { basedOnRevision: 1 });
    expect(codeOf(back.body)).toBe('prepared_script_closed_conflict');
  });

  it('gives a job each native script with the script of ours it copies, or none (ADR 0161 § 5)', async () => {
    const native = async (name: string) => {
      const id = newId(z.uuid());
      await test.admin.db.insert(schema.platformScripts).values({
        id,
        creatorId: nora,
        platformAccountId: noraAccount,
        platformScriptRef: `sequence_${id}`,
        name,
        fingerprint: `empreinte-${id}`,
        syncedAt: new Date(),
        versionAt: new Date(),
      });
      return id;
    };
    const ours = newId(PreparedScriptIdSchema);
    await call('owner', 'POST', base(nora), { id: ours, platformAccountId: noraAccount, content: CONTENT });
    const copy = await native('Soirée inventée');
    // A native script of an earlier tool, never prepared here: it carries none.
    const foreign = await native('Ancien script inventé');
    await test.admin.db
      .update(schema.preparedScripts)
      .set({ state: 'matched', matchedPlatformScriptId: copy, matchedAt: new Date() })
      .where(eq(schema.preparedScripts.id, ours));
    const scripts = await app.modules.scripts.forJobs.accountScripts(nora, noraAccount);
    expect(scripts.find((each) => each.id === copy)?.ours).toEqual({
      preparedScriptId: ours,
      offered: true,
      description: 'Un soir de pluie inventé.',
      moment: 'night',
      // Each step carries its rhythm and the agency's texts (ADR 0112 § 4, § 9 bis); none written here but the teaser.
      steps: [0, 1500].map((priceMinor) => ({
        rhythm: 3,
        branches: [
          {
            priceMinor,
            currency: 'EUR',
            teaser: 'Accroche inventée',
            afterMedia: { justAfter: '', unread: '', readNotBought: '' },
          },
        ],
      })),
    });
    expect(scripts.find((each) => each.id === foreign)?.ours).toBeNull();
  });

  it('lets Lyah write one branch’s texts, saving nothing, never with a price (ADR 0100)', async () => {
    const id = newId(PreparedScriptIdSchema);
    const created = await call('owner', 'POST', base(nora), {
      id,
      platformAccountId: noraAccount,
      content: CONTENT,
    });
    expect(created.statusCode).toBe(201);
    const url = `${base(nora)}/${id}/branch-texts`;
    const paid = { content: CONTENT, branchKey: key(2) };
    await vaultMedia('media_09', 'image');
    const blind = {
      ...CONTENT,
      steps: [
        CONTENT.steps[0],
        {
          ...CONTENT.steps[1],
          branches: [{ ...CONTENT.steps[1]?.branches[0], media: [{ ref: 'media_09' }] }],
        },
      ],
    };
    // A media the vault does not describe: nothing is asked of Lyah.
    const notTold = await call('owner', 'POST', url, { content: blind, branchKey: key(2) });
    expect(codeOf(notTold.body)).toBe('branch_texts_media_unprocessable');
    await describe_('media_01');
    await describe_('media_02');
    const noPersona = await call('manager', 'POST', url, paid);
    expect(codeOf(noPersona.body)).toBe('branch_texts_persona_unprocessable');
    expect(textsAsked).toHaveLength(0);

    await activateDemoPersona(app, nora);
    textsAnswers.push('Seulement 15 € ce soir', 'Une offre sans prix');
    const written = await call('manager', 'POST', url, paid);
    expect(written.statusCode).toBe(200);
    expect(written.json()).toEqual({
      teaser: 'Un teaser inventé',
      offerText: 'Une offre sans prix',
      afterMedia: { justAfter: 'Alors ?', unread: 'Pas lu ?', readNotBought: 'Tu hésites ?' },
    });
    // Asked twice, the second time told why; the amount of the step never reaches her, and her media's description does.
    expect(textsAsked).toHaveLength(2);
    expect(textsAsked[0]?.refusedBy).toBeUndefined();
    // The code's own rule, and the persona's guard of a price outside an offer.
    expect(textsAsked[1]?.refusedBy).toEqual(['price', 'price_outside_offer']);
    expect(JSON.stringify(textsAsked)).not.toContain('1500');
    expect(textsAsked[0]?.branch.media[0]?.description).toBe('Une photo inventée.');
    // Nothing saved: the script reads as before.
    const read = PreparedScriptViewSchema.parse((await call('owner', 'GET', `${base(nora)}/${id}`)).json());
    expect(read.content.steps[1]?.branches[0]?.offerText).toBe('Texte d’offre inventé');
    // A chatter of her list gets the 404 of a script that does not exist.
    expect((await call('chatter', 'POST', url, paid)).statusCode).toBe(404);
    // The manager of another creator stops at her list, as for any of her scripts; nothing is asked of Lyah.
    const asked = textsAsked.length;
    expect([403, 404]).toContain((await call('other', 'POST', url, paid)).statusCode);
    // A media of another creator's account slipped into the body is not in her vault: refused before any call.
    await test.admin.db.insert(schema.mediaPlatformRefs).values({
      id: newId(z.uuid()),
      creatorId: ines,
      platform: 'reveal',
      platformAccountId: inesAccount,
      platformMediaId: 'media_ines',
      kind: 'image',
      folderPosition: 0,
      platformCreatedAt: new Date('2026-11-01T20:00:00Z'),
      lastSyncedAt: new Date('2026-11-01T20:00:00Z'),
    });
    const foreign = {
      ...CONTENT,
      steps: [
        CONTENT.steps[0],
        {
          ...CONTENT.steps[1],
          branches: [{ ...CONTENT.steps[1]?.branches[0], media: [{ ref: 'media_ines' }] }],
        },
      ],
    };
    const slipped = await call('owner', 'POST', url, { content: foreign, branchKey: key(2) });
    expect(codeOf(slipped.body)).toBe('branch_texts_media_unprocessable');
    expect(textsAsked).toHaveLength(asked);
  });

  it('bounds « Écrire les textes » per person within the hour, before any call to Lyah', async () => {
    const id = newId(PreparedScriptIdSchema);
    await call('owner', 'POST', base(nora), { id, platformAccountId: noraAccount, content: CONTENT });
    const url = `${base(nora)}/${id}/branch-texts`;
    const asked = textsAsked.length;
    // A branch the script does not hold: each call is cheap and counts the same.
    let last = await call('owner', 'POST', url, { content: CONTENT, branchKey: key(99) });
    for (let at = 0; at < 60 && last.statusCode !== 429; at += 1)
      last = await call('owner', 'POST', url, { content: CONTENT, branchKey: key(99) });
    expect(last.statusCode).toBe(429);
    expect(codeOf(last.body)).toBe('branch_texts_limited');
    expect(last.headers['retry-after']).toBeDefined();
    expect(textsAsked).toHaveLength(asked);
    // Another person keeps her own count.
    expect((await call('manager', 'POST', url, { content: CONTENT, branchKey: key(99) })).statusCode).toBe(
      404,
    );
  });

  it('is read by the owner and the managers of her list only; anyone else is refused', async () => {
    const listed = await call('manager', 'GET', base(nora));
    expect(listed.statusCode).toBe(200);
    const [first] = PreparedScriptListSchema.parse(listed.json());
    if (first === undefined) throw new Error('no script listed');
    // Her own account and the manager of another creator stop at the role and her list (403); a chatter of her list
    // at her scripts (404).
    for (const who of ['chatter', 'nora', 'other'] as const) {
      const expected = who === 'chatter' ? 404 : 403;
      expect((await call(who, 'GET', base(nora))).statusCode, who).toBe(expected);
      expect((await call(who, 'GET', `${base(nora)}/${first.id}`)).statusCode, who).toBe(expected);
      const write = await call(who, 'PUT', `${base(nora)}/${first.id}`, {
        basedOnRevision: first.revision,
        content: CONTENT,
      });
      expect([403, 404], who).toContain(write.statusCode);
    }
    // The manager of Inès reads none of Nora's, and Nora's ids do not exist on Inès.
    expect((await call('owner', 'GET', `${base(ines)}/${first.id}`)).statusCode).toBe(404);
    expect(PreparedScriptListSchema.parse((await call('owner', 'GET', base(ines))).json())).toEqual([]);
  });
});
