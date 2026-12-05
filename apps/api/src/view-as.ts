import {
  AuditEntryIdSchema,
  DomainError,
  newId,
  OpenViewAsBodySchema,
  VIEW_AS_DEFAULT_MINUTES,
  viewAsRefusal,
  ViewAsOpenedSchema,
  ViewAsSessionIdSchema,
  ViewAsSettingsSchema,
  type CurrentUser,
  type TeamScope,
  type ViewAsRefusal,
  type ViewAsSettings,
} from '@impera/contracts';
import { and, eq, schema, sql, withAdmin, type Database, type Transaction } from '@impera/db';
import type { FastifyRequest, preValidationAsyncHookHandler } from 'fastify';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';

import {
  resolveActor,
  viewerSessionOf,
  type Auth,
  type RequireRole,
  type ResolvedActor,
  type ViewReader,
} from './auth';
import type { ShiftCreators } from './modules/scheduling';

/**
 * « Voir comme » (EQ-19): the owner, or an active manager for a chatter, reads the dashboard as a member reads it and
 * writes nothing. The view is a row of `view_as_sessions` tied to the viewer's own session; no session of the member
 * is made or read. `requireRole` asks `createViewReader` at every request, so a view over, a viewer demoted or a
 * member gone closes it at once. Both tables are reached through the service role only.
 */

class ViewAsForbidden extends DomainError {
  constructor(refusal: ViewAsRefusal) {
    const message: Record<ViewAsRefusal, string> = {
      self: 'C’est ton propre écran',
      not_allowed: 'Réservé au propriétaire et aux managers actifs',
      not_a_member: 'Ce compte n’est pas un membre de l’équipe',
      not_a_chatter: 'Un manager voit l’écran d’un chatteur seulement',
      outside_creators: 'Ce chatteur tient une créatrice qui n’est pas dans ta liste',
    };
    super('view_as_forbidden', message[refusal], { details: { refusal } });
  }
}

class ViewAsMemberNotFound extends DomainError {
  constructor() {
    super('view_as_member_not_found', 'Membre introuvable');
  }
}

class ViewAsOpenAlready extends DomainError {
  constructor() {
    super('view_as_conflict', 'Une vue est déjà ouverte sur cette session : quitte-la d’abord');
  }
}

class ViewAsNotFound extends DomainError {
  constructor() {
    super('view_as_not_found', 'Aucune vue à quitter');
  }
}

/** How a view ended, as the row and the journal say it. */
type ViewEnd = (typeof schema.VIEW_AS_ENDS)[number];

/** What the rule reads of the one who looks: the owner's scope, or the one the database gave a member. */
function scopeOfViewer(viewer: {
  user: CurrentUser;
  membership: { teamScope: TeamScope } | null;
}): TeamScope {
  if (viewer.user.role === 'owner') return 'owner';
  return viewer.membership?.teamScope ?? 'self';
}

/**
 * Every creator given to an account, from its row: an away chatter's session reads none, a chatter at work reads them
 * as routed, but the view must weigh all of them, whatever the hour (Sécurité, 04/12).
 */
async function assignedCreatorsOf(db: Database, userId: string): Promise<readonly string[]> {
  const [row] = await db
    .select({ creatorIds: schema.user.creatorIds })
    .from(schema.user)
    .where(eq(schema.user.id, userId));
  return row?.creatorIds ?? [];
}

/**
 * Why this viewer may not see this member's screen right now, or `null`. A manager's own list is his `creatorIds`
 * (his scope `agency` keeps them there); the member's is read from his row.
 */
async function refusalFor(
  adminDb: Database,
  viewer: { user: CurrentUser; membership: { teamScope: TeamScope } | null },
  target: ResolvedActor | null,
  targetUserId: string,
): Promise<ViewAsRefusal | null> {
  if (target === null) return viewer.user.id === targetUserId ? 'self' : 'not_a_member';
  const scope = scopeOfViewer(viewer);
  return viewAsRefusal({
    viewer: { userId: viewer.user.id, scope, creatorIds: viewer.user.creatorIds },
    target: {
      userId: target.user.id,
      role: target.user.role,
      team: target.membership.team,
      // Read only where the rule weighs it: the owner holds every creator.
      creatorIds: scope === 'agency' ? await assignedCreatorsOf(adminDb, targetUserId) : [],
    },
  });
}

/** Ends an open view and writes its closing in the journal; `false` when it was already over. */
async function endView(
  tx: Transaction,
  viewId: string,
  endedBy: ViewEnd,
  ip: string | null,
): Promise<boolean> {
  const [ended] = await tx
    .update(schema.viewAsSessions)
    .set({ endedAt: sql`now()`, endedBy })
    .where(and(eq(schema.viewAsSessions.id, viewId), sql`${schema.viewAsSessions.endedAt} is null`))
    .returning({
      viewerUserId: schema.viewAsSessions.viewerUserId,
      targetUserId: schema.viewAsSessions.targetUserId,
      seconds: sql<number>`extract(epoch from now() - ${schema.viewAsSessions.openedAt})::int`,
    });
  if (ended === undefined) return false;
  const [member] = await tx
    .select({ id: schema.teamMembers.id })
    .from(schema.teamMembers)
    .where(eq(schema.teamMembers.userId, ended.targetUserId));
  await tx.insert(schema.auditLog).values({
    id: newId(AuditEntryIdSchema),
    userId: ended.viewerUserId,
    action: 'view_as.closed',
    entity: 'view_as_session',
    entityId: viewId,
    ip,
    details: {
      targetUserId: ended.targetUserId,
      memberId: member?.id ?? null,
      endedBy,
      seconds: ended.seconds,
    },
  });
  return true;
}

/**
 * The reader `requireRole` asks at each request: the view open on this session, with the member as his own session
 * would read him at this instant (his creators, his shift's, his scope). The rule is applied again each time: a view
 * past its time, a viewer who is no longer the owner or an active manager, a member who left, end it here.
 */
export function createViewReader(
  db: Database,
  adminDb: Database,
  shiftCreators: ShiftCreators,
  now: () => Date = () => new Date(),
): ViewReader {
  return async (sessionId, viewer) => {
    // A creator's account never looks: nothing to read for hers.
    if (viewer.user.role === 'creator') return null;
    const [row] = await adminDb
      .select()
      .from(schema.viewAsSessions)
      .where(
        and(eq(schema.viewAsSessions.sessionId, sessionId), sql`${schema.viewAsSessions.endedAt} is null`),
      );
    if (row === undefined) return null;
    const close = (endedBy: ViewEnd): Promise<null> =>
      withAdmin(adminDb, async (tx) => {
        await endView(tx, row.id, endedBy, null);
        return null;
      });
    if (row.expiresAt.getTime() <= now().getTime()) return close('expired');
    if (row.viewerUserId !== viewer.user.id) return close('revoked');
    const target = await resolveActor(db, shiftCreators, row.targetUserId);
    if (target === null || (await refusalFor(adminDb, viewer, target, row.targetUserId)) !== null)
      return close('revoked');
    return {
      actor: target,
      state: {
        viewId: row.id,
        viewerName: viewer.user.name,
        openedAt: row.openedAt.toISOString(),
        expiresAt: row.expiresAt.toISOString(),
      },
    };
  };
}

/** How long a view lasts: the owner's choice, or the default while he chose nothing. */
async function minutesOf(tx: Transaction): Promise<number> {
  const [row] = await tx.select({ minutes: schema.viewAsSettings.minutes }).from(schema.viewAsSettings);
  return row?.minutes ?? VIEW_AS_DEFAULT_MINUTES;
}

function settingsUnscoped(adminDb: Database): Promise<ViewAsSettings> {
  return withAdmin(adminDb, async (tx) => ({ minutes: await minutesOf(tx) }));
}

function saveSettingsUnscoped(
  adminDb: Database,
  input: { minutes: number; ownerId: string; ip: string },
): Promise<ViewAsSettings> {
  return withAdmin(adminDb, async (tx) => {
    const before = await minutesOf(tx);
    await tx
      .insert(schema.viewAsSettings)
      .values({ minutes: input.minutes, updatedBy: input.ownerId })
      .onConflictDoUpdate({
        target: schema.viewAsSettings.singleton,
        set: { minutes: input.minutes, updatedBy: input.ownerId, updatedAt: sql`now()` },
      });
    if (before !== input.minutes) {
      await tx.insert(schema.auditLog).values({
        id: newId(AuditEntryIdSchema),
        userId: input.ownerId,
        action: 'view_as.settings',
        entity: 'view_as_settings',
        ip: input.ip,
        details: { before, minutes: input.minutes },
      });
    }
    return { minutes: input.minutes };
  });
}

interface OpenInput {
  readonly sessionId: string;
  readonly viewer: { user: CurrentUser; membership: { teamScope: TeamScope } | null };
  readonly memberId: string;
  readonly ip: string;
}

/**
 * Opens a view on the viewer's session. Who asks is checked first, so that no one else learns whether a member exists;
 * the member is then read as his own session would read him, and the rule decides.
 */
async function openViewUnscoped(
  db: Database,
  adminDb: Database,
  shiftCreators: ShiftCreators,
  input: OpenInput,
): Promise<{ viewId: string; expiresAt: Date }> {
  if (scopeOfViewer(input.viewer) === 'self') throw new ViewAsForbidden('not_allowed');
  const [member] = await adminDb
    .select({ userId: schema.teamMembers.userId })
    .from(schema.teamMembers)
    .where(eq(schema.teamMembers.id, input.memberId));
  if (member === undefined) throw new ViewAsMemberNotFound();
  const target = await resolveActor(db, shiftCreators, member.userId);
  const refusal = await refusalFor(adminDb, input.viewer, target, member.userId);
  if (refusal !== null) throw new ViewAsForbidden(refusal);
  return withAdmin(adminDb, async (tx) => {
    const minutes = await minutesOf(tx);
    const [opened] = await tx
      .insert(schema.viewAsSessions)
      .values({
        id: newId(ViewAsSessionIdSchema),
        sessionId: input.sessionId,
        viewerUserId: input.viewer.user.id,
        targetUserId: member.userId,
        expiresAt: sql`now() + make_interval(mins => ${minutes})`,
      })
      .onConflictDoNothing()
      .returning({ id: schema.viewAsSessions.id, expiresAt: schema.viewAsSessions.expiresAt });
    if (opened === undefined) throw new ViewAsOpenAlready();
    await tx.insert(schema.auditLog).values({
      id: newId(AuditEntryIdSchema),
      userId: input.viewer.user.id,
      action: 'view_as.opened',
      entity: 'view_as_session',
      entityId: opened.id,
      ip: input.ip,
      details: { targetUserId: member.userId, memberId: input.memberId, minutes },
    });
    return { viewId: opened.id, expiresAt: opened.expiresAt };
  });
}

/** Leaves the view open on this session; `false` when there is none. */
function leaveViewUnscoped(adminDb: Database, sessionId: string, ip: string): Promise<boolean> {
  return withAdmin(adminDb, async (tx) => {
    const [row] = await tx
      .select({ id: schema.viewAsSessions.id })
      .from(schema.viewAsSessions)
      .where(
        and(eq(schema.viewAsSessions.sessionId, sessionId), sql`${schema.viewAsSessions.endedAt} is null`),
      );
    return row === undefined ? false : endView(tx, row.id, 'left', ip);
  });
}

/**
 * Closes every view past its time, for the minute job: a viewer who shut his tab never asks again, and the journal
 * must still say when the view ended. Answers how many it closed.
 */
export function closeExpiredViewsUnscoped(adminDb: Database): Promise<number> {
  return withAdmin(adminDb, async (tx) => {
    const rows = await tx
      .select({ id: schema.viewAsSessions.id })
      .from(schema.viewAsSessions)
      .where(sql`${schema.viewAsSessions.endedAt} is null and ${schema.viewAsSessions.expiresAt} <= now()`);
    let closed = 0;
    for (const row of rows) if (await endView(tx, row.id, 'expired', null)) closed += 1;
    return closed;
  });
}

export interface ViewAsRoutesDeps {
  readonly auth: Auth;
  readonly db: Database;
  readonly adminDb: Database;
  readonly requireRole: RequireRole;
  readonly recentLogin: preValidationAsyncHookHandler;
  readonly shiftCreators: ShiftCreators;
}

function signedIn(request: FastifyRequest): CurrentUser {
  if (request.user === null) throw new Error('requireRole ran without a user');
  return request.user;
}

export function createViewAsRoutes(deps: ViewAsRoutesDeps): FastifyPluginAsyncZod {
  return (app) => {
    app.get(
      '/view-as/settings',
      { preValidation: deps.requireRole('owner'), schema: { response: { 200: ViewAsSettingsSchema } } },
      () => settingsUnscoped(deps.adminDb),
    );

    app.put(
      '/view-as/settings',
      {
        preValidation: [deps.requireRole('owner'), deps.recentLogin],
        schema: { body: ViewAsSettingsSchema, response: { 200: ViewAsSettingsSchema } },
      },
      (request) =>
        saveSettingsUnscoped(deps.adminDb, {
          minutes: request.body.minutes,
          ownerId: signedIn(request).id,
          ip: request.ip,
        }),
    );

    // The owner, or an active manager for a chatter; the password and the code given lately (EQ-15). Asked from
    // inside a view, `requireRole` has already refused it: a view is left before another opens.
    app.post(
      '/view-as',
      {
        preValidation: [deps.requireRole('owner', 'operator'), deps.recentLogin],
        schema: { body: OpenViewAsBodySchema, response: { 201: ViewAsOpenedSchema } },
      },
      async (request, reply) => {
        const viewer = await viewerSessionOf(deps.auth, deps.db, deps.shiftCreators, request);
        const opened = await openViewUnscoped(deps.db, deps.adminDb, deps.shiftCreators, {
          sessionId: viewer.sessionId,
          viewer,
          memberId: request.body.memberId,
          ip: request.ip,
        });
        return reply.code(201).send({ viewId: opened.viewId, expiresAt: opened.expiresAt.toISOString() });
      },
    );

    // The one write a view answers: leaving it. Guarded by the viewer's own session, never by the member read.
    const viewer: preValidationAsyncHookHandler = async (request) => {
      await viewerSessionOf(deps.auth, deps.db, deps.shiftCreators, request);
    };
    app.delete('/view-as', { preValidation: viewer }, async (request, reply) => {
      const viewer = await viewerSessionOf(deps.auth, deps.db, deps.shiftCreators, request);
      if (!(await leaveViewUnscoped(deps.adminDb, viewer.sessionId, request.ip))) throw new ViewAsNotFound();
      return reply.code(204).send();
    });

    return Promise.resolve();
  };
}
