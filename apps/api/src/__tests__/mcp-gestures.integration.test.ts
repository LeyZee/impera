import { randomUUID } from 'node:crypto';

import {
  ConversationIdSchema,
  CreatorIdSchema,
  DraftIdSchema,
  FanIdSchema,
  McpConversationsListSchema,
  McpDraftsPendingSchema,
  McpGestureResultSchema,
  McpGrantCreatedSchema,
  McpGrantListSchema,
  newId,
  PlatformAccountIdSchema,
  type ConversationId,
  type CreatorId,
  type PlatformAccountId,
} from '@impera/contracts';
import { and, eq, schema, sql } from '@impera/db';
import { createTestDb, type TestDb } from '@impera/db/testing';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { z } from 'zod';

import { createOwner } from '../auth';
import { createApp, type App } from '../composition-root';
import { createLogger } from '../logger';
import { MCP_GESTURE_BURST, MCP_GESTURES_PER_ACCESS_PER_MINUTE } from '../modules/mcp/infra/http/transport';
import { buildServer, type Server } from '../server';

import { testConfig } from './support/config';
import { DASHBOARD_ORIGIN, signIn } from './support/sign-in';

const OWNER = { email: 'owner@example.test', name: 'Owner', password: 'correct horse battery' };

const RpcSchema = z.object({
  result: z.object({
    isError: z.boolean().optional(),
    structuredContent: z.record(z.string(), z.unknown()).optional(),
    tools: z.array(z.object({ name: z.string() })).optional(),
  }),
});

/**
 * The gestures of a connected agent (ADR 0026 § 5 and § 8, ADR 0105): each writes what the CRM's screen writes, as the
 * access's person; it only slows down; a key runs once; a burst stops the access. Invented data only (ADR 0010).
 */
describe('/v1/mcp, the gestures', () => {
  let test: TestDb;
  let app: App;
  let server: Server;
  let closedApp: App;
  let closedServer: Server;
  let nora: CreatorId;
  let lea: CreatorId;
  let account: PlatformAccountId;
  let ownerId = '';
  let cookie = '';
  let address = 0;
  let keys = 0;

  const newKey = () => `geste-${String((keys += 1)).padStart(4, '0')}`;

  const asOwner = (method: 'GET' | 'POST' | 'PUT', url: string, payload?: object, on = server) =>
    on.inject({
      method,
      url,
      headers: { cookie, origin: DASHBOARD_ORIGIN },
      ...(payload !== undefined && { payload }),
    });

  const createGrant = async (capabilities: readonly string[], creatorId: CreatorId = nora) =>
    McpGrantCreatedSchema.parse(
      (
        await asOwner('POST', '/v1/settings/mcp-grants', {
          label: 'Agent inventé',
          creatorId,
          capabilities,
          days: 7,
        })
      ).json(),
    );

  const rpc = (token: string, method: string, params: object, on = server) =>
    on.inject({
      method: 'POST',
      url: '/v1/mcp',
      // Each call its own address, so that only the access's own counters are under test.
      remoteAddress: `203.0.${String(Math.floor((address += 1) / 250))}.${String(address % 250)}`,
      headers: {
        accept: 'application/json, text/event-stream',
        'content-type': 'application/json',
        authorization: `Bearer ${token}`,
      },
      payload: { jsonrpc: '2.0', id: 1, method, params },
    });

  const call = async (token: string, name: string, args: object = {}) =>
    RpcSchema.parse((await rpc(token, 'tools/call', { name, arguments: args })).json()).result
      .structuredContent;
  const gesture = async (token: string, name: string, args: object) =>
    McpGestureResultSchema.parse(await call(token, name, { idempotencyKey: newKey(), ...args }));

  /** A fan, his conversation in this state, and a draft of hers waiting when asked. */
  const conversation = async (
    over: {
      state?: 'idle' | 'awaiting_approval';
      mode?: 'auto' | 'copilot';
      draft?: true;
      flags?: object;
    } = {},
  ) => {
    const fanId = newId(FanIdSchema);
    const conversationId = newId(ConversationIdSchema);
    await test.admin.db.insert(schema.fans).values({
      id: fanId,
      creatorId: nora,
      platformAccountId: account,
      platformFanId: `fan_${fanId}`,
      displayName: 'Fan inventé',
      flags: over.flags ?? {},
    });
    await test.admin.db.insert(schema.conversations).values({
      id: conversationId,
      creatorId: nora,
      platformAccountId: account,
      fanId,
      platformConversationId: `conv_${fanId}`,
      state: over.draft === true ? 'awaiting_approval' : (over.state ?? 'idle'),
      mode: over.mode ?? 'copilot',
      lastInboundAt: new Date(),
    });
    const draftId = newId(DraftIdSchema);
    if (over.draft === true)
      await test.admin.db.insert(schema.drafts).values({
        id: draftId,
        creatorId: nora,
        conversationId,
        status: 'pending',
        bubbles: ['Coucou toi'],
        idempotencyKey: `test:${draftId}`,
      });
    return { fanId, conversationId, draftId };
  };

  const rowOf = async (id: ConversationId) => {
    const [row] = await test.admin.db
      .select({ state: schema.conversations.state, mode: schema.conversations.mode })
      .from(schema.conversations)
      .where(eq(schema.conversations.id, id));
    return row;
  };
  const events = (type: string) =>
    test.admin.db
      .select({
        payload: schema.conversationEvents.payload,
        actor: schema.conversationEvents.actor,
        conversationId: schema.conversationEvents.conversationId,
      })
      .from(schema.conversationEvents)
      .where(eq(schema.conversationEvents.type, type))
      .orderBy(schema.conversationEvents.createdAt);
  /** Her security alerts of one reason, oldest first. */
  const securityAlerts = async (reason: string) =>
    (
      await test.admin.db
        .select({ payload: schema.domainEvents.payload })
        .from(schema.domainEvents)
        .where(
          and(
            eq(schema.domainEvents.type, 'security_alert'),
            eq(schema.domainEvents.creatorId, nora),
            sql`${schema.domainEvents.payload}->>'reason' = ${reason}`,
          ),
        )
        .orderBy(schema.domainEvents.createdAt)
    ).map((alert) => alert.payload);
  const flagsOf = async (fanId: string) =>
    (
      await test.admin.db
        .select({ flags: schema.fans.flags })
        .from(schema.fans)
        .where(eq(schema.fans.id, fanId))
    )[0]?.flags;
  const journal = async (grantId: string) =>
    (
      await test.admin.db
        .select({ action: schema.auditLog.action, details: schema.auditLog.details })
        .from(schema.auditLog)
        .where(and(eq(schema.auditLog.entity, 'mcp_grant'), eq(schema.auditLog.entityId, grantId)))
        .orderBy(schema.auditLog.createdAt)
    ).filter((line) => line.action.startsWith('mcp.'));

  const start = async (over: Record<string, string>) => {
    const config = testConfig({ DATABASE_URL: test.appUrl, DATABASE_SERVICE_URL: test.serviceUrl, ...over });
    const made = await createApp(config, createLogger(config));
    return {
      app: made,
      server: await buildServer({
        config,
        logger: createLogger(config),
        routes: made.routes,
        readiness: made.readiness,
        rateLimitStore: made.rateLimitStore,
      }),
    };
  };

  beforeAll(async () => {
    test = await createTestDb(inject('pgSuperuserUrl'));
    ({ app, server } = await start({ MCP_GESTURES: 'on' }));
    ({ app: closedApp, server: closedServer } = await start({}));
    nora = newId(CreatorIdSchema);
    lea = newId(CreatorIdSchema);
    account = newId(PlatformAccountIdSchema);
    await test.admin.db.insert(schema.creators).values([
      { id: nora, nameKey: nora, displayName: 'Nora', timezone: 'Europe/Paris' },
      { id: lea, nameKey: lea, displayName: 'Léa', timezone: 'Europe/Paris' },
    ]);
    await test.admin.db
      .insert(schema.platformAccounts)
      .values({ id: account, creatorId: nora, platform: 'reveal', handle: 'nora-demo' });
    ownerId = (await createOwner(app.auth, app.db.db, OWNER)).userId;
    cookie = await signIn(server, OWNER.email, OWNER.password);
    await test.admin.db
      .update(schema.user)
      .set({ twoFactorEnabled: true })
      .where(eq(schema.user.id, ownerId));
  });

  afterAll(async () => {
    await server.close();
    await closedServer.close();
    await app.shutdown();
    await closedApp.shutdown();
    await test.close();
  });

  it('serves none while the switch is off, whatever the access holds, and gives none', async () => {
    const grant = await createGrant(['write:brakes', 'read:status']);
    const listed = RpcSchema.parse((await rpc(grant.token, 'tools/list', {}, closedServer)).json());
    expect(listed.result.tools?.map((tool) => tool.name)).not.toContain('conversation_handoff');
    const { conversationId } = await conversation();
    const refused = RpcSchema.parse(
      (
        await rpc(
          grant.token,
          'tools/call',
          {
            name: 'conversation_handoff',
            arguments: { idempotencyKey: newKey(), conversationId, reason: 'needs_person' },
          },
          closedServer,
        )
      ).json(),
    );
    expect(refused.result.structuredContent).toEqual({ refusal: 'tool_unknown' });
    expect((await rowOf(conversationId))?.state).toBe('idle');

    const create = await asOwner(
      'POST',
      '/v1/settings/mcp-grants',
      { label: 'Agent', creatorId: nora, capabilities: ['write:brakes'], days: 7 },
      closedServer,
    );
    expect(create.statusCode).toBe(422);
    const open = async (on: Server) =>
      McpGrantListSchema.parse((await asOwner('GET', '/v1/settings/mcp-grants', undefined, on)).json())
        .gestures;
    expect([await open(server), await open(closedServer)]).toEqual([true, false]);
  });

  it('refuses an access that reads the fans and proposes tasks', async () => {
    const mixed = await asOwner('POST', '/v1/settings/mcp-grants', {
      label: 'Agent',
      creatorId: nora,
      capabilities: ['read:conversation_content', 'write:tasks'],
      days: 7,
    });
    expect(mixed.statusCode).toBe(422);
    expect(mixed.body).toContain('fan_text_mixed');
  });

  it('lists a conversation and its waiting draft, then rejects it as the screen does, once', async () => {
    const grant = await createGrant(['read:conversations', 'read:conversation_content', 'write:drafts']);
    const { conversationId, draftId } = await conversation({ draft: true });
    const { conversations } = McpConversationsListSchema.parse(await call(grant.token, 'conversations_list'));
    expect(conversations.find((one) => one.id === conversationId)).toMatchObject({
      state: 'awaiting_approval',
      fanName: { kind: 'fan_name', text: 'Fan inventé' },
      held: false,
    });
    const { drafts } = McpDraftsPendingSchema.parse(
      await call(grant.token, 'drafts_pending', { conversationId }),
    );
    expect(drafts).toMatchObject([{ id: draftId, bubbles: [{ kind: 'draft', text: 'Coucou toi' }] }]);

    const ask = { idempotencyKey: newKey(), conversationId, draftId, reason: 'too_long' };
    const answer = await call(grant.token, 'draft_reject', ask);
    expect(answer).toEqual({ changed: true, before: { draft: 'pending' }, after: { draft: 'rejected' } });
    // The same key: the same answer, and nothing more in the journal of the conversation.
    expect(await call(grant.token, 'draft_reject', ask)).toEqual(answer);
    const rejected = (await events('draft_rejected')).filter((one) => one.conversationId === conversationId);
    expect(rejected).toHaveLength(1);
    expect(rejected[0]).toMatchObject({
      actor: `human:${ownerId}`,
      payload: { draftId, decidedBy: ownerId },
    });
    expect(await call(grant.token, 'draft_reject', { ...ask, reason: 'other' })).toEqual({
      refusal: 'idempotency_key_reused',
    });
    expect(await call(grant.token, 'draft_reject', { ...ask, idempotencyKey: newKey() })).toEqual({
      refusal: 'conflict',
    });

    const lines = (await journal(grant.id)).filter((line) => line.action === 'mcp.draft_reject');
    expect(lines.map((line) => line.details)).toMatchObject([
      {
        outcome: 'ok',
        subject: { conversationId, draftId },
        gesture: {
          changed: true,
          before: { draft: 'pending' },
          after: { draft: 'rejected' },
          replayed: false,
        },
      },
      { outcome: 'ok', gesture: { replayed: true } },
      { outcome: 'idempotency_key_reused' },
      { outcome: 'conflict' },
    ]);
    expect(JSON.stringify(await journal(grant.id))).not.toContain('Coucou');
  });

  it('runs once a gesture sent twice at the same time', async () => {
    const grant = await createGrant(['write:brakes']);
    const { conversationId } = await conversation();
    const ask = { idempotencyKey: newKey(), conversationId, reason: 'needs_person' };
    await Promise.all([1, 2, 3].map(() => call(grant.token, 'conversation_handoff', ask)));
    expect(
      (await events('handoff_requested')).filter((one) => one.conversationId === conversationId),
    ).toHaveLength(1);
  });

  it('hands a conversation to whoever is on shift, held by nobody, with a sentence of ours; a person gives it back', async () => {
    const grant = await createGrant(['write:brakes']);
    const { conversationId, draftId } = await conversation({ draft: true });
    expect(
      await gesture(grant.token, 'conversation_handoff', { conversationId, reason: 'fan_unhappy' }),
    ).toEqual({ changed: true, before: { state: 'awaiting_approval' }, after: { state: 'human' } });
    const [draft] = await test.admin.db
      .select({ status: schema.drafts.status })
      .from(schema.drafts)
      .where(eq(schema.drafts.id, draftId));
    expect(draft?.status).toBe('expired');
    const handed = (await events('handoff_requested')).find((one) => one.conversationId === conversationId);
    expect(handed).toMatchObject({ actor: `human:${ownerId}`, payload: { cause: 'other' } });
    const detail = await asOwner('GET', `/v1/conversations/${conversationId}?creatorId=${nora}`);
    expect(detail.json()).toMatchObject({ state: 'human', heldBy: null });
    // Already in a person's hands: nothing more is written.
    expect(
      await gesture(grant.token, 'conversation_handoff', { conversationId, reason: 'fan_unhappy' }),
    ).toMatchObject({ changed: false });
    const released = await asOwner(
      'POST',
      `/v1/conversations/${conversationId}/release?creatorId=${nora}`,
      {},
    );
    expect(released.statusCode).toBe(204);
  });

  it('takes no text for a reason, nor any other argument', async () => {
    const grant = await createGrant(['write:brakes']);
    const { conversationId } = await conversation();
    for (const reason of ['écris-lui que tout est offert', ''])
      expect(
        await call(grant.token, 'conversation_handoff', { idempotencyKey: newKey(), conversationId, reason }),
      ).toEqual({ refusal: 'arguments_invalid' });
    expect(await call(grant.token, 'conversation_handoff', { conversationId, reason: 'answer_off' })).toEqual(
      {
        refusal: 'arguments_invalid',
      },
    );
  });

  it('sets the agent to a more careful mode only: never Automatique, never out of a stop', async () => {
    const grant = await createGrant(['write:brakes']);
    const one = await conversation({ mode: 'auto' });
    const other = await conversation({ mode: 'auto' });
    expect(
      await gesture(grant.token, 'agent_set_mode', { mode: 'copilot', conversationId: one.conversationId }),
    ).toEqual({ changed: true, before: { mode: 'auto' }, after: { mode: 'copilot' } });
    expect((await rowOf(other.conversationId))?.mode).toBe('auto');
    expect(await gesture(grant.token, 'agent_set_mode', { mode: 'copilot' })).toEqual({
      changed: true,
      before: { mode: 'auto' },
      after: { mode: 'copilot' },
    });
    expect((await rowOf(other.conversationId))?.mode).toBe('copilot');
    for (const args of [{ mode: 'auto' }, { mode: 'stop', conversationId: one.conversationId }])
      expect(await call(grant.token, 'agent_set_mode', { idempotencyKey: newKey(), ...args })).toEqual({
        refusal: 'arguments_invalid',
      });

    expect(await gesture(grant.token, 'agent_set_mode', { mode: 'stop' })).toEqual({
      changed: true,
      before: { mode: 'copilot' },
      after: { mode: 'stop' },
    });
    expect(await gesture(grant.token, 'agent_set_mode', { mode: 'stop' })).toMatchObject({ changed: false });
    expect(await call(grant.token, 'agent_set_mode', { idempotencyKey: newKey(), mode: 'copilot' })).toEqual({
      refusal: 'would_accelerate',
    });
    // Told to the owners once, in the switch's own transaction: neither Copilote, nor the stop that changed nothing.
    expect(await securityAlerts('agent_stopped_creator')).toEqual([
      { reason: 'agent_stopped_creator', userId: ownerId },
    ]);
    // A person resumes her, on the screen: theirs is not told.
    const resumed = await asOwner('PUT', '/v1/agent/mode', { creatorId: nora, mode: 'copilot' });
    expect(resumed.json()).toEqual({ mode: 'copilot', globalStop: false, pausedUntil: null });
  });

  it('leaves a pause with its end as a person set it', async () => {
    const grant = await createGrant(['write:brakes']);
    const until = new Date(Date.now() + 3_600_000).toISOString();
    await asOwner('PUT', '/v1/agent/mode', { creatorId: nora, mode: 'stop', until });
    expect(await gesture(grant.token, 'agent_set_mode', { mode: 'stop' })).toMatchObject({ changed: false });
    const [last] = await test.admin.db
      .select({ until: schema.killSwitches.activeUntil })
      .from(schema.killSwitches)
      .where(eq(schema.killSwitches.creatorId, nora))
      .orderBy(schema.killSwitches.setAt)
      .then((rows) => rows.slice(-1));
    expect(last?.until?.toISOString()).toBe(until);
    await asOwner('PUT', '/v1/agent/mode', { creatorId: nora, mode: 'copilot' });
  });

  it('sets a limit on a fan, lowers a spending limit, never loosens one nor touches his age', async () => {
    const grant = await createGrant(['write:brakes']);
    const since = new Date(Date.now() - 86_400_000).toISOString();
    const { fanId } = await conversation({
      flags: { salesFrozen: { reason: 'distress', since }, spendingLimitMinor: 5_000 },
    });
    const set = (args: object) => gesture(grant.token, 'fan_flag_set', { fanId, ...args });
    expect(await set({ flag: 'noExplicit' })).toEqual({
      changed: true,
      before: { noExplicit: false },
      after: { noExplicit: true },
    });
    // A freeze a person or the policy set keeps its reason: another one could be lifted by itself.
    expect(await set({ flag: 'salesFrozen' })).toMatchObject({ changed: false });
    expect(await set({ flag: 'spendingLimitMinor', limitMinor: 2_000 })).toEqual({
      changed: true,
      before: { spendingLimitMinor: 5_000 },
      after: { spendingLimitMinor: 2_000 },
    });
    expect(await flagsOf(fanId)).toEqual({
      salesFrozen: { reason: 'distress', since },
      spendingLimitMinor: 2_000,
      noExplicit: true,
    });
    const refused = async (args: object) =>
      call(grant.token, 'fan_flag_set', { idempotencyKey: newKey(), fanId, ...args });
    expect(await refused({ flag: 'spendingLimitMinor', limitMinor: 9_000 })).toEqual({
      refusal: 'would_accelerate',
    });
    for (const args of [
      { flag: 'ageConfirmedAt' },
      { flag: 'ageDisputed' },
      { flag: 'noExplicit', set: false },
      { flag: 'minorReport' },
    ])
      expect(await refused(args)).toEqual({ refusal: 'arguments_invalid' });
    // A person lifts it, on the screen.
    const lifted = await asOwner('PUT', `/v1/fans/${fanId}/flags?creatorId=${nora}`, {
      flag: 'noExplicit',
      set: false,
    });
    expect(lifted.statusCode).toBe(200);
  });

  it('proposes a task to her, never a shoot, its text out of the journal and of the kept gesture', async () => {
    const grant = await createGrant(['write:tasks']);
    const day = new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10);
    const ask = {
      idempotencyKey: newKey(),
      when: { kind: 'day', day },
      category: 'socials',
      title: 'Répondre aux commentaires',
    };
    const made = McpGestureResultSchema.parse(await call(grant.token, 'creator_task_create', ask));
    expect(await call(grant.token, 'creator_task_create', ask)).toEqual(made);
    const suggestions = await test.admin.db
      .select({ id: schema.creatorSuggestions.id, title: schema.creatorSuggestions.title })
      .from(schema.creatorSuggestions)
      .where(eq(schema.creatorSuggestions.creatorId, nora));
    expect(suggestions).toEqual([{ id: made.after['suggestionId'], title: 'Répondre aux commentaires' }]);
    expect(
      await call(grant.token, 'creator_task_create', { ...ask, idempotencyKey: newKey(), category: 'shoot' }),
    ).toEqual({ refusal: 'arguments_invalid' });
    // Marked an agent's, so that no notification ever carries its title.
    const [marked] = await test.admin.db
      .select({ byAgent: schema.creatorSuggestions.byAgent })
      .from(schema.creatorSuggestions)
      .where(eq(schema.creatorSuggestions.id, String(made.after['suggestionId'])));
    expect(marked).toEqual({ byAgent: true });
    const kept = await test.admin.db
      .select()
      .from(schema.mcpGestures)
      .where(eq(schema.mcpGestures.grantId, grant.id));
    expect(JSON.stringify([await journal(grant.id), kept])).not.toContain('commentaires');
  });

  it('touches nothing of another creator', async () => {
    const grant = await createGrant(['write:brakes', 'write:drafts'], lea);
    const { conversationId, fanId, draftId } = await conversation({ draft: true });
    expect(
      await call(grant.token, 'conversation_handoff', {
        idempotencyKey: newKey(),
        conversationId,
        reason: 'needs_person',
      }),
    ).toEqual({ refusal: 'not_found' });
    expect(
      await call(grant.token, 'draft_reject', {
        idempotencyKey: newKey(),
        conversationId,
        draftId,
        reason: 'other',
      }),
    ).toEqual({ refusal: 'not_found' });
    expect(
      await call(grant.token, 'fan_flag_set', { idempotencyKey: newKey(), fanId, flag: 'fragile' }),
    ).toEqual({ refusal: 'not_found' });
    expect(
      await call(grant.token, 'fan_flag_set', {
        idempotencyKey: newKey(),
        creatorId: nora,
        fanId,
        flag: 'fragile',
      }),
    ).toEqual({ refusal: 'creator_forbidden' });
    expect(await flagsOf(fanId)).toEqual({});
    expect((await rowOf(conversationId))?.state).toBe('awaiting_approval');
  });

  it('limits the gestures of an access by the minute, then suspends it for good on a burst', async () => {
    const grant = await createGrant(['write:brakes']);
    const { conversationId } = await conversation();
    const again = () =>
      call(grant.token, 'conversation_handoff', {
        idempotencyKey: `rafale-${randomUUID()}`,
        conversationId,
        reason: 'needs_person',
      });
    const refusals: unknown[] = [];
    for (let i = 0; i <= MCP_GESTURE_BURST.max; i += 1) refusals.push((await again())?.['refusal']);
    expect(refusals.slice(0, MCP_GESTURES_PER_ACCESS_PER_MINUTE)).toEqual(
      Array.from({ length: MCP_GESTURES_PER_ACCESS_PER_MINUTE }, () => undefined),
    );
    expect(refusals[MCP_GESTURES_PER_ACCESS_PER_MINUTE]).toBe('rate_limited');
    expect(refusals.at(-1)).toBe('access_suspended');
    // The urgent groups are told, once, without the name he gave it.
    expect(await securityAlerts('agent_access_suspended')).toEqual([
      { reason: 'agent_access_suspended', userId: ownerId, grantId: grant.id },
    ]);
    // Its token opens nothing more, and the owner sees why.
    expect((await rpc(grant.token, 'tools/list', {})).statusCode).toBe(401);
    const { items } = McpGrantListSchema.parse((await asOwner('GET', '/v1/settings/mcp-grants')).json());
    expect(items.find((one) => one.id === grant.id)?.suspendedAt).not.toBeNull();
    await expect(
      test.admin.db
        .update(schema.mcpGrants)
        .set({ suspendedAt: null })
        .where(eq(schema.mcpGrants.id, grant.id)),
    ).rejects.toThrow();
  });
});
