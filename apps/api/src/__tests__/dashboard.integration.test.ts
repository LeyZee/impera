import {
  ConversationDetailSchema,
  CreatorIdSchema,
  DashboardSchema,
  TodosAcrossCreatorsSchema,
  DEFAULT_AGENT_HOURS,
  DraftIdSchema,
  EventIdSchema,
  KillSwitchIdSchema,
  localClock,
  MessageIdSchema,
  newId,
  PlatformAccountIdSchema,
  TeamMemberIdSchema,
  type AgentHours,
  type ConversationId,
  type CreatorId,
  type PlatformAccountId,
} from '@impera/contracts';
import { eq, schema, sql } from '@impera/db';
import { createTestDb, type TestDb } from '@impera/db/testing';
import { loadPrompt } from '@impera/llm';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';

import { createOwner } from '../auth';
import { createApp, type App } from '../composition-root';
import { createLogger } from '../logger';
import type { DraftComposer } from '../modules/conversations';
import { buildServer, type Server } from '../server';

import { testConfig } from './support/config';
import { activateDemoPersona } from './support/persona';
import { DASHBOARD_ORIGIN, signIn } from './support/sign-in';
import { giveTeamPlace } from './support/team-place';

const NO_LOG = { info: () => undefined, warn: () => undefined };

/** Drafts written by the configured voice version: they count for the live rate. */
const versionedComposer: DraftComposer = {
  compose: () =>
    Promise.resolve({
      kind: 'draft',
      bubbles: ['Coucou toi ✨'],
      softViolations: [],
      costUsd: 0,
      voice: { voicePrompt: loadPrompt('voice').header.version, voiceModel: 'grok-4.7' },
    }),
};

describe('GET /v1/dashboard', () => {
  let test: TestDb;
  let app: App;
  let server: Server;
  let creatorId: CreatorId;
  let platformAccountId: PlatformAccountId;
  let ownerCookie: string;
  let operatorCookie: string;
  let creatorCookie: string;
  const conversations = new Map<string, ConversationId>();

  const call = (url: string, cookie?: string) =>
    server.inject({
      method: 'GET',
      url,
      headers: { origin: DASHBOARD_ORIGIN, ...(cookie !== undefined && { cookie }) },
    });
  const post = (url: string, payload: object) =>
    server.inject({
      method: 'POST',
      url,
      payload,
      headers: { cookie: ownerCookie, origin: DASHBOARD_ORIGIN },
    });

  async function openDraft(conversationId: ConversationId): Promise<string> {
    const detail = ConversationDetailSchema.parse(
      (await call(`/v1/conversations/${conversationId}?creatorId=${creatorId}`, ownerCookie)).json(),
    );
    const draft = detail.openDrafts[0];
    if (draft === undefined) throw new Error('no open draft');
    return draft.id;
  }

  beforeAll(async () => {
    test = await createTestDb(inject('pgSuperuserUrl'));
    const config = testConfig({ DATABASE_URL: test.appUrl, DATABASE_SERVICE_URL: test.serviceUrl });
    app = await createApp(config, createLogger(config), { composer: versionedComposer });
    server = await buildServer({
      config,
      logger: createLogger(config),
      routes: app.routes,
      readiness: app.readiness,
    });

    creatorId = newId(CreatorIdSchema);
    platformAccountId = newId(PlatformAccountIdSchema);
    await test.admin.db
      .insert(schema.creators)
      .values({ id: creatorId, nameKey: creatorId, displayName: 'Lina', timezone: 'America/Montreal' });
    await activateDemoPersona(app, creatorId);
    await test.admin.db.insert(schema.platformAccounts).values({
      id: platformAccountId,
      creatorId,
      platform: 'reveal',
      handle: 'test-dashboard',
      sessionState: 'valid',
      lastPollAt: new Date(),
    });
    for (const name of ['Julien', 'Marc', 'Leo']) {
      const { conversationId } = await app.modules.conversations.ingestMessage({
        creatorId,
        platformAccountId,
        platformConversationId: `c-${name}`,
        platformFanId: `f-${name}`,
        fanDisplayName: name,
        message: {
          ref: { platform: 'reveal', id: `m-${name}` },
          conversationRef: { platform: 'reveal', id: `c-${name}` },
          direction: 'inbound',
          text: `Salut, c'est ${name}`,
          media: [],
          priceMinor: null,
          currency: null,
          isPaid: false,
          createdAt: new Date().toISOString(),
        },
        correlationId: 'seed',
      });
      await app.modules.conversations.jobs.respond(
        { creatorId, conversationId, correlationId: 'seed' },
        NO_LOG,
      );
      conversations.set(name, conversationId);
    }

    const owner = { email: 'owner@example.test', name: 'Owner', password: 'correct horse battery' };
    await createOwner(app.auth, app.db.db, owner);
    ownerCookie = await signIn(server, owner.email, owner.password);
    const operator = { email: 'operator@example.test', name: 'Operator', password: 'correct horse battery' };
    const { userId } = await createOwner(app.auth, app.db.db, operator);
    await test.admin.db
      .update(schema.user)
      .set({ role: 'operator', creatorIds: [newId(CreatorIdSchema)] })
      .where(eq(schema.user.id, userId));
    await giveTeamPlace(test.admin.db, userId);
    operatorCookie = await signIn(server, operator.email, operator.password);
    const herself = { email: 'creator@example.test', name: 'Lina', password: 'correct horse battery' };
    const { userId: herId } = await createOwner(app.auth, app.db.db, herself);
    await test.admin.db
      .update(schema.user)
      .set({ role: 'creator', creatorIds: [creatorId] })
      .where(eq(schema.user.id, herId));
    creatorCookie = await signIn(server, herself.email, herself.password);

    // Julien's draft goes out as written, Marc's after an edit: one of two without a change.
    const julien = conversations.get('Julien')!;
    const marc = conversations.get('Marc')!;
    const leo = conversations.get('Leo')!;
    const base = (id: ConversationId, draftId: string) => `/v1/conversations/${id}/drafts/${draftId}`;
    expect(
      (await post(`${base(julien, await openDraft(julien))}/approve?creatorId=${creatorId}`, {})).statusCode,
    ).toBe(204);
    expect(
      (
        await post(`${base(marc, await openDraft(marc))}/approve?creatorId=${creatorId}`, {
          bubbles: ['Coucou Marc'],
        })
      ).statusCode,
    ).toBe(204);

    // Leo may be a minor: the agent handed him over.
    expect((await post(`/v1/conversations/${leo}/takeover?creatorId=${creatorId}`, {})).statusCode).toBe(204);
    await test.admin.db.execute(sql`
      insert into conversation_events (id, creator_id, conversation_id, seq, type, payload, actor, correlation_id)
      select ${newId(EventIdSchema)}::uuid, ${creatorId}::uuid, ${leo}::uuid, max(seq) + 1, 'handoff_requested',
             ${JSON.stringify({ conversationId: leo, cause: 'minor' })}::jsonb, 'ai', 'seed'
      from conversation_events where conversation_id = ${leo}::uuid`);

    // Julien unlocked a paid message the agent sent.
    await test.admin.db.insert(schema.messages).values({
      id: newId(MessageIdSchema),
      creatorId,
      platformAccountId,
      conversationId: julien,
      platformMessageId: 'paid-1',
      direction: 'outbound',
      author: 'ai',
      text: 'Pour toi',
      priceMinor: 2_500,
      currency: 'EUR',
      isPaid: true,
      platformCreatedAt: new Date(),
    });
  });

  afterAll(async () => {
    await server.close();
    await app.shutdown();
    await test.close();
  });

  it('asks for a session and for a creator of your own', async () => {
    expect((await call(`/v1/dashboard?creatorId=${creatorId}`)).statusCode).toBe(401);
    const forbidden = await call(`/v1/dashboard?creatorId=${creatorId}`, operatorCookie);
    expect(forbidden.statusCode).toBe(403);
    expect((await call(`/v1/dashboard?creatorId=${newId(CreatorIdSchema)}`, ownerCookie)).statusCode).toBe(
      404,
    );
  });

  it('counts in her health the stuck jobs that stop her agent, and names the agency’s to the owner', async () => {
    const jobs = async () => {
      const response = await call(`/v1/dashboard?creatorId=${creatorId}&period=week`, ownerCookie);
      return DashboardSchema.parse(response.json()).jobs;
    };
    const dead = async () => (await jobs()).dead;
    const before = (await dead()) ?? 0;
    for (const [task, payload] of [
      ['conversation.respond', { creatorId }],
      ['conversation.respond', { creatorId: '0190a000-0000-7000-8000-000000000000' }],
      // The agency's pay, of no creator: named for the owner, never counted in her agent's health (PRO-10).
      ['payroll.fetch_exchange_rates', {}],
    ] as const) {
      await test.admin.db.execute(sql`
        select graphile_worker.add_job(${task}, ${JSON.stringify(payload)}::json,
          max_attempts => 1, run_at => now() + interval '1 day')`);
      await test.admin.db.execute(sql`
        update graphile_worker._private_jobs set attempts = max_attempts, last_error = 'test'
        where id = (select max(id) from graphile_worker._private_jobs)`);
    }
    expect(await dead()).toBe(before + 1);
    expect((await jobs()).stuck).toContainEqual({ label: 'Taux de change du jour', count: 1, agency: true });
    expect((await jobs()).stuck).toContainEqual({ label: 'Réponse aux fans', count: 1, agency: false });

    // No worker task takes `media.describe` yet (JOBS_WITHOUT_TASK): due for an hour, it never spends an attempt.
    for (const [task, runAt] of [
      ['media.describe', sql`now() - interval '1 hour'`],
      ['media.describe', sql`now()`],
      ['conversation.respond', sql`now() - interval '1 hour'`],
    ] as const) {
      await test.admin.db.execute(sql`
        select graphile_worker.add_job(${task}, ${JSON.stringify({ creatorId })}::json, run_at => ${runAt})`);
    }
    expect(await dead()).toBe(before + 2);
  });

  it('computes the dashboard of one creator from her conversations', async () => {
    const response = await call(`/v1/dashboard?creatorId=${creatorId}&period=week`, ownerCookie);
    expect(response.statusCode, response.body).toBe(200);
    const dashboard = DashboardSchema.parse(response.json());

    expect(dashboard.creator).toMatchObject({ name: 'Lina', timezone: 'America/Montreal' });
    expect(dashboard.period).toBe('week');
    expect(dashboard.mode).toBe('copilot');
    expect(dashboard.globalStop).toBe(false);
    // No key in the environment nor in Services: the screen says « Clé manquante », not a breakdown.
    expect(dashboard.voice).toMatchObject({ ok: false, keyMissing: true });
    expect(dashboard.liveRate).toEqual({ rate: 50, target: 80, decided: 2, threeWeeksAgo: null });
    expect(dashboard.automatic).toEqual({
      open: false,
      missing: [
        { kind: 'live_rate', value: 50, target: 80 },
        { kind: 'decided_drafts', value: 2, target: 100 },
        { kind: 'blind_test' },
      ],
    });
    expect(dashboard.reveal).toMatchObject({ connected: true, conversations: 3 });
    expect(dashboard.guards.today.minor).toBe(1);
    expect(dashboard.budget).toMatchObject({ cap: 25, alertAt: 20, costPerEuroSold: null });
    expect(dashboard.todos.map((t) => [t.title, t.kind, t.tone])).toEqual([['Leo', 'minor', 'bad']]);
    expect(dashboard.fans.map((f) => [f.name, f.spent, f.byAgent])).toEqual([['Julien', 25, 25]]);
    // « Ouvrir dans Suivi » in the fan reader opens his conversation.
    expect(dashboard.fans[0]?.conversationId).toBe(conversations.get('Julien'));
  });

  it('is closed to the creator: she reads her own Aujourd’hui (ADR 0042 § 8, CR-02)', async () => {
    const response = await call(`/v1/dashboard?creatorId=${creatorId}&period=week`, creatorCookie);
    expect(response.statusCode, response.body).toBe(403);
    expect(response.body).not.toContain('Leo');
    expect(response.body).not.toContain('Julien');
  });

  it('leaves a fan blocked and reported out of « à traiter »: nothing is left to do (Design, 04/12)', async () => {
    const leo = conversations.get('Leo')!;
    const flagsOf = (flags: object) =>
      test.admin.db.execute(sql`
        update fans set flags = ${JSON.stringify(flags)}::jsonb
        where id = (select fan_id from conversations where id = ${leo}::uuid)`);
    const todos = async () =>
      DashboardSchema.parse(
        (await call(`/v1/dashboard?creatorId=${creatorId}`, ownerCookie)).json(),
      ).todos.map((t) => t.title);
    const report = {
      decidedAt: '2026-10-29T10:00:00.000Z',
      decidedBy: '0199f2a0-0000-7000-8000-000000000001',
    };
    await flagsOf({ minorReport: report });
    expect(await todos()).toContain('Leo');
    await flagsOf({ minorReport: { ...report, reportedAt: '2026-10-29T11:00:00.000Z' } });
    expect(await todos()).not.toContain('Leo');
    await flagsOf({});
  });

  it('asks a human to look at a send that failed for good', async () => {
    // Marc's approved draft could not leave: the conversation stops in `error` and nothing retries it.
    const marc = conversations.get('Marc')!;
    await test.admin.db.execute(sql`
      insert into conversation_events (id, creator_id, conversation_id, seq, type, payload, actor, correlation_id)
      select ${newId(EventIdSchema)}::uuid, ${creatorId}::uuid, ${marc}::uuid, max(seq) + 1, 'send_failed',
             ${JSON.stringify({ draftId: newId(DraftIdSchema), idempotencyKey: 'seed', attempt: 1, isFinal: true })}::jsonb,
             'system', 'seed'
      from conversation_events where conversation_id = ${marc}::uuid`);
    await test.admin.db.execute(sql`update conversations set state = 'error' where id = ${marc}::uuid`);

    const dashboard = DashboardSchema.parse(
      (await call(`/v1/dashboard?creatorId=${creatorId}`, ownerCookie)).json(),
    );
    expect(dashboard.todos.map((t) => [t.title, t.kind, t.tone])).toEqual([
      ['Leo', 'minor', 'bad'],
      ['Marc', 'send_failed', 'warn'],
    ]);
    expect(dashboard.todos[1]?.why).toContain('un humain doit le renvoyer');

    // It may have left: look in Reveal first, never « renvoyer » straight away.
    await test.admin.db.execute(sql`
      insert into conversation_events (id, creator_id, conversation_id, seq, type, payload, actor, correlation_id)
      select ${newId(EventIdSchema)}::uuid, ${creatorId}::uuid, ${marc}::uuid, max(seq) + 1, 'send_failed',
             ${JSON.stringify({ draftId: newId(DraftIdSchema), idempotencyKey: 'seed-2', attempt: 1, isFinal: true, error: 'send_outcome_unknown' })}::jsonb,
             'system', 'seed'
      from conversation_events where conversation_id = ${marc}::uuid`);
    const unsure = DashboardSchema.parse(
      (await call(`/v1/dashboard?creatorId=${creatorId}`, ownerCookie)).json(),
    );
    expect(unsure.todos[1]?.why).toContain('regarder dans Reveal avant de le renvoyer');
  });

  it('shows a message left with nothing under way for 30 minutes, except while Reveal is unread (P3-11)', async () => {
    const longAgo = new Date(Date.now() - 40 * 60_000);
    const seed = async (name: string, at: Date): Promise<ConversationId> => {
      const { conversationId } = await app.modules.conversations.ingestMessage({
        creatorId,
        platformAccountId,
        platformConversationId: `c-${name}`,
        platformFanId: `f-${name}`,
        fanDisplayName: name,
        message: {
          ref: { platform: 'reveal', id: `m-${name}` },
          conversationRef: { platform: 'reveal', id: `c-${name}` },
          direction: 'inbound',
          text: `Coucou, c'est ${name}`,
          media: [],
          priceMinor: null,
          currency: null,
          isPaid: false,
          createdAt: at.toISOString(),
        },
        correlationId: 'seed',
      });
      return conversationId;
    };
    const setState = (id: ConversationId, state: string, at: Date, lastOutboundAt: Date | null = null) =>
      test.admin.db.execute(sql`
        update conversations set state = ${state}, last_inbound_at = ${at.toISOString()}::timestamptz,
               last_outbound_at = ${lastOutboundAt?.toISOString() ?? null}::timestamptz
        where id = ${id}::uuid`);
    // Nico rests unanswered; Sami's respond never ended; Ines was answered; Theo just wrote.
    const later = new Date(longAgo.getTime() + 60_000);
    await setState(await seed('Nico', longAgo), 'idle', longAgo);
    await setState(await seed('Sami', later), 'pending', later);
    await setState(await seed('Ines', longAgo), 'idle', longAgo, later);
    await seed('Theo', new Date());

    const read = async () =>
      DashboardSchema.parse((await call(`/v1/dashboard?creatorId=${creatorId}`, ownerCookie)).json()).todos;
    const todos = await read();
    expect(todos.map((t) => [t.title, t.kind, t.tone])).toEqual([
      ['Leo', 'minor', 'bad'],
      ['Nico', 'unanswered', 'warn'],
      ['Sami', 'unanswered', 'warn'],
      ['Marc', 'send_failed', 'warn'],
    ]);
    expect(todos[1]?.waitingMinutes).toBeGreaterThanOrEqual(39);

    // A real doubt on their age (ADR 0178 § 8): nobody may write to them, so neither his silence nor his failed send
    // is « à traiter »; a weak signal cuts nobody and keeps its line.
    const agesOf = (names: readonly string[], disputed: object | null) =>
      test.admin.db.execute(sql`
        update fans set flags = ${JSON.stringify(disputed === null ? {} : { ageDisputed: disputed })}::jsonb
        where creator_id = ${creatorId}::uuid
          and display_name in (${sql.join(
            names.map((name) => sql`${name}`),
            sql`, `,
          )})`);
    const doubt = { since: '2026-10-29T10:00:00.000Z', by: 'human' };
    await agesOf(['Nico', 'Marc'], doubt);
    expect((await read()).map((t) => t.title)).toEqual(['Leo', 'Sami']);
    await agesOf(['Nico', 'Marc'], { ...doubt, by: 'policy', weak: true });
    expect((await read()).map((t) => t.title)).toEqual(['Leo', 'Nico', 'Sami', 'Marc']);
    await agesOf(['Nico', 'Marc'], null);

    // Her hours (P3-14): out of her slots the net is silent, and from her opening it counts again.
    const slotFrom = (minutesAgo: number) => {
      const start = localClock(new Date(Date.now() - minutesAgo * 60_000), 'America/Montreal');
      return {
        mode: 'slots' as const,
        slots: [
          {
            day: start.day,
            startMinute: start.minute,
            endMinute: (start.minute + minutesAgo + 60) % 1440,
            enabled: true,
          },
        ],
      };
    };
    const hoursAre = (reply: AgentHours['reply'] | null) =>
      test.admin.db
        .update(schema.creators)
        .set({ agentHours: reply === null ? null : { ...DEFAULT_AGENT_HOURS, reply } })
        .where(eq(schema.creators.id, creatorId));
    // Closed: her only slot is in three hours.
    const later3h = localClock(new Date(Date.now() + 3 * 3_600_000), 'America/Montreal');
    await hoursAre({
      mode: 'slots',
      slots: [
        {
          day: later3h.day,
          startMinute: later3h.minute,
          endMinute: (later3h.minute + 60) % 1440,
          enabled: true,
        },
      ],
    });
    expect((await read()).map((t) => t.kind)).toEqual(['minor', 'send_failed']);
    // Opened ten minutes ago: not yet thirty minutes of hers.
    await hoursAre(slotFrom(10));
    expect((await read()).map((t) => t.kind)).toEqual(['minor', 'send_failed']);
    // Opened 35 minutes ago: back in the net, still waiting since his message 40 minutes ago, not since her opening.
    await hoursAre(slotFrom(35));
    const fromOpening = await read();
    expect(fromOpening.map((t) => [t.title, t.kind])).toEqual([
      ['Leo', 'minor'],
      ['Nico', 'unanswered'],
      ['Sami', 'unanswered'],
      ['Marc', 'send_failed'],
    ]);
    expect(fromOpening[1]?.waitingMinutes).toBeGreaterThanOrEqual(39);
    await hoursAre(null);

    // An expired Reveal session says it all: the net stays quiet, the rest still waits.
    const sessionIs = (state: 'valid' | 'expired') =>
      test.admin.db
        .update(schema.platformAccounts)
        .set({ sessionState: state })
        .where(eq(schema.platformAccounts.id, platformAccountId));
    await sessionIs('expired');
    expect((await read()).map((t) => t.kind)).toEqual(['minor', 'send_failed']);
    await sessionIs('valid');
  });

  it('counts the wait from his message on Reveal, not from when Impera read it late (recette finale 12/12, RF-01)', async () => {
    const dayAgo = new Date(Date.now() - 24 * 60 * 60_000);
    const readLate = new Date(Date.now() - 40 * 60_000);
    const { conversationId } = await app.modules.conversations.ingestMessage({
      creatorId,
      platformAccountId,
      platformConversationId: 'c-Yann',
      platformFanId: 'f-Yann',
      fanDisplayName: 'Yann',
      message: {
        ref: { platform: 'reveal', id: 'm-Yann' },
        conversationRef: { platform: 'reveal', id: 'c-Yann' },
        direction: 'inbound',
        text: 'Tu es là ?',
        media: [],
        priceMinor: null,
        currency: null,
        isPaid: false,
        createdAt: dayAgo.toISOString(),
      },
      correlationId: 'seed',
    });
    // Read 40 minutes ago, after a cut: the column says 40 minutes, Reveal says a day.
    await test.admin.db.execute(sql`
      update conversations set state = 'idle', last_inbound_at = ${readLate.toISOString()}::timestamptz,
             last_outbound_at = null
      where id = ${conversationId}::uuid`);
    const todos = DashboardSchema.parse(
      (await call(`/v1/dashboard?creatorId=${creatorId}`, ownerCookie)).json(),
    ).todos;
    const yann = todos.find((t) => t.title === 'Yann');
    expect(yann?.waitingMinutes).toBeGreaterThanOrEqual(24 * 60 - 1);
  });

  it('leaves out a fan while her short silence holds, and shows him again once it ends (Charles 23/12/2026)', async () => {
    const wrote = new Date(Date.now() - 40 * 60_000);
    // A fan whose message her silence put off until `until` (an invented length).
    const silenced = async (name: string, until: Date): Promise<ConversationId> => {
      const { conversationId } = await app.modules.conversations.ingestMessage({
        creatorId,
        platformAccountId,
        platformConversationId: `c-${name}`,
        platformFanId: `f-${name}`,
        fanDisplayName: name,
        message: {
          ref: { platform: 'reveal', id: `m-${name}` },
          conversationRef: { platform: 'reveal', id: `c-${name}` },
          direction: 'inbound',
          text: 'Allô ?',
          media: [],
          priceMinor: null,
          currency: null,
          isPaid: false,
          createdAt: wrote.toISOString(),
        },
        correlationId: 'seed',
      });
      await test.admin.db.execute(sql`
        update conversations set state = 'pending', last_inbound_at = ${wrote.toISOString()}::timestamptz,
               last_outbound_at = null
        where id = ${conversationId}::uuid`);
      await test.admin.db.execute(sql`
        insert into conversation_events (id, creator_id, conversation_id, seq, type, payload, actor, correlation_id)
        select ${newId(EventIdSchema)}::uuid, ${creatorId}::uuid, ${conversationId}::uuid, max(seq) + 1,
               'reply_deferred',
               ${JSON.stringify({ reason: 'short_silence', until: until.toISOString(), since: wrote.toISOString() })}::jsonb,
               'system', 'seed'
        from conversation_events where conversation_id = ${conversationId}::uuid`);
      return conversationId;
    };
    const held = await silenced('Zoltan', new Date(Date.now() + 3 * 3_600_000));
    // Its end passed: he waits again, and the net shows him.
    const over = await silenced('Xavier', new Date(Date.now() - 60_000));
    const titles = DashboardSchema.parse(
      (await call(`/v1/dashboard?creatorId=${creatorId}`, ownerCookie)).json(),
    ).todos.map((t) => t.title);
    expect(titles).not.toContain('Zoltan');
    expect(titles).toContain('Xavier');
    for (const id of [held, over])
      await test.admin.db.execute(
        sql`update conversations set last_outbound_at = now() where id = ${id}::uuid`,
      );
  });

  it('keeps the grave lines only while she is stopped (choix de Charles, 28/10)', async () => {
    const read = async () =>
      DashboardSchema.parse((await call(`/v1/dashboard?creatorId=${creatorId}`, ownerCookie)).json());
    const running = await read();
    expect(running.todos.map((t) => t.kind)).toEqual(
      expect.arrayContaining(['minor', 'unanswered', 'send_failed']),
    );
    // The latest row of her scope wins: the switch back on is dated a millisecond after the stop, never a real wait.
    const stoppedAt = new Date();
    const stopIs = (active: boolean, setAt: Date) =>
      test.admin.db.insert(schema.killSwitches).values({
        id: newId(KillSwitchIdSchema),
        scope: 'creator',
        scopeId: creatorId,
        creatorId,
        active,
        reason: 'test',
        setBy: 'test',
        setAt,
      });

    // Arrêt: Leo, who may be a minor, still waits for a human; the draft, the failed send and the net leave.
    await stopIs(true, stoppedAt);
    const stopped = await read();
    expect(stopped.mode).toBe('stop');
    expect(stopped.todos.map((t) => [t.title, t.kind, t.tone])).toEqual([['Leo', 'minor', 'bad']]);

    // Back on: every line comes back.
    await stopIs(false, new Date(stoppedAt.getTime() + 1));
    expect((await read()).todos.map((t) => t.kind)).toEqual(running.todos.map((t) => t.kind));
  });

  it('lists a handoff until the hand is given back, never a takeover a person chose (recette 28/10)', async () => {
    const seed = async (name: string): Promise<ConversationId> => {
      const { conversationId } = await app.modules.conversations.ingestMessage({
        creatorId,
        platformAccountId,
        platformConversationId: `c-${name}`,
        platformFanId: `f-${name}`,
        fanDisplayName: name,
        message: {
          ref: { platform: 'reveal', id: `m-${name}` },
          conversationRef: { platform: 'reveal', id: `c-${name}` },
          direction: 'inbound',
          text: `Bonsoir, c'est ${name}`,
          media: [],
          priceMinor: null,
          currency: null,
          isPaid: false,
          createdAt: new Date().toISOString(),
        },
        correlationId: 'seed',
      });
      return conversationId;
    };
    const act = async (id: ConversationId, action: 'takeover' | 'release') => {
      expect((await post(`/v1/conversations/${id}/${action}?creatorId=${creatorId}`, {})).statusCode).toBe(
        204,
      );
    };
    const titles = async () =>
      DashboardSchema.parse(
        (await call(`/v1/dashboard?creatorId=${creatorId}`, ownerCookie)).json(),
      ).todos.map((t) => t.title);

    // Nina: a person took the hand of their own accord, without any handoff.
    await act(await seed('Nina'), 'takeover');
    // Paul: the agent handed him over for a meeting, a person gave the hand back, then took it again.
    const paul = await seed('Paul');
    await act(paul, 'takeover');
    await test.admin.db.execute(sql`
      insert into conversation_events (id, creator_id, conversation_id, seq, type, payload, actor, correlation_id)
      select ${newId(EventIdSchema)}::uuid, ${creatorId}::uuid, ${paul}::uuid, max(seq) + 1, 'handoff_requested',
             ${JSON.stringify({ conversationId: paul, cause: 'meeting' })}::jsonb, 'ai', 'seed'
      from conversation_events where conversation_id = ${paul}::uuid`);
    expect(await titles()).toContain('Paul');
    await act(paul, 'release');
    await act(paul, 'takeover');

    const listed = await titles();
    expect(listed).toContain('Leo');
    expect(listed).not.toContain('Nina');
    expect(listed).not.toContain('Paul');
  });

  it('lists a custom order that waits for the team until a person takes the hand (ADR 0090 § A)', async () => {
    const { conversationId: zoe } = await app.modules.conversations.ingestMessage({
      creatorId,
      platformAccountId,
      platformConversationId: 'c-Zoe',
      platformFanId: 'f-Zoe',
      fanDisplayName: 'Zoe',
      message: {
        ref: { platform: 'reveal', id: 'm-Zoe' },
        conversationRef: { platform: 'reveal', id: 'c-Zoe' },
        direction: 'inbound',
        text: 'Tu me ferais une vidéo à moi ?',
        media: [],
        priceMinor: null,
        currency: null,
        isPaid: false,
        createdAt: new Date().toISOString(),
      },
      correlationId: 'seed',
    });
    await test.admin.db.execute(sql`
      insert into conversation_events (id, creator_id, conversation_id, seq, type, payload, actor, correlation_id)
      select ${newId(EventIdSchema)}::uuid, ${creatorId}::uuid, ${zoe}::uuid, max(seq) + 1, 'custom_order_opened',
             ${JSON.stringify({ conversationId: zoe })}::jsonb, 'ai', 'seed'
      from conversation_events where conversation_id = ${zoe}::uuid`);
    const orders = async () =>
      DashboardSchema.parse(
        (await call(`/v1/dashboard?creatorId=${creatorId}`, ownerCookie)).json(),
      ).todos.filter((t) => t.title === 'Zoe' && t.kind === 'custom_order');
    expect(await orders()).toHaveLength(1);
    expect((await post(`/v1/conversations/${zoe}/takeover?creatorId=${creatorId}`, {})).statusCode).toBe(204);
    expect(await orders()).toHaveLength(0);
  });

  it('ranks the best fans on their sales in euros, dollars at the last ECB rate known (choix de Charles, 28/10)', async () => {
    const marc = conversations.get('Marc')!;
    const sale = (id: string, author: 'ai' | 'human', priceMinor: number, currency: 'EUR' | 'USD') =>
      test.admin.db.insert(schema.messages).values({
        id: newId(MessageIdSchema),
        creatorId,
        platformAccountId,
        conversationId: marc,
        platformMessageId: id,
        direction: 'outbound',
        author,
        text: 'Pour toi',
        priceMinor,
        currency,
        isPaid: true,
        platformCreatedAt: new Date(),
      });
    // Marc: 10 € sold by a chatter, 30 $ by the agent. Julien: 25 € by the agent.
    await sale('paid-marc-eur', 'human', 1_000, 'EUR');
    await sale('paid-marc-usd', 'ai', 3_000, 'USD');
    const read = async () =>
      DashboardSchema.parse(
        (await call(`/v1/dashboard?creatorId=${creatorId}&period=week`, ownerCookie)).json(),
      );

    // No rate yet: his dollars do not count, and the screen is told so.
    const without = await read();
    expect(without.fans.map((f) => [f.name, f.spent, f.byAgent])).toEqual([
      ['Julien', 25, 25],
      ['Marc', 10, 0],
    ]);
    expect(without.usdSales).toEqual({ seen: true, rate: null });

    // Pay's job wrote two days; the latest counts: 30 $ × 0.9 = 27 €, 37 € in all, ahead of Julien.
    await test.admin.db.insert(schema.exchangeRates).values([
      {
        currency: 'USD',
        day: '2026-10-26',
        rateMicros: 800_000,
        source: 'BCE, taux de référence',
        fetchedAt: new Date(),
      },
      {
        currency: 'USD',
        day: '2026-10-27',
        rateMicros: 900_000,
        source: 'BCE, taux de référence',
        fetchedAt: new Date(),
      },
    ]);
    const converted = await read();
    expect(converted.fans.map((f) => [f.name, f.spent, f.byAgent])).toEqual([
      ['Marc', 37, 27],
      ['Julien', 25, 25],
    ]);
    expect(converted.fans[0]?.conversationId).toBe(marc);
    expect(converted.usdSales).toEqual({ seen: true, rate: { day: '2026-10-27' } });
  });

  it('leaves out a paid message at a zero price, a negative one refused by the base (recette 28/10, #296)', async () => {
    const leo = conversations.get('Leo')!;
    const sale = (id: string, priceMinor: number, currency: 'EUR' | 'USD') =>
      test.admin.db.insert(schema.messages).values({
        id: newId(MessageIdSchema),
        creatorId,
        platformAccountId,
        conversationId: leo,
        platformMessageId: id,
        direction: 'outbound',
        author: 'ai',
        text: 'Pour toi',
        priceMinor,
        currency,
        isPaid: true,
        platformCreatedAt: new Date(),
      });
    await test.admin.db
      .insert(schema.exchangeRates)
      .values({
        currency: 'USD',
        day: '2026-10-27',
        rateMicros: 900_000,
        source: 'BCE, taux de référence',
        fetchedAt: new Date(),
      })
      .onConflictDoNothing();
    // A negative price is refused by the base (migration 0036); a zero price is allowed and never counts.
    await sale('paid-leo-eur', 1_000, 'EUR');
    await expect(sale('paid-leo-usd-negative', -5_000, 'USD')).rejects.toHaveProperty(
      'cause.constraint',
      'messages_price_minor_check',
    );
    await sale('paid-leo-eur-zero', 0, 'EUR');
    const response = await call(`/v1/dashboard?creatorId=${creatorId}&period=week`, ownerCookie);
    expect(response.statusCode).toBe(200);
    const dashboard = DashboardSchema.parse(response.json());
    expect(dashboard.fans.filter((f) => f.name === 'Leo').map((f) => [f.spent, f.byAgent])).toEqual([
      [10, 10],
    ]);
  });

  it('says Reveal is read late once three of its polls have gone by without a read (recette 28/10, G8)', async () => {
    const account = (set: Partial<typeof schema.platformAccounts.$inferInsert>) =>
      test.admin.db
        .update(schema.platformAccounts)
        .set(set)
        .where(eq(schema.platformAccounts.id, platformAccountId));
    const reveal = async () =>
      DashboardSchema.parse((await call(`/v1/dashboard?creatorId=${creatorId}`, ownerCookie)).json()).reveal;

    expect(await reveal()).toMatchObject({ connected: true, late: false });
    // The session holds, but nothing read it for an hour: the default rhythm (60 s + 20 s) allows 7 minutes.
    await account({ lastPollAt: new Date(Date.now() - 3_600_000) });
    expect(await reveal()).toMatchObject({ connected: true, late: true });
    // An account read every hour is not late after one.
    await account({ connectorConfig: { pollIntervalSeconds: 3_600, jitterSeconds: 300 } });
    expect(await reveal()).toMatchObject({ connected: true, late: false });
    await account({ lastPollAt: new Date(), connectorConfig: {} });
    // The session set an hour ago and never read (worker stopped, first read failed): late from the first day.
    await account({ lastPollAt: null, sessionUpdatedAt: new Date(Date.now() - 3_600_000) });
    expect(await reveal()).toMatchObject({ connected: true, late: true });
    // Set a minute ago: the first read may still come.
    await account({ sessionUpdatedAt: new Date(Date.now() - 60_000) });
    expect(await reveal()).toMatchObject({ connected: true, late: false });
    // Captured again a minute ago, last read three hours ago: the new session waits for its first poll.
    await account({
      lastPollAt: new Date(Date.now() - 3 * 3_600_000),
      sessionUpdatedAt: new Date(Date.now() - 60_000),
    });
    expect(await reveal()).toMatchObject({ connected: true, late: false });
    await account({ lastPollAt: new Date() });
  });

  it('names the cause of a read cut and since when, then forgets it at the next good read (décision du 27/11/2026)', async () => {
    const account = (set: Partial<typeof schema.platformAccounts.$inferInsert>) =>
      test.admin.db
        .update(schema.platformAccounts)
        .set(set)
        .where(eq(schema.platformAccounts.id, platformAccountId));
    const reveal = async () =>
      DashboardSchema.parse((await call(`/v1/dashboard?creatorId=${creatorId}`, ownerCookie)).json()).reveal;
    const breaker = (code: string, at: Date) =>
      test.admin.db.insert(schema.domainEvents).values({
        id: newId(EventIdSchema),
        creatorId,
        type: 'error',
        payload: { code, jobName: 'poll', retryable: true },
        actor: 'system',
        correlationId: 'test-read-cut',
        createdAt: at,
      });
    const lastRead = new Date(Date.now() - 20 * 60_000);
    const opened = new Date(Date.now() - 10 * 60_000);

    expect((await reveal()).outage).toBeNull();
    // An old breaker, before the last good read, says nothing.
    await account({ lastPollAt: lastRead });
    await breaker('connector_shape_changed', new Date(Date.now() - 60 * 60_000));
    await account({ pausedUntil: new Date(Date.now() + 10 * 60_000) });
    expect((await reveal()).outage).toBeNull();
    await breaker('connector_shape_changed', opened);
    expect((await reveal()).outage).toEqual({ reason: 'format_changed', since: opened.toISOString() });
    // The read comes back: the breaker is closed.
    await account({ pausedUntil: null, lastPollAt: new Date() });
    expect((await reveal()).outage).toBeNull();
    // Reveal not answering: the cause is « unreachable »; the shape changed before the last good read is forgotten.
    const readAgain = new Date(Date.now() - 5 * 60_000);
    await account({ lastPollAt: readAgain, pausedUntil: new Date(Date.now() + 10 * 60_000) });
    await breaker('connector_network', new Date(Date.now() - 60_000));
    expect((await reveal()).outage).toMatchObject({ reason: 'unreachable' });
    // A dead session wins, since its last read.
    await account({ pausedUntil: null, sessionState: 'expired' });
    expect(await reveal()).toMatchObject({
      outage: { reason: 'session_expired', since: readAgain.toISOString() },
    });
    // The agency key reads on meanwhile: the last read is the latest of the two, the outage starts where it did.
    const byKey = new Date(readAgain.getTime() + 3 * 60_000);
    await account({ keyReadAt: byKey });
    expect(await reveal()).toMatchObject({
      lastReadAt: byKey.toISOString(),
      outage: { reason: 'session_expired', since: readAgain.toISOString() },
    });
    await account({ sessionState: 'valid', lastPollAt: new Date() });
  });

  it('gathers « À traiter » of every creator followed, each line naming hers, never one not followed (SUIVI-09)', async () => {
    // Inès, a second invented creator (ADR 0010): Arthur's send failed for good.
    const ines = newId(CreatorIdSchema);
    const inesAccount = newId(PlatformAccountIdSchema);
    await test.admin.db
      .insert(schema.creators)
      .values({ id: ines, nameKey: ines, displayName: 'Inès', timezone: 'Europe/Paris' });
    await test.admin.db.insert(schema.platformAccounts).values({
      id: inesAccount,
      creatorId: ines,
      platform: 'reveal',
      handle: 'test-dashboard-ines',
      sessionState: 'valid',
      lastPollAt: new Date(),
    });
    const { conversationId: arthur } = await app.modules.conversations.ingestMessage({
      creatorId: ines,
      platformAccountId: inesAccount,
      platformConversationId: 'c-Arthur',
      platformFanId: 'f-Arthur',
      fanDisplayName: 'Arthur',
      message: {
        ref: { platform: 'reveal', id: 'm-Arthur' },
        conversationRef: { platform: 'reveal', id: 'c-Arthur' },
        direction: 'inbound',
        text: 'Salut',
        media: [],
        priceMinor: null,
        currency: null,
        isPaid: false,
        createdAt: new Date().toISOString(),
      },
      correlationId: 'seed',
    });
    await test.admin.db.execute(sql`update conversations set state = 'error' where id = ${arthur}::uuid`);

    const todosOf = async (cookie: string) =>
      TodosAcrossCreatorsSchema.parse((await call('/v1/dashboard/todos', cookie)).json());
    // The owner follows both: one list, each line with its creator, the gravest first.
    const all = await todosOf(ownerCookie);
    expect(all.items.find((t) => t.conversationId === arthur)).toMatchObject({
      creatorId: ines,
      creatorName: 'Inès',
      kind: 'send_failed',
    });
    expect(all.items.some((t) => t.creatorId === creatorId && t.creatorName === 'Lina')).toBe(true);
    const tones = all.items.map((t) => t.tone);
    expect(tones).toEqual([...tones].sort((a, b) => Number(b === 'bad') - Number(a === 'bad')));
    // The count of each creator, for the Dashboard's picker (DASH-03).
    for (const creator of all.creators) {
      const hers = all.items.filter((t) => t.creatorId === creator.creatorId);
      expect(creator).toEqual({
        creatorId: creator.creatorId,
        name: creator.creatorId === ines ? 'Inès' : 'Lina',
        todos: hers.length,
        grave: hers.filter((t) => t.tone === 'bad').length,
      });
    }
    expect(all.creators.map((c) => c.creatorId).sort()).toEqual([creatorId, ines].sort());

    // A chatter of Inès alone reads hers only; one of no existing creator reads nothing; a creator never.
    const chatter = {
      email: 'ines-chatter@example.test',
      name: 'Chatter',
      password: 'correct horse battery',
    };
    const { userId } = await createOwner(app.auth, app.db.db, chatter);
    await test.admin.db
      .update(schema.user)
      .set({ role: 'operator', creatorIds: [ines] })
      .where(eq(schema.user.id, userId));
    await giveTeamPlace(test.admin.db, userId);
    const hers = await todosOf(await signIn(server, chatter.email, chatter.password));
    expect(hers.items.map((t) => [t.creatorName, t.conversationId])).toEqual([['Inès', arthur]]);
    expect(hers.creators).toEqual([{ creatorId: ines, name: 'Inès', todos: 1, grave: 0 }]);
    expect(await todosOf(operatorCookie)).toEqual({ items: [], creators: [], aiOutage: null });
    // A team chatter of Inès reads only the conversations routed to him: her queue is not his, even Arthur's.
    const routedChatter = {
      email: 'ines-routed@example.test',
      name: 'Routed',
      password: 'correct horse battery',
    };
    const routed = (await createOwner(app.auth, app.db.db, routedChatter)).userId;
    await test.admin.db
      .update(schema.user)
      .set({ role: 'operator', creatorIds: [ines] })
      .where(eq(schema.user.id, routed));
    // An invented member (ADR 0010).
    await test.admin.db.insert(schema.teamMembers).values({
      id: newId(TeamMemberIdSchema),
      userId: routed,
      teamRole: 'chatter',
      firstName: 'Prénom',
      lastName: 'Inventé',
      displayName: 'Chatteur',
      country: 'BJ',
      timeZone: 'Africa/Porto-Novo',
      joinedOn: '2026-10-01',
    });
    await test.admin.db
      .update(schema.conversations)
      .set({ routedToUserId: routed })
      .where(eq(schema.conversations.id, arthur));
    expect(await todosOf(await signIn(server, routedChatter.email, routedChatter.password))).toEqual({
      items: [],
      creators: [],
      aiOutage: null,
    });
    expect((await call('/v1/dashboard/todos', creatorCookie)).statusCode).toBe(403);
    expect((await call('/v1/dashboard/todos')).statusCode).toBe(401);
  });
  it('drops a settled age case from the grave lines, and gives a confirmed age back to the agent (recette L02-21)', async () => {
    const seed = async (name: string, detail?: readonly string[]): Promise<ConversationId> => {
      const { conversationId } = await app.modules.conversations.ingestMessage({
        creatorId,
        platformAccountId,
        platformConversationId: `c-${name}`,
        platformFanId: `f-${name}`,
        fanDisplayName: name,
        message: {
          ref: { platform: 'reveal', id: `m-${name}` },
          conversationRef: { platform: 'reveal', id: `c-${name}` },
          direction: 'inbound',
          text: `Coucou, c'est ${name}`,
          media: [],
          priceMinor: null,
          currency: null,
          isPaid: false,
          createdAt: new Date().toISOString(),
        },
        correlationId: 'seed',
      });
      // The agent handed him over for his age; the hand is held by that handoff alone. Written as the journal says it,
      // without the route: the file's takeovers stay under its rate limit.
      await test.admin.db
        .update(schema.conversations)
        .set({ state: 'human' })
        .where(eq(schema.conversations.id, conversationId));
      await event(
        conversationId,
        'handoff_requested',
        { conversationId, cause: 'minor', ...(detail !== undefined && { detail }) },
        'ai',
      );
      return conversationId;
    };
    const event = (id: ConversationId, type: string, payload: object, actor: string) =>
      test.admin.db.execute(sql`
        insert into conversation_events (id, creator_id, conversation_id, seq, type, payload, actor, correlation_id)
        select ${newId(EventIdSchema)}::uuid, ${creatorId}::uuid, ${id}::uuid, max(seq) + 1, ${type},
               ${JSON.stringify(payload)}::jsonb, ${actor}, 'seed'
        from conversation_events where conversation_id = ${id}::uuid`);
    const flag = (id: ConversationId, flags: object) =>
      test.admin.db.execute(sql`
        update fans set flags = ${JSON.stringify(flags)}::jsonb
        where id = (select fan_id from conversations where id = ${id}::uuid)`);
    const minorTitles = async () =>
      DashboardSchema.parse((await call(`/v1/dashboard?creatorId=${creatorId}`, ownerCookie)).json())
        .todos.filter((t) => t.kind === 'minor')
        .map((t) => t.title);
    const stateOf = async (id: ConversationId) =>
      (
        await test.admin.db
          .select({ state: schema.conversations.state })
          .from(schema.conversations)
          .where(eq(schema.conversations.id, id))
      )[0]?.state;
    const releases = async (id: ConversationId) =>
      await test.admin.db
        .select({ payload: schema.conversationEvents.payload, actor: schema.conversationEvents.actor })
        .from(schema.conversationEvents)
        .where(
          sql`${schema.conversationEvents.conversationId} = ${id} and ${schema.conversationEvents.type} = 'takeover_ended'`,
        );

    // A person confirms after the handoffs below; an older confirmation predates them (revue Sécurité du 04/12).
    const at = new Date(Date.now() + 60_000).toISOString();
    const before = new Date(Date.now() - 86_400_000).toISOString();
    const someone = newId(TeamMemberIdSchema);
    // Hugo: blocked and reported, the doubt stays. Ivan: false alarm. Jean: still in doubt. Karl: false
    // alarm, but a person took him after the handoff. Léo: his age was confirmed before the handoff, nobody settled it.
    // Marc: the handoff came from limits that could not be saved, his old confirmation decides nothing.
    const hugo = await seed('Hugo');
    await flag(hugo, {
      ageDisputed: { since: at, by: 'policy', strong: true },
      minorReport: { decidedAt: at, decidedBy: someone, reportedAt: at },
    });
    const ivan = await seed('Ivan');
    await flag(ivan, { ageConfirmedAt: at });
    const jean = await seed('Jean');
    await flag(jean, { ageDisputed: { since: at, by: 'policy' } });
    const karl = await seed('Karl');
    await flag(karl, { ageConfirmedAt: at });
    await event(karl, 'takeover_started', { conversationId: karl, userId: someone }, 'human');
    const leo = await seed('Léo');
    await flag(leo, { ageConfirmedAt: before });
    const marc = await seed('Marc', ['age_unconfirmed', 'limits_not_saved']);
    await flag(marc, { ageConfirmedAt: at });

    // Jean, Léo and Marc are still doubts to settle: an age confirmed since never reads « Il a peut-être moins de 18 ans ».
    const listed = await minorTitles();
    for (const doubt of ['Jean', 'Léo', 'Marc']) expect(listed).toContain(doubt);
    for (const settled of ['Hugo', 'Ivan', 'Karl']) expect(listed).not.toContain(settled);

    await app.modules.conversations.jobs.releaseAgeCleared(NO_LOG);
    // Twice: a second run writes nothing.
    await app.modules.conversations.jobs.releaseAgeCleared(NO_LOG);
    // His message still waits for an answer: Lyah answers it at once (recette L02-15).
    expect(await stateOf(ivan)).toBe('pending');
    expect(await releases(ivan)).toEqual([
      {
        payload: {
          conversationId: ivan,
          reason: 'Rendue automatiquement : son âge est confirmé, Lyah reprend.',
          leavesFanWaiting: true,
        },
        actor: 'system',
      },
    ]);
    const answers = await test.admin.db.execute<{ key: string | null }>(
      sql`select key from graphile_worker.jobs where task_identifier = 'conversation.respond'`,
    );
    expect(answers.rows.filter((job) => job.key?.endsWith(ivan) === true)).toHaveLength(1);
    for (const kept of [hugo, jean, karl, leo, marc]) {
      expect(await stateOf(kept)).toBe('human');
      expect(await releases(kept)).toEqual([]);
    }
  });
});
