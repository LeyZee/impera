import {
  AgentHoursViewSchema,
  CreatorListSchema,
  CreatorIdSchema,
  newId,
  DEFAULT_AGENT_HOURS,
  nextReplyOpening,
  reopenJobKey,
  SUGGESTED_REPLY_SLOTS,
  TeamMemberIdSchema,
  type AgentHours,
} from '@impera/contracts';
import { eq, schema, sql } from '@impera/db';
import { createTestDb, type TestDb } from '@impera/db/testing';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { z } from 'zod';

import { createOwner } from '../auth';
import { createApp, type App } from '../composition-root';
import { createLogger } from '../logger';
import { buildServer, type Server } from '../server';

import { testConfig } from './support/config';
import { DASHBOARD_ORIGIN, signIn } from './support/sign-in';
import { giveTeamPlace } from './support/team-place';

const OWNER = { email: 'owner@example.test', name: 'Owner', password: 'correct horse battery' };
const OPERATOR = { email: 'operator@example.test', name: 'Operator', password: 'staple battery horse' };

describe('creators (GET /v1/creators, pnpm creator:create)', () => {
  let test: TestDb;
  let app: App;
  let server: Server;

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
    await createOwner(app.auth, app.db.db, OWNER);
  });

  async function reopenJobs(creatorId: string) {
    const result = await test.admin.db.execute(
      sql`select run_at, payload from graphile_worker._private_jobs where key = ${reopenJobKey(creatorId)}`,
    );
    return z.array(z.object({ run_at: z.coerce.date(), payload: z.unknown() })).parse(result.rows);
  }

  afterAll(async () => {
    await server.close();
    await app.shutdown();
    await test.close();
  });

  it('creates a creator with an audit line, Paris time by default, and refuses a made-up zone', async () => {
    const creator = await app.modules.persona.creators.create({ displayName: '  Zoé  ' });
    expect(creator).toMatchObject({ displayName: 'Zoé', timezone: 'Europe/Paris' });
    const audit = await test.admin.db
      .select({ action: schema.auditLog.action })
      .from(schema.auditLog)
      .where(eq(schema.auditLog.entityId, creator.id));
    expect(audit).toEqual([{ action: 'creator.create' }]);
    await expect(
      app.modules.persona.creators.create({ displayName: 'X', timezone: 'Europe/Atlantis' }),
    ).rejects.toThrow();
  });

  it('lists every creator to the owner and only their own to an operator', async () => {
    const anna = await app.modules.persona.creators.create({ displayName: 'Anna' });
    // A zone typed in the wrong case is stored as the runtime spells it (recette 28/10).
    const bea = await app.modules.persona.creators.create({
      displayName: 'Bea',
      timezone: 'europe/brussels',
    });
    expect(bea.timezone).toBe('Europe/Brussels');
    const { userId } = await createOwner(app.auth, app.db.db, OPERATOR);
    await test.admin.db
      .update(schema.user)
      .set({ role: 'operator', creatorIds: [anna.id] })
      .where(eq(schema.user.id, userId));
    await giveTeamPlace(test.admin.db, userId);

    expect((await server.inject({ method: 'GET', url: '/v1/creators' })).statusCode).toBe(401);
    const owner = await server.inject({
      method: 'GET',
      url: '/v1/creators',
      headers: { cookie: await signIn(server, OWNER.email, OWNER.password) },
    });
    const listed = owner.json<{ creators: { displayName: string; timezone: string }[] }>().creators;
    expect(listed.map((c) => c.displayName)).toEqual(['Anna', 'Bea', 'Zoé']);
    expect(listed[1]?.timezone).toBe('Europe/Brussels');
    const operator = await server.inject({
      method: 'GET',
      url: '/v1/creators',
      headers: { cookie: await signIn(server, OPERATOR.email, OPERATOR.password) },
    });
    expect(operator.json()).toEqual({
      creators: [{ id: anna.id, displayName: 'Anna', timezone: 'Europe/Paris', hasAvatar: false }],
    });
  });

  it('lists to a chatter the creators routed to him, name and zone only, and none once he is away (CHAT-01)', async () => {
    const [cara, dana] = await Promise.all([
      app.modules.persona.creators.create({ displayName: 'Cara' }),
      app.modules.persona.creators.create({ displayName: 'Dana' }),
    ]);
    const email = 'chatter-list@example.test';
    const { userId } = await createOwner(app.auth, app.db.db, {
      email,
      name: 'Chatter',
      password: 'correct horse battery',
    });
    await test.admin.db
      .update(schema.user)
      .set({ role: 'operator', creatorIds: [cara.id] })
      .where(eq(schema.user.id, userId));
    // An invented member (ADR 0010): his scope is `self`, his creators move to `routedCreatorIds`.
    await test.admin.db.insert(schema.teamMembers).values({
      id: newId(TeamMemberIdSchema),
      userId,
      teamRole: 'chatter',
      firstName: 'Prénom',
      lastName: 'Inventé',
      displayName: 'Chatter',
      country: 'BJ',
      timeZone: 'Africa/Porto-Novo',
      joinedOn: '2026-10-01',
    });
    const headers = { cookie: await signIn(server, email, 'correct horse battery') };
    const listed = await server.inject({ method: 'GET', url: '/v1/creators', headers });
    expect(listed.json()).toEqual({
      creators: [{ id: cara.id, displayName: 'Cara', timezone: 'Europe/Paris', hasAvatar: false }],
    });
    expect(JSON.stringify(listed.json())).not.toContain(dana.id);
    // Her name opens nothing else: the agent's hours stay the owner's.
    const hours = await server.inject({ method: 'GET', url: `/v1/creators/${cara.id}/agent-hours`, headers });
    expect(hours.statusCode).toBe(403);
    // Away (suspended), he reads no creator at all (ADR 0024).
    await test.admin.db
      .update(schema.teamMembers)
      .set({ status: 'suspended' })
      .where(eq(schema.teamMembers.userId, userId));
    expect((await server.inject({ method: 'GET', url: '/v1/creators', headers })).json()).toEqual({
      creators: [],
    });
  });

  it('creates her once when the same form is sent twice at the same time (recette 28/10)', async () => {
    const id = newId(CreatorIdSchema);
    const [first, second] = await Promise.all([
      app.modules.persona.creators.create({ id, displayName: 'Inès' }),
      app.modules.persona.creators.create({ id, displayName: 'Inès' }),
    ]);
    expect(first).toEqual(second);
    expect(first.id).toBe(id);
    const rows = await test.admin.db.select().from(schema.creators).where(eq(schema.creators.id, id));
    expect(rows).toHaveLength(1);
    const audit = await test.admin.db.select().from(schema.auditLog).where(eq(schema.auditLog.entityId, id));
    expect(audit).toHaveLength(1);
    // The same id with another name is not a replay: 409, and she keeps her name.
    const cookie = await signIn(server, OWNER.email, OWNER.password);
    const other = await server.inject({
      method: 'POST',
      url: '/v1/creators',
      headers: { cookie, origin: DASHBOARD_ORIGIN },
      payload: { id, displayName: 'Inès B' },
    });
    expect(other.statusCode).toBe(409);
    expect(other.json<{ error: { code: string } }>().error.code).toBe('creator_conflict');
    const [kept] = await test.admin.db.select().from(schema.creators).where(eq(schema.creators.id, id));
    expect(kept?.displayName).toBe('Inès');
  });

  it('refuses a second creator of the same name, case, accents and spaces aside (Charles, 28/10)', async () => {
    const cookie = await signIn(server, OWNER.email, OWNER.password);
    const post = (payload: object) =>
      server.inject({
        method: 'POST',
        url: '/v1/creators',
        headers: { cookie, origin: DASHBOARD_ORIGIN },
        payload,
      });
    const code = (response: Awaited<ReturnType<typeof post>>) => [
      response.statusCode,
      response.json<{ error?: { code: string } }>().error?.code,
    ];
    const id = newId(CreatorIdSchema);
    const first = await post({ id, displayName: 'Maëlle' });
    expect(first.statusCode).toBe(201);
    // The same form again is still a replay, not a twin.
    const replay = await post({ id, displayName: 'Maëlle' });
    expect([replay.statusCode, replay.json()]).toEqual([201, first.json()]);

    for (const twin of ['maëlle', 'MAELLE', '  Maelle ', 'Mae\u0308lle', 'Maë\u200Blle']) {
      expect(code(await post({ id: newId(CreatorIdSchema), displayName: twin }))).toEqual([
        409,
        'creator_name_conflict',
      ]);
    }
    // From `pnpm creator:create` too.
    await expect(app.modules.persona.creators.create({ displayName: 'maelle' })).rejects.toMatchObject({
      code: 'creator_name_conflict',
    });
    // A name without a letter is no name.
    for (const blank of ['\u200B', '...', '—']) {
      expect((await post({ id: newId(CreatorIdSchema), displayName: blank })).statusCode).toBe(400);
    }
    const rows = await test.admin.db
      .select({ id: schema.creators.id })
      .from(schema.creators)
      .where(eq(schema.creators.nameKey, 'maelle'));
    expect(rows).toEqual([{ id }]);
    const audit = await test.admin.db
      .select({ entityId: schema.auditLog.entityId })
      .from(schema.auditLog)
      .where(
        sql`${schema.auditLog.action} = 'creator.create' and ${schema.auditLog.details}->>'displayName' ilike 'ma%lle'`,
      );
    expect(audit).toEqual([{ entityId: id }]);
  });

  it('makes one creator of two forms sent at once under the same name', async () => {
    const results = await Promise.allSettled([
      app.modules.persona.creators.create({ id: newId(CreatorIdSchema), displayName: 'Solène' }),
      app.modules.persona.creators.create({ id: newId(CreatorIdSchema), displayName: 'solene' }),
      app.modules.persona.creators.create({ id: newId(CreatorIdSchema), displayName: 'SOLÈNE' }),
    ]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    for (const refused of results.filter((r) => r.status === 'rejected')) {
      expect(refused.reason).toMatchObject({ code: 'creator_name_conflict' });
    }
    const rows = await test.admin.db
      .select()
      .from(schema.creators)
      .where(eq(schema.creators.nameKey, 'solene'));
    expect(rows).toHaveLength(1);
  });

  it('lets the owner alone read and set her hours (P3-14), with a recent sign-in, back to the defaults on null', async () => {
    const nora = await app.modules.persona.creators.create({
      displayName: 'Nora',
      timezone: 'Europe/Brussels',
    });
    const url = `/v1/creators/${nora.id}/agent-hours`;
    const owner = { cookie: await signIn(server, OWNER.email, OWNER.password), origin: DASHBOARD_ORIGIN };
    const operator = {
      cookie: await signIn(server, OPERATOR.email, OPERATOR.password),
      origin: DASHBOARD_ORIGIN,
    };
    const slots: AgentHours = {
      ...DEFAULT_AGENT_HOURS,
      reply: { mode: 'slots', slots: [...SUGGESTED_REPLY_SLOTS] },
    };
    const read = async () => {
      const response = await server.inject({ method: 'GET', url, headers: owner });
      expect(response.statusCode).toBe(200);
      return AgentHoursViewSchema.parse(response.json());
    };
    const put = (headers: Record<string, string>, hours: unknown) =>
      server.inject({ method: 'PUT', url, headers, payload: { hours } });

    expect(await read()).toEqual({
      hours: DEFAULT_AGENT_HOURS,
      isDefault: true,
      invalidStored: false,
      timeZone: 'Europe/Brussels',
    });
    expect((await server.inject({ method: 'GET', url, headers: operator })).statusCode).toBe(403);
    expect((await put(operator, slots)).statusCode).toBe(403);

    const set = await put(owner, slots);
    expect(set.statusCode).toBe(200);
    expect(AgentHoursViewSchema.parse(set.json())).toEqual({
      hours: slots,
      isDefault: false,
      invalidStored: false,
      timeZone: 'Europe/Brussels',
    });
    // The fans her old hours put off wait for her next opening under the new ones: 9:00 in Brussels at the latest.
    const [moved] = await reopenJobs(nora.id);
    expect(moved?.run_at.getTime()).toBe(
      nextReplyOpening(slots, 'Europe/Brussels', moved?.run_at ?? new Date()).getTime(),
    );
    expect(await read()).toMatchObject({ isDefault: false, hours: slots });

    // Two slots of one day that overlap: refused, the stored hours kept.
    const [monday] = SUGGESTED_REPLY_SLOTS;
    const overlapping = {
      ...slots,
      reply: { mode: 'slots', slots: [monday, { ...monday, startMinute: 600 }] },
    };
    expect((await put(owner, overlapping)).statusCode).toBe(400);
    expect((await read()).hours).toEqual(slots);

    const missing = '0199f2a0-0000-7000-8000-0000000000ff';
    const unknown = await server.inject({
      method: 'PUT',
      url: `/v1/creators/${missing}/agent-hours`,
      headers: owner,
      payload: { hours: null },
    });
    expect([unknown.statusCode, unknown.json<{ error: { code: string } }>().error.code]).toEqual([
      404,
      'creator_not_found',
    ]);

    expect((await put(owner, null)).statusCode).toBe(200);
    expect(await read()).toMatchObject({ hours: DEFAULT_AGENT_HOURS, isDefault: true, invalidStored: false });
    // Back to always open: those who wait are answered now, not at the opening the old hours gave.
    const [now] = await reopenJobs(nora.id);
    expect(now?.run_at.getTime()).toBeLessThanOrEqual(Date.now());
    expect(now?.payload).toMatchObject({ creatorId: nora.id });
    const audit = await test.admin.db
      .select({ action: schema.auditLog.action })
      .from(schema.auditLog)
      .where(eq(schema.auditLog.entityId, nora.id));
    expect(audit.map((line) => line.action)).toEqual([
      'creator.create',
      'creator.agent_hours',
      'creator.agent_hours',
    ]);

    // A change asks for the password again after 10 minutes; reading does not.
    await test.admin.db.execute(
      sql`update "session" set reauthenticated_at = now() - interval '11 minutes' where user_id = (select id from "user" where email = ${OWNER.email})`,
    );
    const stale = await put(owner, slots);
    expect([stale.statusCode, stale.json<{ error: { code: string } }>().error.code]).toEqual([
      403,
      'reauthentication_forbidden',
    ]);
    expect((await read()).isDefault).toBe(true);
  });

  it('lets the owner alone move her to another zone, with a recent sign-in and an audit line', async () => {
    const lou = await app.modules.persona.creators.create({ displayName: 'Lou', timezone: 'Europe/Paris' });
    // Her hours by slots: the opening moves with her clock.
    const slots: AgentHours = {
      ...DEFAULT_AGENT_HOURS,
      reply: { mode: 'slots', slots: [...SUGGESTED_REPLY_SLOTS] },
    };
    await app.modules.persona.creators.setAgentHours(lou.id, slots, 'system');
    const url = `/v1/creators/${lou.id}`;
    const owner = { cookie: await signIn(server, OWNER.email, OWNER.password), origin: DASHBOARD_ORIGIN };
    const operator = {
      cookie: await signIn(server, OPERATOR.email, OPERATOR.password),
      origin: DASHBOARD_ORIGIN,
    };
    const patch = (headers: Record<string, string>, payload: Record<string, string>, at = url) =>
      server.inject({ method: 'PATCH', url: at, headers, payload });
    const status = (response: Awaited<ReturnType<typeof patch>>) => [
      response.statusCode,
      response.json<{ error?: { code: string } }>().error?.code,
    ];
    const zone = async () =>
      (await test.admin.db.select().from(schema.creators).where(eq(schema.creators.id, lou.id)))[0]?.timezone;
    const audits = () =>
      test.admin.db
        .select({
          action: schema.auditLog.action,
          details: schema.auditLog.details,
          userId: schema.auditLog.userId,
        })
        .from(schema.auditLog)
        .where(
          sql`${schema.auditLog.entityId} = ${lou.id} and ${schema.auditLog.action} = 'creator.timezone'`,
        );

    expect(status(await patch(operator, { timezone: 'America/New_York' }))).toEqual([403, 'role_forbidden']);
    expect(status(await patch(owner, { timezone: 'Europe/Atlantis' }))).toEqual([400, 'request_invalid']);
    // Nothing to change, or a field this route does not know: refused, nothing written.
    expect(status(await patch(owner, {}))).toEqual([400, 'request_invalid']);
    expect(status(await patch(owner, { timezone: 'America/New_York', handle: 'lou' }))).toEqual([
      400,
      'request_invalid',
    ]);
    expect(await zone()).toBe('Europe/Paris');

    const moved = await patch(owner, { timezone: 'america/new_york' });
    expect(moved.statusCode).toBe(200);
    expect(moved.json()).toEqual({ id: lou.id, displayName: 'Lou', timezone: 'America/New_York' });
    expect(await zone()).toBe('America/New_York');
    const [owner_] = await test.admin.db
      .select({ id: schema.user.id })
      .from(schema.user)
      .where(eq(schema.user.email, OWNER.email));
    expect(await audits()).toEqual([
      {
        action: 'creator.timezone',
        details: { from: 'Europe/Paris', to: 'America/New_York' },
        userId: owner_?.id,
      },
    ]);
    // Those who wait are answered at her next opening on her new clock.
    const [reopen] = await reopenJobs(lou.id);
    expect(reopen?.run_at.getTime()).toBe(
      nextReplyOpening(slots, 'America/New_York', reopen?.run_at ?? new Date()).getTime(),
    );
    // Her hours read on the new clock.
    const hours = await server.inject({ method: 'GET', url: `${url}/agent-hours`, headers: owner });
    expect(AgentHoursViewSchema.parse(hours.json()).timeZone).toBe('America/New_York');

    // The same zone again: nothing written.
    expect((await patch(owner, { timezone: 'America/New_York' })).statusCode).toBe(200);
    expect(await audits()).toHaveLength(1);

    const missing = '0199f2a0-0000-7000-8000-0000000000fe';
    expect(status(await patch(owner, { timezone: 'Europe/Paris' }, `/v1/creators/${missing}`))).toEqual([
      404,
      'creator_not_found',
    ]);

    // A change asks for the password again after 10 minutes.
    await test.admin.db.execute(
      sql`update "session" set reauthenticated_at = now() - interval '11 minutes' where user_id = (select id from "user" where email = ${OWNER.email})`,
    );
    expect(status(await patch(owner, { timezone: 'Asia/Tokyo' }))).toEqual([
      403,
      'reauthentication_forbidden',
    ]);
    expect(await zone()).toBe('America/New_York');
    expect(await audits()).toHaveLength(1);
  });

  it('lets the owner alone rename her, unique by name, with a recent sign-in and an audit line (ADR 0071)', async () => {
    const [mia] = await Promise.all([
      app.modules.persona.creators.create({ displayName: 'Mia x' }),
      app.modules.persona.creators.create({ displayName: 'Nina' }),
    ]);
    const url = `/v1/creators/${mia.id}`;
    const owner = { cookie: await signIn(server, OWNER.email, OWNER.password), origin: DASHBOARD_ORIGIN };
    const operator = {
      cookie: await signIn(server, OPERATOR.email, OPERATOR.password),
      origin: DASHBOARD_ORIGIN,
    };
    const patch = (headers: Record<string, string>, payload: Record<string, string>) =>
      server.inject({ method: 'PATCH', url, headers, payload });
    const status = (response: Awaited<ReturnType<typeof patch>>) => [
      response.statusCode,
      response.json<{ error?: { code: string } }>().error?.code,
    ];
    const stored = async () =>
      (
        await test.admin.db
          .select({ displayName: schema.creators.displayName, nameKey: schema.creators.nameKey })
          .from(schema.creators)
          .where(eq(schema.creators.id, mia.id))
      )[0];
    const renames = () =>
      test.admin.db
        .select({ details: schema.auditLog.details })
        .from(schema.auditLog)
        .where(sql`${schema.auditLog.entityId} = ${mia.id} and ${schema.auditLog.action} = 'creator.rename'`);

    expect(status(await patch(operator, { displayName: 'Mia' }))).toEqual([403, 'role_forbidden']);
    expect(status(await patch(owner, { displayName: '  ' }))).toEqual([400, 'request_invalid']);
    // Another creator's name, case and accents aside: refused, and her zone does not move either.
    expect(status(await patch(owner, { displayName: 'NÎNA', timezone: 'Asia/Tokyo' }))).toEqual([
      409,
      'creator_name_conflict',
    ]);
    expect(await stored()).toEqual({ displayName: 'Mia x', nameKey: 'mia x' });
    expect((await app.modules.persona.creators.list([mia.id]))[0]?.timezone).toBe('Europe/Paris');

    const renamed = await patch(owner, { displayName: ' Mia ' });
    expect(renamed.statusCode).toBe(200);
    expect(renamed.json()).toEqual({ id: mia.id, displayName: 'Mia', timezone: 'Europe/Paris' });
    expect(await stored()).toEqual({ displayName: 'Mia', nameKey: 'mia' });
    expect(await renames()).toEqual([{ details: { from: 'Mia x', to: 'Mia' } }]);
    // The same name again: nothing written. Her own name in another case is hers to take.
    expect((await patch(owner, { displayName: 'Mia' })).statusCode).toBe(200);
    expect(await renames()).toHaveLength(1);
    expect((await patch(owner, { displayName: 'MIA' })).statusCode).toBe(200);
    expect(await renames()).toHaveLength(2);
    // Her old name is free again.
    expect((await app.modules.persona.creators.create({ displayName: 'Mia x' })).displayName).toBe('Mia x');

    await test.admin.db.execute(
      sql`update "session" set reauthenticated_at = now() - interval '11 minutes' where user_id = (select id from "user" where email = ${OWNER.email})`,
    );
    expect(status(await patch(owner, { displayName: 'Mila' }))).toEqual([403, 'reauthentication_forbidden']);
    expect((await stored())?.displayName).toBe('MIA');
  });

  it('lets the owner alone give her a tint, one of eight or none, with an audit line', async () => {
    const elise = await app.modules.persona.creators.create({ displayName: 'Élise' });
    const url = `/v1/creators/${elise.id}`;
    const owner = { cookie: await signIn(server, OWNER.email, OWNER.password), origin: DASHBOARD_ORIGIN };
    const operator = {
      cookie: await signIn(server, OPERATOR.email, OPERATOR.password),
      origin: DASHBOARD_ORIGIN,
    };
    const patch = (headers: Record<string, string>, payload: Record<string, unknown>) =>
      server.inject({ method: 'PATCH', url, headers, payload });
    const status = (response: Awaited<ReturnType<typeof patch>>) => [
      response.statusCode,
      response.json<{ error?: { code: string } }>().error?.code,
    ];
    const listed = async () =>
      CreatorListSchema.parse(
        (await server.inject({ method: 'GET', url: '/v1/creators', headers: owner })).json(),
      ).creators.find((creator) => creator.id === elise.id)?.tint;
    const tints = () =>
      test.admin.db
        .select({ details: schema.auditLog.details })
        .from(schema.auditLog)
        .where(sql`${schema.auditLog.entityId} = ${elise.id} and ${schema.auditLog.action} = 'creator.tint'`);

    // Before one is chosen: none given, the neutral tint.
    expect(await listed()).toBeUndefined();
    expect(status(await patch(operator, { tint: 4 }))).toEqual([403, 'role_forbidden']);
    expect(status(await patch(owner, { tint: 9 }))).toEqual([400, 'request_invalid']);
    expect(status(await patch(owner, { tint: 0 }))).toEqual([400, 'request_invalid']);
    expect(status(await patch(owner, { tint: 2.5 }))).toEqual([400, 'request_invalid']);
    expect(await tints()).toHaveLength(0);

    const tinted = await patch(owner, { tint: 4 });
    expect(tinted.statusCode).toBe(200);
    expect(tinted.json()).toEqual({ id: elise.id, displayName: 'Élise', timezone: 'Europe/Paris', tint: 4 });
    expect(await listed()).toBe(4);
    expect(await tints()).toEqual([{ details: { from: null, to: 4 } }]);
    // The same tint again: nothing written.
    expect((await patch(owner, { tint: 4 })).statusCode).toBe(200);
    expect(await tints()).toHaveLength(1);

    // Back to none.
    const neutral = await patch(owner, { tint: null });
    expect(neutral.statusCode).toBe(200);
    expect(neutral.json()).toEqual({ id: elise.id, displayName: 'Élise', timezone: 'Europe/Paris' });
    expect(await listed()).toBeUndefined();
    expect(await tints()).toHaveLength(2);
    expect(await tints()).toContainEqual({ details: { from: 4, to: null } });

    // The base refuses a tint out of range whoever writes it.
    await expect(
      test.admin.db.update(schema.creators).set({ tint: 9 }).where(eq(schema.creators.id, elise.id)),
    ).rejects.toThrow();
  });

  it('says when her stored hours no longer read, and follows the defaults', async () => {
    const iris = await app.modules.persona.creators.create({ displayName: 'Iris' });
    // Hours a later contract would refuse: every slot switched off.
    await test.admin.db
      .update(schema.creators)
      .set({ agentHours: { reply: { mode: 'slots', slots: [] }, followUpQuiet: {}, night: {} } })
      .where(eq(schema.creators.id, iris.id));
    const owner = { cookie: await signIn(server, OWNER.email, OWNER.password), origin: DASHBOARD_ORIGIN };
    const response = await server.inject({
      method: 'GET',
      url: `/v1/creators/${iris.id}/agent-hours`,
      headers: owner,
    });
    expect(AgentHoursViewSchema.parse(response.json())).toEqual({
      hours: DEFAULT_AGENT_HOURS,
      isDefault: true,
      invalidStored: true,
      timeZone: 'Europe/Paris',
    });
  });
});
