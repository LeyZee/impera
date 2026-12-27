import {
  ApiErrorSchema,
  AuditEntryIdSchema,
  MeSchema,
  newId,
  TeamMemberIdSchema,
  VIEW_AS_HEADER,
  ViewAsOpenedSchema,
  ViewAsSessionIdSchema,
  ViewAsSettingsSchema,
  type TeamMember,
} from '@impera/contracts';
import { eq, schema, sql, withAdmin } from '@impera/db';
import type { LightMyRequestResponse } from 'fastify';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';

import { isShownInAView } from '../auth';
import { createLogger } from '../logger';
import { buildServer, type Server } from '../server';

import { testConfig } from './support/config';
import { startPayrollTeam, type PayrollTeam } from './support/payroll-team';
import { MethodSchema, namesOf, routesOf } from './support/routes';
import { DASHBOARD_ORIGIN, signIn } from './support/sign-in';

/** A value for each path parameter: the same for the view and for the member, so both answer the same. */
const filler = (name: string): string =>
  name === 'day'
    ? '2026-11-06'
    : name === 'date'
      ? '2099-01-01'
      : name === 'period'
        ? '2026-11-01'
        : '00000000-0000-4000-8000-000000000000';

const urlOf = (path: string): string =>
  path
    .split('/')
    .map((segment) => {
      const [name] = namesOf(segment);
      return name === undefined ? segment : filler(name);
    })
    .join('/');

/** What an answer says, without what changes from one request to the next. */
const said = (response: LightMyRequestResponse): unknown =>
  JSON.parse(
    JSON.stringify(response.body === '' ? null : response.json(), (key, value: unknown) =>
      key === 'requestId' ? undefined : value,
    ),
  );

describe('« Voir comme » : l’écran d’un membre, en lecture seule (EQ-19)', () => {
  let team: PayrollTeam;
  let theo: TeamMember;
  let mona: TeamMember;
  let nina: TeamMember;
  let theoCookie: string;
  let monaCookie: string;
  /** A second server over the same app, with one read that writes on its way. */
  let probe: Server;

  const send = (method: 'GET' | 'POST' | 'PUT' | 'DELETE', url: string, cookie: string, payload?: object) =>
    team.server.inject({
      method,
      url: `/v1${url}`,
      headers: { cookie, origin: DASHBOARD_ORIGIN },
      ...(payload !== undefined && { payload }),
    });
  const open = (cookie: string, member: TeamMember) =>
    send('POST', '/view-as', cookie, { memberId: member.id });
  const leave = (cookie: string) => send('DELETE', '/view-as', cookie);
  const me = async (cookie: string) => MeSchema.parse((await send('GET', '/me', cookie)).json());
  const refusal = (response: LightMyRequestResponse) => ApiErrorSchema.parse(response.json()).error;
  /** Whether an answer is the view's own refusal, whatever shape another answer has. */
  const refusedByTheView = (response: LightMyRequestResponse): boolean => {
    if (response.statusCode !== 403) return false;
    const parsed = ApiErrorSchema.safeParse(response.json());
    return parsed.success && parsed.data.error.code === 'view_as_read_only_forbidden';
  };
  const status = (member: TeamMember, value: string) =>
    team.test.admin.db
      .update(schema.teamMembers)
      .set({ status: value })
      .where(eq(schema.teamMembers.id, member.id));
  const views = () =>
    team.test.admin.db.select().from(schema.viewAsSessions).orderBy(schema.viewAsSessions.openedAt);
  /** A call of a page that believes it is in the view `viewId`, as the dashboard's guard makes it. */
  const named = (method: 'GET' | 'PUT', url: string, cookie: string, viewId: string, payload?: object) =>
    team.server.inject({
      method,
      url: `/v1${url}`,
      headers: { cookie, origin: DASHBOARD_ORIGIN, [VIEW_AS_HEADER]: viewId },
      ...(payload !== undefined && { payload }),
    });
  const gone = (response: LightMyRequestResponse) => [response.statusCode, refusal(response).code];
  const endedBy = async (viewId: string) =>
    (
      await team.test.admin.db
        .select({ endedBy: schema.viewAsSessions.endedBy })
        .from(schema.viewAsSessions)
        .where(eq(schema.viewAsSessions.id, viewId))
    )[0]?.endedBy;
  const creatorsOf = (userId: string, creatorIds: readonly string[]) =>
    team.test.admin.db
      .update(schema.user)
      .set({ creatorIds: [...creatorIds] })
      .where(eq(schema.user.id, userId));
  const expire = (viewId: string) =>
    team.test.admin.db
      .update(schema.viewAsSessions)
      .set({ openedAt: sql`now() - interval '31 minutes'`, expiresAt: sql`now() - interval '1 minute'` })
      .where(eq(schema.viewAsSessions.id, viewId));
  const sessionsOf = async (userId: string) =>
    (await team.test.admin.db.select().from(schema.session).where(eq(schema.session.userId, userId))).length;

  beforeAll(async () => {
    team = await startPayrollTeam(inject('pgSuperuserUrl'));
    ({ member: theo, cookie: theoCookie } = await team.addMember('theo@example.test', 'Théo'));
    ({ member: mona, cookie: monaCookie } = await team.addMember('mona@example.test', 'Mona', 'manager'));
    ({ member: nina } = await team.addMember('nina@example.test', 'Nina', 'manager'));
    const config = testConfig({
      DATABASE_URL: team.test.appUrl,
      DATABASE_SERVICE_URL: team.test.serviceUrl,
    });
    probe = await buildServer({
      config,
      logger: createLogger(config),
      routes: [
        ...team.app.routes,
        (app) => {
          const trace = (userId: string) =>
            ({
              id: newId(AuditEntryIdSchema),
              userId,
              action: 'test.read_that_writes',
              entity: 'test',
            }) as const;
          // In a transaction of the service role, as a read's trace is written.
          app.get('/probe/traced', { preValidation: team.app.requireRole('operator') }, async (request) => {
            const userId = request.user?.id ?? '';
            await withAdmin(team.app.adminDb.db, (tx) => tx.insert(schema.auditLog).values(trace(userId)));
            return { userId };
          });
          // Straight on the pool, outside any transaction.
          app.get('/probe/direct', { preValidation: team.app.requireRole('operator') }, async (request) => {
            const userId = request.user?.id ?? '';
            await team.app.adminDb.db.insert(schema.auditLog).values(trace(userId));
            return { userId };
          });
          return Promise.resolve();
        },
      ],
      readiness: team.app.readiness,
    });
  });

  afterAll(async () => {
    await probe.close();
    await team.close();
  });

  it('opens for the owner on any member and for an active manager on a chatter, for no one else', async () => {
    const why = async (cookie: string, member: TeamMember) => {
      const { code, details } = refusal(await open(cookie, member));
      return [code, details['refusal']];
    };
    expect(await why(theoCookie, mona)).toEqual(['view_as_forbidden', 'not_allowed']);
    expect(await why(monaCookie, nina)).toEqual(['view_as_forbidden', 'not_a_chatter']);
    expect(await why(monaCookie, mona)).toEqual(['view_as_forbidden', 'self']);
    // A manager who is not `active` sees no one's screen.
    await status(mona, 'suspended');
    expect(await why(monaCookie, theo)).toEqual(['view_as_forbidden', 'not_allowed']);
    await status(mona, 'active');
    // A member who left has no screen left to read.
    await team.test.admin.db
      .update(schema.teamMembers)
      .set({ status: 'left', leftOn: '2026-11-01' })
      .where(eq(schema.teamMembers.id, nina.id));
    expect(await why(team.owner, nina)).toEqual(['view_as_forbidden', 'not_a_member']);
    const unknown = await send('POST', '/view-as', team.owner, { memberId: newId(TeamMemberIdSchema) });
    expect([unknown.statusCode, refusal(unknown).code]).toEqual([404, 'view_as_member_not_found']);
    // Who asks is checked before the member is looked up: a chatter learns nothing of who exists.
    const blind = await send('POST', '/view-as', theoCookie, { memberId: newId(TeamMemberIdSchema) });
    expect(refusal(blind).code).toBe('view_as_forbidden');
    expect(await views()).toEqual([]);
    expect(await team.audited('view_as.opened')).toBe(0);
  });

  it('shows the member’s own `Me`, on the viewer’s session, and makes no session of the member', async () => {
    const before = await sessionsOf(theo.userId);
    const own = await me(theoCookie);
    const opened = await open(team.owner, theo);
    expect(opened.statusCode, opened.body).toBe(201);
    const { viewId, expiresAt } = ViewAsOpenedSchema.parse(opened.json());
    const seen = await me(team.owner);
    expect(seen).toEqual({
      ...own,
      viewAs: { viewId, viewerName: 'Owner', openedAt: seen.viewAs?.openedAt, expiresAt },
    });
    expect(seen.viewAs?.openedAt).toEqual(expect.any(String));
    expect([seen.id, seen.role, seen.teamScope]).toEqual([theo.userId, 'operator', 'self']);
    const session = await send('GET', '/session', team.owner);
    expect(session.json()).toMatchObject({ state: 'signed_in', me: { id: theo.userId, viewAs: { viewId } } });
    expect(await sessionsOf(theo.userId)).toBe(before);
    expect(await team.audited('view_as.opened')).toBe(1);
    // The view is this session's: the owner signed in elsewhere is himself, and Théo's own session knows nothing.
    const elsewhere = await signIn(team.server, 'owner@example.test', 'correct horse battery');
    expect((await me(elsewhere)).role).toBe('owner');
    expect((await me(theoCookie)).viewAs).toBeNull();
    // A view is left before another opens.
    expect(refusal(await open(team.owner, mona)).code).toBe('view_as_read_only_forbidden');
  });

  it('answers every read as the member’s own session does, and refuses every write', async () => {
    const routes = routesOf(team.server.printRoutes({ commonPrefix: false }));
    expect(routes.length).toBeGreaterThan(200);
    const differing: string[] = [];
    const written: string[] = [];
    const hidden: string[] = [];
    for (const [index, route] of routes.entries()) {
      if (!route.path.startsWith('/v1/')) continue;
      const method = MethodSchema.parse(route.method);
      const ask = (cookie: string, address: string) =>
        team.server.inject({
          method,
          url: urlOf(route.path),
          headers: { cookie, origin: DASHBOARD_ORIGIN },
          remoteAddress: address,
          ...(method !== 'GET' && method !== 'DELETE' && { payload: {} }),
        });
      const address = (net: number) =>
        `10.${String(net)}.${String(Math.floor(index / 250))}.${String(index % 250)}`;
      const name = `${route.method} ${route.path}`;
      if (method !== 'GET') {
        // Leaving the view, and signing out: the viewer's own session, the two things he still does. Not sent, they
        // would end what the sweep stands on.
        if (name === 'DELETE /v1/view-as' || name === 'POST /v1/auth/sign-out') continue;
        const answer = await ask(team.owner, address(2));
        // A route that reads no session answers on its own (a webhook, a sign-in): it is not the view's to refuse.
        if (!refusedByTheView(answer)) written.push(`${name} → ${String(answer.statusCode)}`);
        continue;
      }
      const inView = await ask(team.owner, address(2));
      // A read outside the sections a view shows (his sign-in, his notifications, every setting, a file that leaves
      // the screen) is the view's to refuse; one that still answers must answer anyone alike: it reads no session.
      if (!isShownInAView('GET', route.path)) {
        if (refusedByTheView(inView)) continue;
        const anonymous = await ask('', address(4));
        if (anonymous.statusCode !== inView.statusCode) hidden.push(`${name} → ${String(inView.statusCode)}`);
        continue;
      }
      if (name === 'GET /v1/me' || name === 'GET /v1/session') continue;
      const asHimself = await ask(theoCookie, address(3));
      if (inView.statusCode !== asHimself.statusCode || (inView.body === '') !== (asHimself.body === '')) {
        differing.push(`${name} → ${String(inView.statusCode)} / ${String(asHimself.statusCode)}`);
        continue;
      }
      const type = inView.headers['content-type']?.toString() ?? '';
      if (!type.includes('json')) continue;
      try {
        expect(said(inView)).toEqual(said(asHimself));
      } catch {
        differing.push(`${name} → another body`);
      }
    }
    expect(differing).toEqual([]);
    // What answers a write without the view's refusal reads no session at all: the routes that open without one, and
    // those of the extension, which come with its link and never with the dashboard's cookie.
    expect(written.map((line) => line.replace(/ → \d+$/u, '')).sort()).toEqual(
      [
        'DELETE /v1/mcp',
        'POST /v1/auth/passkey/verify-authentication',
        'POST /v1/auth/password-reset/inspect',
        'POST /v1/auth/password-reset/redeem',
        'POST /v1/auth/sign-in/email',
        'POST /v1/auth/two-factor/enable',
        'POST /v1/auth/two-factor/verify-backup-code',
        'POST /v1/auth/two-factor/verify-totp',
        'POST /v1/connector/sessions',
        'POST /v1/copilot/drafts/:draftId/verdict',
        'POST /v1/creators/:creatorId|:id/questions/extension',
        'POST /v1/creators/:creatorId|:id/questions/extension/gestures',
        'POST /v1/fans/extension/:id/age-doubt',
        'POST /v1/fans/extension/:id/card/notes',
        'POST /v1/invitation-links/inspect',
        'POST /v1/invitation-links/redeem',
        'POST /v1/mcp',
        'POST /v1/scheduling/extension/shifts/:shiftId/check-in',
        'POST /v1/trends/readings',
        'POST /v1/trends/readings/captures',
        'POST /v1/webhooks/sales-feeds/:platform',
        'PUT /v1/fans/extension/:id/card/:field',
      ].sort(),
    );
    // Outside the list a view reads nothing: what answers there answers a stranger the same.
    expect(hidden).toEqual([]);
    // Still in the view after all that, and nothing was written in the member's name.
    expect((await me(team.owner)).id).toBe(theo.userId);
  });

  it('lets Postgres refuse a read that writes on its way, in a transaction or straight on the pool', async () => {
    const traces = async () => team.audited('test.read_that_writes');
    const ask = (path: string, cookie: string) =>
      probe.inject({
        method: 'GET',
        url: `/v1/probe/${path}`,
        headers: { cookie, origin: DASHBOARD_ORIGIN },
      });
    for (const path of ['traced', 'direct']) {
      const before = await traces();
      const inView = await ask(path, team.owner);
      expect([inView.statusCode, refusal(inView).code], path).toEqual([403, 'view_as_read_only_forbidden']);
      expect(await traces(), path).toBe(before);
      // The same read by the member himself writes its trace: the refusal is the view's, not the route's.
      const asHimself = await ask(path, theoCookie);
      expect([asHimself.statusCode, asHimself.json()], path).toEqual([200, { userId: theo.userId }]);
      expect(await traces(), path).toBe(before + 1);
    }
  });

  it('is left by the viewer and written in the journal, never shown to the member', async () => {
    expect((await leave(team.owner)).statusCode).toBe(204);
    expect((await me(team.owner)).role).toBe('owner');
    expect(refusal(await leave(team.owner)).code).toBe('view_as_not_found');
    expect((await leave('')).statusCode).toBe(401);
    expect(await team.audited('view_as.closed')).toBe(1);
    const [closed] = await team.test.admin.db
      .select()
      .from(schema.auditLog)
      .where(eq(schema.auditLog.action, 'view_as.closed'));
    expect(closed).toMatchObject({
      userId: team.ownerId,
      details: { targetUserId: theo.userId, endedBy: 'left' },
    });
    // The one looked at is not told (Charles, 04/12/2026): no route answers him who saw his screen.
    expect((await send('GET', '/me/screen-views', theoCookie)).statusCode).toBe(404);
  });

  it('lasts what the owner chose, and closes at the end of that time', async () => {
    expect(ViewAsSettingsSchema.parse((await send('GET', '/view-as/settings', team.owner)).json())).toEqual({
      minutes: 15,
    });
    expect((await send('GET', '/view-as/settings', monaCookie)).statusCode).toBe(403);
    expect((await send('PUT', '/view-as/settings', monaCookie, { minutes: 30 })).statusCode).toBe(403);
    expect((await send('PUT', '/view-as/settings', team.owner, { minutes: 61 })).statusCode).toBe(400);
    const chosen = await send('PUT', '/view-as/settings', team.owner, { minutes: 30 });
    expect([chosen.statusCode, chosen.json()]).toEqual([200, { minutes: 30 }]);
    expect(await team.audited('view_as.settings')).toBe(1);

    const opened = ViewAsOpenedSchema.parse((await open(monaCookie, theo)).json());
    const [row] = await team.test.admin.db
      .select()
      .from(schema.viewAsSessions)
      .where(eq(schema.viewAsSessions.id, opened.viewId));
    expect((row?.expiresAt.getTime() ?? 0) - (row?.openedAt.getTime() ?? 0)).toBe(30 * 60_000);
    expect((await me(monaCookie)).id).toBe(theo.userId);
    // Its time over: the next request is Mona's own again, and the journal says how it ended.
    await team.test.admin.db
      .update(schema.viewAsSessions)
      .set({ openedAt: sql`now() - interval '31 minutes'`, expiresAt: sql`now() - interval '1 minute'` })
      .where(eq(schema.viewAsSessions.id, opened.viewId));
    expect((await me(monaCookie)).id).toBe(mona.userId);
    const [ended] = await team.test.admin.db
      .select()
      .from(schema.viewAsSessions)
      .where(eq(schema.viewAsSessions.id, opened.viewId));
    expect(ended?.endedBy).toBe('expired');
    expect(await team.audited('view_as.closed')).toBe(2);
  });

  it('closes the views past their time for a viewer who never asks again', async () => {
    const { closeExpiredViewsUnscoped } = await import('../view-as');
    const opened = ViewAsOpenedSchema.parse((await open(team.owner, theo)).json());
    expect(await closeExpiredViewsUnscoped(team.app.adminDb.db)).toBe(0);
    await team.test.admin.db
      .update(schema.viewAsSessions)
      .set({ openedAt: sql`now() - interval '31 minutes'`, expiresAt: sql`now() - interval '1 minute'` })
      .where(eq(schema.viewAsSessions.id, opened.viewId));
    expect(await closeExpiredViewsUnscoped(team.app.adminDb.db)).toBe(1);
    expect(await closeExpiredViewsUnscoped(team.app.adminDb.db)).toBe(0);
    expect(await team.audited('view_as.closed')).toBe(3);
    expect((await me(team.owner)).role).toBe('owner');
  });

  it('refuses a manager a chatter who holds a creator outside her list, at the opening and while she looks', async () => {
    await creatorsOf(mona.userId, [team.anna]);
    const { code, details } = refusal(await open(monaCookie, theo));
    expect([code, details['refusal']]).toEqual(['view_as_forbidden', 'outside_creators']);
    // Away, his session reads no creator, but they are still his: the rule weighs them all the same.
    await status(theo, 'on_leave');
    expect(refusal(await open(monaCookie, theo)).details['refusal']).toBe('outside_creators');
    await status(theo, 'active');
    // The owner holds them all.
    expect((await open(team.owner, theo)).statusCode).toBe(201);
    expect((await leave(team.owner)).statusCode).toBe(204);
    // On her creators only, she sees him; a creator given to him while she looks ends the view at once.
    await creatorsOf(theo.userId, [team.anna]);
    const opened = ViewAsOpenedSchema.parse((await open(monaCookie, theo)).json());
    expect((await me(monaCookie)).id).toBe(theo.userId);
    await creatorsOf(theo.userId, [team.anna, team.bea]);
    expect((await me(monaCookie)).id).toBe(mona.userId);
    expect(await endedBy(opened.viewId)).toBe('revoked');
    await creatorsOf(mona.userId, [team.anna, team.bea]);
  });

  it('serves nothing to a page that still names a view that ended, neither a read nor a write', async () => {
    const settings = async () =>
      ViewAsSettingsSchema.parse((await send('GET', '/view-as/settings', team.owner)).json());
    const before = await settings();
    const change = { minutes: before.minutes === 20 ? 25 : 20 };
    // Open and named, the page reads the member; any other id is refused.
    let opened = ViewAsOpenedSchema.parse((await open(team.owner, theo)).json());
    expect(MeSchema.parse((await named('GET', '/me', team.owner, opened.viewId)).json()).id).toBe(
      theo.userId,
    );
    expect(gone(await named('GET', '/me', team.owner, newId(ViewAsSessionIdSchema)))).toEqual([
      410,
      'view_as_gone',
    ]);
    // Over its time: nothing as the member, nothing as the owner, and the write the owner's rights would allow is not made.
    await expire(opened.viewId);
    expect(gone(await named('GET', '/me', team.owner, opened.viewId))).toEqual([410, 'view_as_gone']);
    expect(gone(await named('PUT', '/view-as/settings', team.owner, opened.viewId, change))).toEqual([
      410,
      'view_as_gone',
    ]);
    expect(await endedBy(opened.viewId)).toBe('expired');
    // Closed by the job while the page still shows it.
    opened = ViewAsOpenedSchema.parse((await open(team.owner, theo)).json());
    await expire(opened.viewId);
    const { closeExpiredViewsUnscoped } = await import('../view-as');
    expect(await closeExpiredViewsUnscoped(team.app.adminDb.db)).toBe(1);
    expect(gone(await named('GET', '/team/members', team.owner, opened.viewId))).toEqual([
      410,
      'view_as_gone',
    ]);
    expect(gone(await named('PUT', '/view-as/settings', team.owner, opened.viewId, change))).toEqual([
      410,
      'view_as_gone',
    ]);
    // Revoked: the manager is suspended while she looks.
    opened = ViewAsOpenedSchema.parse((await open(monaCookie, theo)).json());
    await status(mona, 'suspended');
    expect(gone(await named('GET', '/me', monaCookie, opened.viewId))).toEqual([410, 'view_as_gone']);
    expect(gone(await named('PUT', '/view-as/settings', monaCookie, opened.viewId, change))).toEqual([
      410,
      'view_as_gone',
    ]);
    expect(await endedBy(opened.viewId)).toBe('revoked');
    await status(mona, 'active');
    // Nothing was written, and the page that reloads, naming no view, is the owner's own again.
    expect(await settings()).toEqual(before);
    expect((await me(team.owner)).role).toBe('owner');
  });

  it('ends at once when the viewer or the member is no longer who the rule asks', async () => {
    // The manager is suspended while she looks.
    let opened = ViewAsOpenedSchema.parse((await open(monaCookie, theo)).json());
    await status(mona, 'suspended');
    expect((await me(monaCookie)).id).toBe(mona.userId);
    expect(await endedBy(opened.viewId)).toBe('revoked');
    await status(mona, 'active');
    // The chatter she looks at becomes a manager: no longer hers to see.
    opened = ViewAsOpenedSchema.parse((await open(monaCookie, theo)).json());
    await team.test.admin.db
      .update(schema.teamMembers)
      .set({ teamRole: 'manager' })
      .where(eq(schema.teamMembers.id, theo.id));
    expect((await me(monaCookie)).id).toBe(mona.userId);
    expect(await endedBy(opened.viewId)).toBe('revoked');
    // The owner still sees him, manager or not; and no longer once he left.
    opened = ViewAsOpenedSchema.parse((await open(team.owner, theo)).json());
    expect((await me(team.owner)).id).toBe(theo.userId);
    await team.test.admin.db
      .update(schema.teamMembers)
      .set({ status: 'left', leftOn: '2026-11-01' })
      .where(eq(schema.teamMembers.id, theo.id));
    expect((await me(team.owner)).role).toBe('owner');
    expect(await endedBy(opened.viewId)).toBe('revoked');
  });
});
