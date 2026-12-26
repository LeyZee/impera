import {
  ConversationIdSchema,
  CreatorIdSchema,
  FanIdSchema,
  MediaAssetIdSchema,
  newId,
  ourScriptRef,
  PlatformAccountIdSchema,
  PreparedScriptIdSchema,
  PreparedScriptViewSchema,
  ScriptRunIdSchema,
  TeamMemberIdSchema,
  type PreparedScriptContent,
  type PreparedScriptView,
} from '@impera/contracts';
import { eq, schema, sql } from '@impera/db';
import { createTestDb, type TestDb } from '@impera/db/testing';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { z } from 'zod';

import { createOwner } from '../auth';
import { createApp, type App } from '../composition-root';
import { createLogger } from '../logger';
import { revealSalesFeed } from '../modules/connectors';
import { buildServer, type Server } from '../server';
import { agentScriptViewOf } from '../wiring/agent-scripts';

import { createFakeCrm, FAKE_CRM_BASE_URL, FAKE_CRM_KEY, type FakeCrm } from './fake-reveal/crm';
import { fixedComposer } from './support/composer';
import { testConfig } from './support/config';
import { activateDemoPersona } from './support/persona';
import { DASHBOARD_ORIGIN, signIn } from './support/sign-in';

const PASSWORD = 'correct horse battery';
const ErrorSchema = z.object({ error: z.object({ code: z.string() }) });
const key = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

type Branch = PreparedScriptContent['steps'][number]['branches'][number];
const branch = (n: number, media: string, priceMinor: number, over: Partial<Branch> = {}): Branch => ({
  key: key(n),
  condition: null,
  teaser: 'Accroche inventée',
  offerText: `Texte d’offre inventé ${String(n)}`,
  media: [{ ref: media }],
  afterMedia: { justAfter: '', unread: '', readNotBought: '' },
  priceMinor,
  currency: 'EUR',
  ...over,
});

/** Two steps, the second paid with two branches: three scripts at the platform. Invented texts and prices only. */
const contentOf = (name: string): PreparedScriptContent => ({
  name,
  description: 'Un soir de pluie inventé.',
  moment: 'both',
  steps: [
    { key: key(101), rhythm: 1, branches: [branch(1, 'media_01', 0)] },
    {
      key: key(102),
      rhythm: 2,
      branches: [
        branch(2, 'media_02', 900, {
          condition: {
            kind: 'structured',
            rule: { kind: 'spent_at_least', amountMinor: 5000, currency: 'EUR' },
          },
        }),
        branch(3, 'media_03', 900, { condition: { kind: 'none' } }),
      ],
    },
  ],
});

/**
 * « Créer dans Reveal » (ADR 0161 § 13) through the real routes, tables and adapter, on FakeReveal: never two of the
 * same script whatever the platform answers, nothing offered before a person activates it, nothing deleted there while a
 * fan is in the middle of it. Nothing is ever created at the real one.
 */
describe('our scripts created at the platform with the key', () => {
  let test: TestDb;
  let app: App;
  let server: Server;
  let crm: FakeCrm;
  const nora = newId(CreatorIdSchema);
  const account = newId(PlatformAccountIdSchema);
  const ids = { owner: '', manager: '', chatter: '' };
  const cookies = new Map<string, string>();

  const call = async (
    who: keyof typeof ids,
    method: 'GET' | 'POST' | 'PUT',
    path: string,
    payload?: object,
  ) => {
    const cookie = cookies.get(who) ?? (await signIn(server, `${who}@example.test`, PASSWORD));
    cookies.set(who, cookie);
    return server.inject({
      method,
      url: `/v1/creators/${nora}/prepared-scripts${path}`,
      headers: { cookie, origin: DASHBOARD_ORIGIN },
      ...(payload === undefined ? {} : { payload }),
    });
  };
  const viewOf = (response: { readonly statusCode: number; readonly body: string }): PreparedScriptView => {
    expect(response.statusCode, response.body).toBeLessThan(300);
    return PreparedScriptViewSchema.parse(JSON.parse(response.body));
  };
  const codeOf = (response: { readonly body: string }) =>
    ErrorSchema.parse(JSON.parse(response.body)).error.code;
  const read = async (id: string) => viewOf(await call('owner', 'GET', `/${id}`));
  const gesture = (id: string, to: string) => call('manager', 'POST', `/${id}/creation/${to}`);
  const create = (view: PreparedScriptView) =>
    call('manager', 'POST', `/${view.id}/creation`, { basedOnRevision: view.revision });

  /** A script written and « prêt ». */
  async function ready(name: string): Promise<PreparedScriptView> {
    const id = newId(PreparedScriptIdSchema);
    const made = viewOf(
      await call('manager', 'POST', '', { id, platformAccountId: account, content: contentOf(name) }),
    );
    expect(made.gaps).toEqual([]);
    return viewOf(await call('manager', 'POST', `/${id}/ready`, { basedOnRevision: made.revision }));
  }
  const save = async (view: PreparedScriptView, change: (content: PreparedScriptContent) => void) => {
    const content = structuredClone(view.content);
    change(content);
    return viewOf(await call('manager', 'PUT', `/${view.id}`, { basedOnRevision: view.revision, content }));
  };
  const table = schema.preparedScriptCreations;
  const rowsOf = (id: string) =>
    test.admin.db.select().from(table).where(eq(table.preparedScriptId, id)).orderBy(table.askedAt);
  /** Time passes for every creation: its last call, its wait and its way out are this much older. */
  const pass = (minutes: number) =>
    test.admin.db.execute(sql`update prepared_script_creations set
      sent_at = sent_at - make_interval(mins => ${minutes}), next_try_at = next_try_at - make_interval(mins => ${minutes}),
      retired_at = retired_at - make_interval(mins => ${minutes})`);
  const settle = () => app.modules.scripts.jobs.settleCreations();
  const atReveal = (name: string) => crm.scripts.all().filter((script) => script.name.startsWith(name));
  const forget = async (id: string) => {
    await crm.fetch(`${FAKE_CRM_BASE_URL}/v1/scripts/${id}?modelId=model_test_01`, {
      method: 'DELETE',
      headers: { 'x-api-key': FAKE_CRM_KEY },
      redirect: 'error',
      signal: AbortSignal.timeout(5_000),
    });
  };
  /** Her script as the agent decides on it. */
  async function agentView(creationId: string) {
    const scripts = await app.modules.scripts.forJobs.accountScripts(nora, account);
    const script = scripts.find((one) => one.ref === ourScriptRef(creationId));
    return script === undefined ? undefined : agentScriptViewOf(script, { texts: true });
  }

  beforeAll(async () => {
    test = await createTestDb(inject('pgSuperuserUrl'));
    crm = createFakeCrm();
    const config = testConfig({
      DATABASE_URL: test.appUrl,
      DATABASE_SERVICE_URL: test.serviceUrl,
      CREDENTIALS_ENCRYPTION_KEYS: `v1:${Buffer.alloc(32, 9).toString('base64')}`,
      REVEAL_SCRIPT_CREATION: 'on',
    });
    const logger = createLogger(config);
    app = await createApp(config, logger, {
      composer: fixedComposer,
      salesFeeds: { reveal: revealSalesFeed(crm.fetch, FAKE_CRM_BASE_URL) },
    });
    server = await buildServer({ config, logger, routes: app.routes, readiness: app.readiness });
    await test.admin.db
      .insert(schema.creators)
      .values({ id: nora, nameKey: 'nora', displayName: 'Nora', timezone: 'Europe/Paris' });
    await test.admin.db
      .insert(schema.platformAccounts)
      .values({ id: account, creatorId: nora, platform: 'reveal', handle: 'compte_test' });
    for (const who of ['owner', 'manager', 'chatter'] as const) {
      const email = `${who}@example.test`;
      ids[who] = (await createOwner(app.auth, app.db.db, { email, name: who, password: PASSWORD })).userId;
      if (who === 'owner') continue;
      await test.admin.db
        .update(schema.user)
        .set({ role: 'operator', creatorIds: [nora] })
        .where(eq(schema.user.id, ids[who]));
      await test.admin.db.insert(schema.teamMembers).values({
        id: newId(TeamMemberIdSchema),
        userId: ids[who],
        teamRole: who,
        firstName: 'Prénom',
        lastName: 'Inventé',
        displayName: `Membre ${who}`,
        country: 'BJ',
        timeZone: 'Africa/Porto-Novo',
        joinedOn: '2026-10-01',
      });
    }
    await activateDemoPersona(app, nora);
    for (const ref of ['media_01', 'media_02', 'media_03']) {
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
      await test.admin.db.insert(schema.mediaPlatformRefs).values({
        id: newId(z.uuid()),
        creatorId: nora,
        platform: 'reveal',
        platformAccountId: account,
        platformMediaId: ref,
        mediaAssetId: asset,
        kind: 'image',
        folderPosition: 0,
        platformCreatedAt: new Date('2026-11-01T20:00:00Z'),
        lastSyncedAt: new Date('2026-11-01T20:00:00Z'),
      });
    }
    // Her vault chosen for the CRM (ADR 0145 § 5).
    await test.admin.db.execute(sql`
      insert into vault_import_choices (id, creator_id, platform_account_id, scope, folder_ref, imported, chosen_by)
      values (${newId(z.uuid())}, ${nora}, ${account}, 'folder', null, true, ${ids.owner})`);
  }, 120_000);

  afterAll(async () => {
    await server.close();
    await app.shutdown();
    await crm.app.close();
    await test.close();
  });

  it('says that her account is tied to no model, then that the key opens nothing, and creates nothing', async () => {
    const view = await ready('Sans lien');
    const unlinked = await create(view);
    expect(unlinked.statusCode).toBe(422);
    expect(codeOf(unlinked)).toBe('prepared_script_not_linked_unprocessable');

    await test.admin.db.insert(schema.salesFeedModels).values({
      platform: 'reveal',
      platformModelId: 'model_test_01',
      platformAccountId: account,
      creatorId: nora,
    });
    expect(viewOf(await create(view)).creation).toEqual({
      state: 'blocked',
      problem: 'unauthorized',
      replacing: false,
    });
    const cookie = cookies.get('owner') ?? (await signIn(server, 'owner@example.test', PASSWORD));
    cookies.set('owner', cookie);
    const saved = await server.inject({
      method: 'PUT',
      url: '/v1/settings/sales-feeds/reveal/key',
      headers: { cookie, origin: DASHBOARD_ORIGIN },
      payload: { key: FAKE_CRM_KEY },
    });
    expect(saved.statusCode).toBe(200);
    expect(crm.scripts.all()).toEqual([]);
  });

  it('creates it once, offers it only once activated, with our order and branches', async () => {
    const view = await ready('Une fois');
    const created = viewOf(await create(view));
    expect(created).toMatchObject({
      state: 'ready_to_copy',
      creation: { state: 'created', activatedAt: null, changed: false, missing: false },
    });
    expect(atReveal('Une fois').map((script) => [script.name, script.price])).toEqual([
      ['Une fois · étape 1', 0],
      ['Une fois · étape 2 · branche 1', 900],
      ['Une fois · étape 2 · branche 2', 900],
    ]);
    // Another click on the same script: refused, and nothing more there.
    const again = await create(view);
    expect([again.statusCode, codeOf(again)]).toEqual([409, 'prepared_script_creation_conflict']);
    expect(atReveal('Une fois')).toHaveLength(3);

    const [row] = await rowsOf(view.id);
    if (row === undefined) throw new Error('no creation');
    expect(await agentView(row.id)).toMatchObject({ closedToNewFans: true });
    viewOf(await gesture(view.id, 'activate'));
    const offered = await agentView(row.id);
    expect(offered?.closedToNewFans).toBeUndefined();
    const refs = atReveal('Une fois').map((script) => script.id);
    expect(offered?.steps.map((step) => step.branches?.map((one) => one.stepRef) ?? [step.stepRef])).toEqual([
      [refs[0]],
      [refs[1], refs[2]],
    ]);
    expect(offered?.steps[1]?.branches?.[0]?.condition).toMatchObject({ kind: 'structured' });
    const audited = await test.admin.db
      .select({ action: schema.auditLog.action })
      .from(schema.auditLog)
      .where(eq(schema.auditLog.entityId, view.id));
    expect(audited.map((line) => line.action)).toEqual(
      expect.arrayContaining([
        'prepared_script.creation_asked',
        'prepared_script.created_on_platform',
        'prepared_script.activated',
      ]),
    );
  });

  it('never creates twice from two clicks at once', async () => {
    const view = await ready('Deux clics');
    const answers = await Promise.all([create(view), create(view)]);
    expect(answers.map((answer) => answer.statusCode).sort()).toEqual([200, 409]);
    expect(atReveal('Deux clics')).toHaveLength(3);
  });

  it('keeps nothing when Reveal refuses a step, says which, and forgets it once corrected', async () => {
    const view = await ready('Refus');
    crm.scripts.setVault(['media_01']);
    expect(viewOf(await create(view)).creation).toEqual({
      state: 'refused',
      step: 1,
      code: 'script/media-not-in-vault',
      replacing: false,
    });
    crm.scripts.setVault(null);
    expect(atReveal('Refus')).toEqual([]);
    const saved = await save(view, (content) => {
      content.description = 'Une autre description inventée.';
    });
    expect(saved.creation).toBeNull();
  });

  it('finds a creation whose answer was lost, and asks again only when it is not there', async () => {
    const view = await ready('Perdue');
    crm.scripts.nextCreation('lost');
    expect(viewOf(await create(view)).creation).toMatchObject({ state: 'checking', problem: 'unconfirmed' });
    expect(viewOf(await gesture(view.id, 'retry')).creation).toMatchObject({ state: 'created' });
    expect(atReveal('Perdue')).toHaveLength(3);

    const other = await ready('Vraiment perdue');
    crm.scripts.nextCreation('lost');
    viewOf(await create(other));
    for (const script of atReveal('Vraiment perdue')) await forget(script.id);
    // Not there yet, but too soon to believe it.
    expect(viewOf(await gesture(other.id, 'retry')).creation).toMatchObject({ problem: 'unconfirmed' });
    expect(atReveal('Vraiment perdue')).toEqual([]);
    await pass(3);
    expect(await settle()).toMatchObject({ failed: 0 });
    expect((await read(other.id)).creation).toMatchObject({ state: 'created' });
    expect(atReveal('Vraiment perdue')).toHaveLength(3);
  });

  it('asks a person when only a part is there, and creates nothing more', async () => {
    const view = await ready('À moitié');
    crm.scripts.nextCreation('lost');
    viewOf(await create(view));
    await forget(atReveal('À moitié')[0]?.id ?? '');
    expect(viewOf(await gesture(view.id, 'retry')).creation).toMatchObject({ problem: 'unclear' });
    expect(atReveal('À moitié')).toHaveLength(2);
    viewOf(await gesture(view.id, 'stop'));
    expect((await read(view.id)).creation).toEqual({ state: 'stopped', replacing: false });
    await pass(60);
    await settle();
    expect(atReveal('À moitié')).toHaveLength(2);
  });

  it('says a missing right, waits for a Reveal that is down, and goes on by itself', async () => {
    const view = await ready('Panne');
    crm.withhold('scripts:write');
    expect(viewOf(await create(view)).creation).toEqual({
      state: 'blocked',
      problem: 'missing_access',
      replacing: false,
    });
    crm.restore();
    crm.rateLimit(1, 30);
    expect(viewOf(await create(view)).creation).toMatchObject({ state: 'checking', problem: 'unreachable' });
    await settle();
    expect(atReveal('Panne')).toEqual([]);
    await pass(6);
    await settle();
    expect((await read(view.id)).creation).toMatchObject({ state: 'created' });
    expect(atReveal('Panne')).toHaveLength(3);
  });

  it('is not offered while changed, replaces it, and deletes the old one only when no fan is in it', async () => {
    const view = await ready('Version');
    viewOf(await create(view));
    const active = viewOf(await gesture(view.id, 'activate'));
    const [first] = await rowsOf(view.id);
    if (first === undefined) throw new Error('no creation');
    const changed = await save(active, (content) => {
      const price = content.steps[1]?.branches[0];
      if (price !== undefined) price.priceMinor = 1100;
    });
    expect(changed.creation).toMatchObject({ state: 'created', changed: true, changedSteps: [1] });
    // A fan in the middle of it still finds it, no new one gets it.
    expect(await agentView(first.id)).toMatchObject({ closedToNewFans: true });
    const undone = viewOf(
      await call('manager', 'POST', `/${view.id}/creation/undo`, { basedOnRevision: changed.revision }),
    );
    expect(undone).toMatchObject({ state: 'ready_to_copy', creation: { changed: false } });
    expect((await agentView(first.id))?.closedToNewFans).toBeUndefined();

    // A fan is in the middle of the first version.
    const fanId = newId(FanIdSchema);
    const conversationId = newId(ConversationIdSchema);
    await test.admin.db.insert(schema.fans).values({
      id: fanId,
      creatorId: nora,
      platformAccountId: account,
      platformFanId: 'fan_test',
      displayName: 'Fan inventé',
    });
    await test.admin.db.insert(schema.conversations).values({
      id: conversationId,
      creatorId: nora,
      platformAccountId: account,
      fanId,
      platformConversationId: 'conversation_test',
    });
    const runId = newId(ScriptRunIdSchema);
    await test.admin.db.insert(schema.scriptRuns).values({
      id: runId,
      creatorId: nora,
      conversationId,
      scriptRef: ourScriptRef(first.id),
      startedAt: new Date(),
    });

    const again = await save(undone, (content) => {
      const price = content.steps[1]?.branches[0];
      if (price !== undefined) price.priceMinor = 1100;
    });
    // Asked from the draft: made ready on the way. Its activation goes on with the new version.
    const replaced = viewOf(await create(again));
    expect(replaced.creation).toMatchObject({ state: 'created', changed: false });
    expect(replaced.creation).not.toMatchObject({ activatedAt: null });
    const [, second] = await rowsOf(view.id);
    if (second === undefined) throw new Error('no second creation');
    expect(await agentView(first.id)).toMatchObject({ closedToNewFans: true });
    const now = await agentView(second.id);
    expect(now?.closedToNewFans).toBeUndefined();
    expect(now?.family).toBe((await agentView(first.id))?.family);
    expect(atReveal('Version')).toHaveLength(6);

    await pass(30);
    await settle();
    expect(atReveal('Version')).toHaveLength(6);
    await test.admin.db
      .update(schema.scriptRuns)
      .set({ status: 'stalled', endedAt: new Date() })
      .where(eq(schema.scriptRuns.id, runId));
    await pass(30);
    await settle();
    expect(atReveal('Version')).toHaveLength(3);
    expect(await agentView(first.id)).toBeNull();
    expect((await rowsOf(view.id)).map((row) => row.status)).toEqual(['removed', 'created']);
  });

  it('takes it back at Reveal, and leaves it ready in Impera', async () => {
    const view = await ready('Retrait');
    viewOf(await create(view));
    viewOf(await gesture(view.id, 'activate'));
    expect(viewOf(await gesture(view.id, 'retire')).creation).toMatchObject({ state: 'retiring' });
    const busy = await create(view);
    expect(busy.statusCode).toBe(409);
    await settle();
    // Just taken back: a turn under way may have picked it.
    expect(atReveal('Retrait')).toHaveLength(3);
    await pass(10);
    await settle();
    expect(atReveal('Retrait')).toEqual([]);
    expect(await read(view.id)).toMatchObject({ state: 'ready_to_copy', creation: null });
  });

  it('says what Reveal does not take away, and still takes it away once it can', async () => {
    const view = await ready('Coincé');
    viewOf(await create(view));
    viewOf(await gesture(view.id, 'retire'));
    await pass(10);
    crm.withhold('scripts:write');
    await settle();
    expect((await read(view.id)).creation).toMatchObject({
      state: 'retiring',
      held: { problem: 'missing_access' },
    });
    crm.restore();
    await pass(60);
    await settle();
    expect(atReveal('Coincé')).toEqual([]);
    expect((await read(view.id)).creation).toBeNull();
  });

  it('writes nothing at Reveal while the server keeps it closed, whatever is asked or was under way', async () => {
    const waiting = await ready('Fermé, en route');
    crm.scripts.nextCreation('lost');
    viewOf(await create(waiting));
    for (const script of atReveal('Fermé, en route')) await forget(script.id);
    const leaving = await ready('Fermé, retiré');
    viewOf(await create(leaving));
    viewOf(await gesture(leaving.id, 'retire'));
    const there = await ready('Fermé, créé');
    viewOf(await create(there));
    const asked = await ready('Fermé, demandé');
    await pass(60);

    // The same base and the same Reveal, with the switch as it is by default.
    const calls: string[] = [];
    const config = testConfig({
      DATABASE_URL: test.appUrl,
      DATABASE_SERVICE_URL: test.serviceUrl,
      CREDENTIALS_ENCRYPTION_KEYS: `v1:${Buffer.alloc(32, 9).toString('base64')}`,
    });
    const logger = createLogger(config);
    const closed = await createApp(config, logger, {
      composer: fixedComposer,
      salesFeeds: {
        reveal: revealSalesFeed((url, init) => {
          calls.push(`${init.method ?? 'GET'} ${url}`);
          return crm.fetch(url, init);
        }, FAKE_CRM_BASE_URL),
      },
    });
    const closedServer = await buildServer({
      config,
      logger,
      routes: closed.routes,
      readiness: closed.readiness,
    });
    try {
      const cookie = await signIn(closedServer, 'manager@example.test', PASSWORD);
      const post = (path: string, payload?: object) =>
        closedServer.inject({
          method: 'POST',
          url: `/v1/creators/${nora}/prepared-scripts/${path}`,
          headers: { cookie, origin: DASHBOARD_ORIGIN },
          ...(payload === undefined ? {} : { payload }),
        });
      for (const answer of [
        await post(`${asked.id}/creation`, { basedOnRevision: asked.revision }),
        await post(`${there.id}/creation/activate`),
        await post(`${there.id}/creation/retire`),
        await post(`${waiting.id}/creation/retry`),
      ])
        expect([answer.statusCode, codeOf(answer)]).toEqual([
          409,
          'prepared_script_creation_closed_conflict',
        ]);
      expect(await closed.modules.scripts.jobs.settleCreations()).toEqual({ tried: 0, failed: 0 });
      expect(calls).toEqual([]);
      expect(atReveal('Fermé, en route')).toEqual([]);
      expect(atReveal('Fermé, retiré')).toHaveLength(3);
      // « Je l'ai recopié » writes nothing there, and stays.
      const stopped = viewOf(await post(`${waiting.id}/creation/stop`));
      expect(stopped).toMatchObject({ creationOpen: false, creation: { state: 'stopped' } });
      expect(calls).toEqual([]);
    } finally {
      await closedServer.close();
      await closed.shutdown();
    }
  });

  it('is closed to a chatter, and the app role writes no answer of the platform', async () => {
    const view = await ready('Fermé');
    const refused = await call('chatter', 'POST', `/${view.id}/creation`, { basedOnRevision: view.revision });
    expect(refused.statusCode).toBe(404);
    const rights = await test.admin.db
      .execute(sql`select column_name from information_schema.column_privileges
      where grantee = 'nirvana_app' and table_name = 'prepared_script_creations' and privilege_type = 'UPDATE'
      order by column_name`);
    expect(rights.rows.map((row) => row['column_name'])).toEqual([
      'activated_at',
      'next_try_at',
      'retired_at',
      'status',
    ]);
  });
});
