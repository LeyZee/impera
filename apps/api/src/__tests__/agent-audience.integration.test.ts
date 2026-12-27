import {
  AgentAudiencePreviewSchema,
  AgentAudienceViewSchema,
  CreatorIdSchema,
  DraftIdSchema,
  FanEntrustmentSchema,
  FanListPageSchema,
  newId,
  PlatformAccountIdSchema,
  UserIdSchema,
  type AgentAudienceView,
  type ConversationId,
  type CreatorId,
  type FanId,
  type PlatformAccountId,
  type PlatformFanList,
} from '@impera/contracts';
import { and, eq, schema, sql } from '@impera/db';
import { createTestDb, type TestDb } from '@impera/db/testing';
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';

import { createOwner } from '../auth';
import { createApp, type App } from '../composition-root';
import { createLogger } from '../logger';
import type { DraftComposer } from '../modules/conversations';
import { buildServer, type Server } from '../server';

import { FIXED_BUBBLES } from './support/composer';
import { testConfig } from './support/config';
import { DEMO_PERSONA } from './support/persona';
import { DASHBOARD_ORIGIN, signIn } from './support/sign-in';

const NO_LOG = { info: () => undefined, warn: () => undefined };
const DOUBT = 'c’est plus toi qui écris';
/** Answered as if her creator had no active persona. */
const NO_PERSONA = 'tu es là ?';

/** Every message gets the fixed draft; one that doubts who writes carries the code's own alert. */
const composer: DraftComposer = {
  compose: ({ history }) => {
    if (history.at(-1)?.text === NO_PERSONA)
      return Promise.resolve({
        kind: 'held',
        reason: 'handoff',
        cause: 'persona_inactive',
        detail: ['persona_inactive'],
        costUsd: 0,
      });
    return Promise.resolve({
      kind: 'draft',
      bubbles: FIXED_BUBBLES,
      softViolations: [],
      costUsd: 0,
      alerts:
        history.at(-1)?.text === DOUBT
          ? [
              {
                trigger: { alert: { kind: 'system', code: 'identity_doubt' }, matchedBy: 'rule' },
                notify: true,
              },
            ]
          : [],
    });
  },
};

/* Invented lists and fans (ADR 0010): « Fidèles » and « Curieux » are filled by the platform, « Favoris » by hand. */
const LISTS: readonly PlatformFanList[] = [
  { id: 'l-fideles', name: 'Fidèles', kind: 'automatic', fanIds: ['ana', 'bob', 'jamais-ecrit'] },
  { id: 'l-curieux', name: 'Curieux', kind: 'automatic', fanIds: ['cyr'] },
  { id: 'l-favoris', name: 'Favoris', kind: 'manual', fanIds: ['bob', 'dan'] },
];

describe('« Avec qui elle parle » (ADR 0209)', () => {
  let test: TestDb;
  let app: App;
  let server: Server;
  let owner: string;
  let manager: string;
  let creatorId: CreatorId;
  let account: { id: PlatformAccountId; creatorId: CreatorId };
  let messages = 0;

  const call = (method: 'GET' | 'PUT' | 'POST', path: string, payload?: object, cookie = owner) =>
    server.inject({
      method,
      url: `/v1/creators/${creatorId}/agent-audience${path}`,
      headers: { cookie, origin: DASHBOARD_ORIGIN },
      ...(payload === undefined ? {} : { payload }),
    });
  const view = async (): Promise<AgentAudienceView> =>
    AgentAudienceViewSchema.parse((await call('GET', '')).json());
  const listNamed = async (name: string) => (await view()).lists.find((list) => list.name === name)!;
  async function tick(
    names: readonly string[],
    more: { everyone?: boolean; noList?: boolean; startWith?: number | null } = {},
  ) {
    const { lists } = await view();
    const listIds = lists.filter((list) => names.includes(list.name)).map((list) => list.id);
    const saved = await call('PUT', '', {
      everyone: false,
      noList: false,
      startWith: null,
      ...more,
      listIds,
    });
    expect(saved.statusCode, saved.body).toBe(200);
    return AgentAudienceViewSchema.parse(saved.json());
  }
  async function writes(
    fan: string,
    text = `Salut, c’est ${fan}`,
    direction: 'inbound' | 'outbound' = 'inbound',
  ) {
    messages += 1;
    return app.modules.conversations.ingestMessage({
      creatorId,
      platformAccountId: account.id,
      platformConversationId: `c-${fan}`,
      platformFanId: fan,
      fanDisplayName: fan,
      message: {
        ref: { platform: 'reveal', id: `m-${String(messages)}` },
        conversationRef: { platform: 'reveal', id: `c-${fan}` },
        direction,
        text,
        media: [],
        priceMinor: null,
        currency: null,
        isPaid: false,
        createdAt: new Date().toISOString(),
      },
      correlationId: 'test',
    });
  }
  const respond = (conversationId: ConversationId) =>
    app.modules.conversations.jobs.respond({ creatorId, conversationId, correlationId: 'test' }, NO_LOG);
  const stateOf = async (id: ConversationId) =>
    (
      await test.admin.db
        .select({ state: schema.conversations.state, fanId: schema.conversations.fanId })
        .from(schema.conversations)
        .where(eq(schema.conversations.id, id))
    )[0]!;
  const cut = async () =>
    (
      await test.admin.db
        .select({ active: schema.killSwitches.active })
        .from(schema.killSwitches)
        .where(eq(schema.killSwitches.scopeId, creatorId))
    ).some((row) => row.active);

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
    const password = 'correct horse battery';
    await createOwner(app.auth, app.db.db, { email: 'owner@example.test', name: 'Owner', password });
    owner = await signIn(server, 'owner@example.test', password);
    const second = await createOwner(app.auth, app.db.db, {
      email: 'manager@example.test',
      name: 'Manager',
      password,
    });
    await test.admin.db
      .update(schema.user)
      .set({ role: 'operator', creatorIds: [] })
      .where(eq(schema.user.id, second.userId));
    manager = await signIn(server, 'manager@example.test', password);
  });

  // Each test has its own creator: nothing chosen, her lists read.
  beforeEach(async () => {
    creatorId = newId(CreatorIdSchema);
    account = { id: newId(PlatformAccountIdSchema), creatorId };
    await test.admin.db
      .insert(schema.creators)
      .values({ id: creatorId, nameKey: creatorId, displayName: 'Test', timezone: 'Europe/Paris' });
    await app.modules.persona.versions.load(creatorId, DEMO_PERSONA, { sourcePath: 'test', activate: true });
    await test.admin.db.insert(schema.platformAccounts).values({
      id: account.id,
      creatorId,
      platform: 'reveal',
      handle: `audience-${creatorId}`,
      sessionState: 'valid',
    });
  });

  afterAll(async () => {
    await server.close();
    await app.shutdown();
    await test.close();
  });

  const read = (lists = LISTS, at = new Date()) =>
    app.modules.fans.audience.recordFanLists(account, lists, at);

  it('is the owner’s alone, to read as to change', async () => {
    const choice = { everyone: true, listIds: [], noList: false };
    for (const [method, path, body] of [
      ['GET', '', undefined],
      ['PUT', '', { ...choice, startWith: null }],
      ['POST', '/preview', choice],
      ['PUT', '/stop', { stopAfter: 4 }],
      ['POST', '/read', undefined],
    ] as const)
      expect((await call(method, path, body, manager)).statusCode, `${method} ${path}`).toBe(403);
    expect((await view()).everyone).toBe(false);
  });

  it('says her lists were never read, then what each holds, a fan who never wrote included', async () => {
    expect(await view()).toMatchObject({ readAt: null, readAsked: false, lists: [], held: 0 });
    expect(AgentAudienceViewSchema.parse((await call('POST', '/read')).json()).readAsked).toBe(true);
    await writes('ana');
    await writes('zoe');
    await read(LISTS, new Date(Date.now() + 1000));
    const now = await view();
    expect(now.readAsked).toBe(false);
    expect(now.lists.map(({ name, kind, fans }) => [name, kind, fans])).toEqual([
      ['Fidèles', 'automatic', 3],
      ['Curieux', 'automatic', 1],
      ['Favoris', 'manual', 2],
    ]);
    expect(now).toMatchObject({ held: 0, total: 6, noList: { fans: 1 }, waiting: null });
  });

  it('previews who comes in and who goes out, apart, then keeps the choice', async () => {
    await read();
    await tick(['Curieux']);
    const favorites = await listNamed('Favoris');
    const preview = await call('POST', '/preview', {
      everyone: false,
      listIds: [favorites.id],
      noList: false,
    });
    expect(AgentAudiencePreviewSchema.parse(preview.json())).toEqual({ held: 2, total: 5, in: 2, out: 1 });
    expect((await view()).held).toBe(1);
    expect(await tick(['Favoris'])).toMatchObject({ held: 2, everyone: false });
  });

  it('refuses a list it does not have, and nothing changes', async () => {
    await read();
    const refused = await call('PUT', '', {
      everyone: false,
      listIds: ['0199f2a0-0000-7000-8000-0000000000ff'],
      noList: true,
      startWith: null,
    });
    expect(refused.statusCode).toBe(409);
    expect((await view()).noList.entrusted).toBe(false);
  });

  it('starts with the latest to write, keeps newcomers out, then takes the rest', async () => {
    await read();
    const { conversationId: bobs } = await writes('bob');
    await writes('ana');
    const small = await tick(['Fidèles'], { startWith: 1 });
    expect(small).toMatchObject({ held: 1, waiting: 2 });
    const { fanId: bob } = await stateOf(bobs);
    const his = await call('GET', `/fans/${bob}`);
    expect(FanEntrustmentSchema.parse(his.json())).toEqual({
      entrusted: false,
      why: 'not_started',
      listName: 'Fidèles',
    });
    expect(await tick(['Fidèles'])).toMatchObject({ held: 3, waiting: null });
  });

  it('keeps the last lists when a read finds none, and gives back the fans of a list gone', async () => {
    await read();
    await tick(['Curieux', 'Favoris']);
    expect(await read([])).toBe(false);
    expect((await view()).held).toBe(3);
    await read(LISTS.filter((list) => list.name !== 'Curieux'));
    expect(await view()).toMatchObject({ held: 2, goneLists: [{ name: 'Curieux', fans: 1 }] });
    // Saved again, the owner has read it: the list is not said gone any more.
    expect((await tick(['Favoris'])).goneLists).toEqual([]);
  });

  it('believes no list that holds none of her known fans, and « Dans aucune liste » then entrusts nobody', async () => {
    const strangers = LISTS.map((list) => ({ ...list, fanIds: list.fanIds.map((id) => `autre-${id}`) }));
    const minute = (n: number) => new Date(Date.now() + n * 60_000);
    const holderOf = async (name: string) => {
      const page = await server.inject({
        method: 'GET',
        url: `/v1/fans?creatorId=${creatorId}`,
        headers: { cookie: owner },
      });
      return FanListPageSchema.parse(page.json()).items.find((item) => item.displayName === name)?.holder;
    };
    // Read before anybody wrote, there was nothing to compare: the next read tells.
    expect(await read(strangers)).toBe(true);
    const { conversationId } = await writes('zoe');
    await tick([], { noList: true });
    expect(await holderOf('zoe')).toBe('copilot');
    expect(await read(strangers, minute(1))).toBe(false);
    expect(await view()).toMatchObject({ readAt: null, unmatched: true, held: 0 });
    expect(await holderOf('zoe')).toBe('chatters');
    const { fanId } = await stateOf(conversationId);
    expect(FanEntrustmentSchema.parse((await call('GET', `/fans/${fanId}`)).json())).toMatchObject({
      entrusted: false,
      why: 'lists_unread',
    });
    // Not believed, it is not asked again at every poll.
    expect(await app.modules.fans.audience.fanListsDue(account, minute(0))).toBe(false);

    // One known fan recognised: the lists count again, and a later read that fails to match keeps them.
    await writes('ana');
    expect(await read(LISTS, minute(2))).toBe(true);
    expect(await view()).toMatchObject({ unmatched: false, held: 1 });
    expect(await read(strangers, minute(3))).toBe(false);
    const kept = await view();
    expect(kept).toMatchObject({ unmatched: true, held: 1 });
    expect(kept.readAt).not.toBeNull();
    expect(await holderOf('zoe')).toBe('copilot');
  });

  it('answers nobody until fans are entrusted; those who come in and just wrote are then answered', async () => {
    await read();
    const { conversationId } = await writes('cyr');
    await respond(conversationId);
    expect((await stateOf(conversationId)).state).toBe('pending');
    const { fanId } = await stateOf(conversationId);
    const line = async () => {
      const page = await server.inject({
        method: 'GET',
        url: `/v1/fans?creatorId=${creatorId}`,
        headers: { cookie: owner },
      });
      return FanListPageSchema.parse(page.json()).items.find((item) => item.fanId === fanId);
    };
    // Never « Lyah s'en occupe » on a fan she does not have.
    expect((await line())?.holder).toBe('chatters');

    await test.admin.db.execute(sql`delete from graphile_worker._private_jobs`);
    await tick(['Curieux']);
    expect((await line())?.holder).toBe('copilot');
    const queued = await test.admin.db.execute(
      sql`select run_at from graphile_worker.jobs where task_identifier = 'conversation.respond' and key like ${`%${conversationId}%`}`,
    );
    expect(queued.rows).toHaveLength(1);
    await respond(conversationId);
    expect((await stateOf(conversationId)).state).toBe('awaiting_approval');
  });

  it('finishes the conversation she holds with a fan who leaves her lists, never one a chatter holds', async () => {
    await read();
    await tick(['Curieux', 'Favoris']);
    for (const [fan, author, state] of [
      ['cyr', 'ai', 'awaiting_approval'],
      ['dan', 'human', 'pending'],
    ] as const) {
      const { conversationId } = await writes(fan);
      await writes(fan, 'Coucou toi', 'outbound');
      await test.admin.db
        .update(schema.messages)
        .set({ author })
        .where(
          and(eq(schema.messages.conversationId, conversationId), eq(schema.messages.direction, 'outbound')),
        );
      await tick([]);
      await writes(fan, 'Et toi ?');
      await respond(conversationId);
      expect((await stateOf(conversationId)).state, fan).toBe(state);
      await tick(['Curieux', 'Favoris']);
    }
  });

  it('applies the owner’s latest choice to a queued reply and keeps the decision on replay', async () => {
    await tick([], { everyone: true });
    const { conversationId } = await writes('ana');
    await respond(conversationId);
    const { fanId } = await stateOf(conversationId);
    const [user] = await test.admin.db
      .select({ id: schema.user.id })
      .from(schema.user)
      .where(eq(schema.user.email, 'owner@example.test'));
    const current = async () =>
      (
        await test.admin.db
          .select({ id: schema.drafts.id, status: schema.drafts.status })
          .from(schema.drafts)
          .where(eq(schema.drafts.conversationId, conversationId))
      )[0];
    const draftId = DraftIdSchema.parse((await current())?.id);
    const job = { creatorId, conversationId, draftId, correlationId: 'test' };
    await app.modules.conversations.approveDraft({ ...job, userId: UserIdSchema.parse(user?.id) });
    expect((await current())?.status).toBe('approved');
    expect((await call('PUT', `/fans/${fanId}`, { excluded: true })).statusCode).toBe(200);
    await app.modules.conversations.jobs.send(job, NO_LOG, 1);
    expect((await current())?.status).toBe('expired');
    expect((await call('PUT', `/fans/${fanId}`, { excluded: false })).statusCode).toBe(200);
    await app.modules.conversations.jobs.send(job, NO_LOG, 2);
    expect((await current())?.status).toBe('expired');
    const sent = await test.admin.db
      .select({ id: schema.messages.id })
      .from(schema.messages)
      .where(eq(schema.messages.draftId, draftId));
    expect(sent).toHaveLength(0);
  });

  it('leaves alone a fan taken away by hand, in a ticked list or not', async () => {
    await read();
    await tick([], { everyone: true });
    const { conversationId } = await writes('ana');
    const { fanId } = await stateOf(conversationId);
    const put = (excluded: boolean, fan: FanId | string = fanId) => call('PUT', `/fans/${fan}`, { excluded });
    expect(FanEntrustmentSchema.parse((await put(true)).json())).toMatchObject({ why: 'excluded' });
    await respond(conversationId);
    expect((await stateOf(conversationId)).state).toBe('pending');
    expect((await view()).excluded.map((fan) => fan.displayName)).toEqual(['ana']);
    expect(FanEntrustmentSchema.parse((await put(false)).json())).toMatchObject({ entrusted: true });
    expect((await put(true, '0199f2a0-0000-7000-8000-0000000000fe')).statusCode).toBe(404);
  });

  it('stops for all her fans once as many as set said the same day that someone else writes', async () => {
    await tick([], { everyone: true });
    expect((await call('PUT', '/stop', { stopAfter: 2 })).statusCode).toBe(200);
    const first = await writes('ana', DOUBT);
    await respond(first.conversationId);
    // The same fan twice is one fan.
    await writes('ana', DOUBT);
    await respond(first.conversationId);
    expect(await cut()).toBe(false);
    const second = await writes('bob', DOUBT);
    await respond(second.conversationId);
    expect(await cut()).toBe(true);
  });

  describe('the conversations a missing persona left to a person (ADR 0209 § 5)', () => {
    const resume = () => app.modules.conversations.jobs.resumeStopped(NO_LOG);
    /** Stopped for want of a persona, for as many invented fans, then nobody is entrusted any more. */
    const stopped = async (fans: readonly string[], known: readonly string[] = []) => {
      await read([{ id: 'l-tous', name: 'Tous', kind: 'manual', fanIds: [...known, ...fans] }]);
      await tick([], { everyone: true });
      const ids: ConversationId[] = [];
      for (const fan of fans) {
        const { conversationId } = await writes(fan, NO_PERSONA);
        await respond(conversationId);
        expect((await stateOf(conversationId)).state).toBe('human');
        ids.push(conversationId);
      }
      await tick([]);
      return ids;
    };
    const statesOf = async (ids: readonly ConversationId[]) => {
      const states: string[] = [];
      for (const id of ids) states.push((await stateOf(id)).state);
      return states;
    };

    it('come back once the fan is entrusted, a few at a time, the latest to write first', async () => {
      const ids = await stopped(['un', 'deux', 'trois', 'quatre', 'cinq']);
      await resume();
      expect(await statesOf(ids)).toEqual(['human', 'human', 'human', 'human', 'human']);

      await tick(['Tous']);
      await resume();
      expect(await statesOf(ids)).toEqual(['human', 'pending', 'pending', 'pending', 'pending']);
      await resume();
      expect(await statesOf(ids)).toEqual(['pending', 'pending', 'pending', 'pending', 'pending']);

      // Stopped again for the same message: a person, never a loop. Her answer to the next one is a draft to approve.
      const first = ids[0]!;
      await respond(first);
      await resume();
      expect((await stateOf(first)).state).toBe('human');
      await writes('un', 'coucou');
      await resume();
      await respond(first);
      expect((await stateOf(first)).state).toBe('awaiting_approval');
    });

    it('stay with a person who took them, a fan in doubt, reported, not to be written to or in care, and without a persona', async () => {
      const fans = ['pris', 'doute', 'signale', 'silence', 'soin', 'automatique'];
      const ids = await stopped(fans);
      const [taken, doubted, reported, silent, cared, automatic] = ids;
      const [user] = await test.admin.db.select({ id: schema.user.id }).from(schema.user).limit(1);
      await app.modules.conversations.takeover({
        creatorId,
        conversationId: taken!,
        userId: UserIdSchema.parse(user?.id),
        correlationId: 'test',
      });
      for (const [id, flags] of [
        [doubted!, { ageDisputed: { level: 'weak' } }],
        [reported!, { minorReport: {} }],
        [silent!, { doNotContact: true }],
      ] as const)
        await test.admin.db
          .update(schema.fans)
          .set({ flags: sql`${schema.fans.flags} || ${JSON.stringify(flags)}::jsonb` })
          .where(eq(schema.fans.id, (await stateOf(id)).fanId));
      await test.admin.db
        .update(schema.conversations)
        .set({ careSince: new Date() })
        .where(eq(schema.conversations.id, cared!));
      await test.admin.db
        .update(schema.conversations)
        .set({ mode: 'auto' })
        .where(eq(schema.conversations.id, automatic!));
      await tick(['Tous']);
      await resume();
      expect(await statesOf(ids)).toEqual(fans.map(() => 'human'));

      const [free] = await stopped(['libre'], fans);
      await tick(['Tous']);
      const personaIs = (isActive: boolean) =>
        test.admin.db
          .update(schema.personaVersions)
          .set({ isActive })
          .where(eq(schema.personaVersions.creatorId, creatorId));
      await personaIs(false);
      await resume();
      expect((await stateOf(free!)).state).toBe('human');
      await personaIs(true);
      await resume();
      expect((await stateOf(free!)).state).toBe('pending');
    });
  });
});
