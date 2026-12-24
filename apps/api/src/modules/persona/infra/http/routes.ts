import {
  BurnedFansSettingSchema,
  BurnedFansSettingViewSchema,
  AgentHoursViewSchema,
  ArchivedCreatorListSchema,
  ArchivedCreatorSchema,
  CopilotSwitchesSchema,
  FanTiersSettingSchema,
  StaircaseSettingSchema,
  FanWishesSettingSchema,
  MeetingTiersBodySchema,
  TimeWasterBodySchema,
  TimeWasterInputBodySchema,
  ScriptTextsBodySchema,
  FanMediaSightBodySchema,
  OutreachSettingSchema,
  CreatorIdSchema,
  CreatorListSchema,
  CreatorSummarySchema,
  DomainError,
  NewCreatorSchema,
  SetAgentHoursBodySchema,
  SetCopilotSwitchesBodySchema,
  UpdateCreatorBodySchema,
  type CreatorErrorCode,
  type CreatorId,
  type CreatorPlanned,
  type UserRole,
} from '@impera/contracts';
import type { preValidationAsyncHookHandler } from 'fastify';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';

import { CreatorPlannedConflict } from '../../domain/errors';
import type { CreatorDirectory } from '../../domain/ports';

const CreatorParamsSchema = z.object({ id: CreatorIdSchema });
const CreatorIdParamsSchema = z.object({ creatorId: CreatorIdSchema });

class CreatorNotFound extends DomainError {
  constructor() {
    super('creator_not_found' satisfies CreatorErrorCode, 'Créatrice introuvable');
  }
}

/** The composition root's `requireRole`: 401 without a session, 403 with another role; sets `request.user`. */
export type RequireRole = (...roles: UserRole[]) => preValidationAsyncHookHandler;

/**
 * `GET /v1/creators`: the creators the signed-in user may open, an owner sees them all, a team member whose scope is
 * `self` (a chatter) the creators where conversations are routed to him (`routedCreatorIds`, ADR 0024): their name and
 * zone only, so that Suivi lists what was routed to him; every route behind still checks his rights (recette 05/11,
 * CHAT-01). `POST`: the owner adds one;
 * `PATCH /creators/:creatorId`: the owner renames her or moves her to another zone, with a recent sign-in (ADR 0071).
 * `/creators/:id/agent-hours`: her hours (P3-14), the owner's alone, a change with a recent sign-in.
 */
export function createCreatorRoutes(
  directory: CreatorDirectory,
  requireRole: RequireRole,
  recentLogin: preValidationAsyncHookHandler,
): FastifyPluginAsyncZod {
  return (app) => {
    app.get(
      '/creators',
      {
        preValidation: requireRole('owner', 'operator', 'creator'),
        schema: { response: { 200: CreatorListSchema } },
      },
      async (request) => {
        const { user } = request;
        if (user === null) throw new DomainError('session_unauthenticated', 'Connexion requise');
        const ids =
          user.role === 'owner'
            ? 'all'
            : [...new Set([...user.creatorIds, ...user.routedCreatorIds])].map((id) =>
                CreatorIdSchema.parse(id),
              );
        // An archived creator is in no list, the owner's included (ADR 0071 § 2): `/creators/archived` has them.
        return { creators: [...(await directory.unarchived(ids))] };
      },
    );

    app.post(
      '/creators',
      {
        // A new creator is the agency's call: the owner only (`pnpm creator:create` does the same).
        preValidation: requireRole('owner'),
        schema: { body: NewCreatorSchema, response: { 201: CreatorSummarySchema } },
      },
      async (request, reply) => {
        const { user } = request;
        if (user === null) throw new DomainError('session_unauthenticated', 'Connexion requise');
        return reply.code(201).send(await directory.create(request.body, user.id));
      },
    );

    app.patch(
      '/creators/:creatorId',
      {
        // Her zone moves her day, her night and her hours, her name and her tint are what everyone reads: the owner's
        // call, with a recent sign-in, like her hours.
        preValidation: [requireRole('owner'), recentLogin],
        schema: {
          params: CreatorIdParamsSchema,
          body: UpdateCreatorBodySchema,
          response: { 200: CreatorSummarySchema },
        },
      },
      async (request) => {
        const { user } = request;
        if (user === null) throw new DomainError('session_unauthenticated', 'Connexion requise');
        const { creatorId } = request.params;
        const { displayName, timezone, tint } = request.body;
        // Her name first: a name already taken refuses the whole change, before her zone or her tint moves.
        let creator =
          displayName === undefined ? null : await directory.rename(creatorId, displayName, user.id);
        if (timezone !== undefined) creator = await directory.setTimezone(creatorId, timezone, user.id);
        if (tint !== undefined) creator = await directory.setTint(creatorId, tint, user.id);
        if (creator === null) throw new CreatorNotFound();
        return creator;
      },
    );

    app.get(
      '/creators/:id/agent-hours',
      {
        preValidation: requireRole('owner'),
        schema: { params: CreatorParamsSchema, response: { 200: AgentHoursViewSchema } },
      },
      async (request) => {
        const view = await directory.agentHours(request.params.id);
        if (view === null) throw new CreatorNotFound();
        if (view.invalidStored)
          request.log.warn({ creatorId: request.params.id }, 'agent hours: stored setting unreadable');
        return view;
      },
    );

    app.put(
      '/creators/:id/agent-hours',
      {
        preValidation: [requireRole('owner'), recentLogin],
        schema: {
          params: CreatorParamsSchema,
          body: SetAgentHoursBodySchema,
          response: { 200: AgentHoursViewSchema },
        },
      },
      async (request) => {
        const { user } = request;
        if (user === null) throw new DomainError('session_unauthenticated', 'Connexion requise');
        const { id } = request.params;
        if (!(await directory.setAgentHours(id, request.body.hours, user.id))) throw new CreatorNotFound();
        const view = await directory.agentHours(id);
        if (view === null) throw new CreatorNotFound();
        return view;
      },
    );

    // Créatrices › (elle) › Agent: her switch of the extension's copilot panel (ADR 0086 § 6). It changes neither
    // the agent's mode nor sends anything: no second sign-in asked.
    app.get(
      '/creators/:id/copilot',
      {
        preValidation: requireRole('owner'),
        schema: { params: CreatorParamsSchema, response: { 200: CopilotSwitchesSchema } },
      },
      async (request) => {
        const switches = await directory.copilotSwitches(request.params.id);
        if (switches === null) throw new CreatorNotFound();
        return switches;
      },
    );

    app.put(
      '/creators/:id/copilot',
      {
        preValidation: requireRole('owner'),
        schema: {
          params: CreatorParamsSchema,
          body: SetCopilotSwitchesBodySchema,
          response: { 200: CopilotSwitchesSchema },
        },
      },
      async (request) => {
        const { user } = request;
        if (user === null) throw new DomainError('session_unauthenticated', 'Connexion requise');
        const switches = await directory.setCopilotSwitches(request.params.id, request.body, user.id);
        if (switches === null) throw new CreatorNotFound();
        return switches;
      },
    );

    // Créatrices › (elle) › Compte: from how much her fans are good, very good payers and whales (Charles, 21/11). Money:
    // the owner's alone.
    app.get(
      '/creators/:id/fan-tiers',
      {
        preValidation: requireRole('owner'),
        schema: { params: CreatorParamsSchema, response: { 200: FanTiersSettingSchema } },
      },
      async (request) => {
        const tiers = await directory.fanTiers(request.params.id);
        if (tiers === null) throw new CreatorNotFound();
        return tiers;
      },
    );

    app.put(
      '/creators/:id/fan-tiers',
      {
        preValidation: requireRole('owner'),
        schema: {
          params: CreatorParamsSchema,
          body: FanTiersSettingSchema,
          response: { 200: FanTiersSettingSchema },
        },
      },
      async (request) => {
        const { user } = request;
        if (user === null) throw new DomainError('session_unauthenticated', 'Connexion requise');
        const tiers = await directory.setFanTiers(request.params.id, request.body, user.id);
        if (tiers === null) throw new CreatorNotFound();
        return tiers;
      },
    );

    // Créatrices › (elle) › Compte: her « fans brûlés » rule (ADR 0186), the owner's numbers, none in the repository.
    app.get(
      '/creators/:id/burned-fans-setting',
      {
        preValidation: requireRole('owner'),
        schema: { params: CreatorParamsSchema, response: { 200: BurnedFansSettingViewSchema } },
      },
      async (request) => {
        const view = await directory.burnedFansSetting(request.params.id);
        if (view === null) throw new CreatorNotFound();
        return view;
      },
    );

    app.put(
      '/creators/:id/burned-fans-setting',
      {
        preValidation: requireRole('owner'),
        schema: {
          params: CreatorParamsSchema,
          body: BurnedFansSettingSchema,
          response: { 200: BurnedFansSettingViewSchema },
        },
      },
      async (request) => {
        const { user } = request;
        if (user === null) throw new DomainError('session_unauthenticated', 'Connexion requise');
        const view = await directory.setBurnedFansSetting(request.params.id, request.body, user.id);
        if (view === null) throw new CreatorNotFound();
        return view;
      },
    );

    // Créatrices › (elle) › Compte: « Envies des fans » (Charles, 04/12/2026), off by default; every number is the
    // owner's to type (rule 8 bis), none in the repository.
    app.get(
      '/creators/:id/fan-wishes/setting',
      {
        preValidation: requireRole('owner'),
        schema: { params: CreatorParamsSchema, response: { 200: FanWishesSettingSchema } },
      },
      async (request) => {
        const setting = await directory.fanWishes(request.params.id);
        if (setting === null) throw new CreatorNotFound();
        return setting;
      },
    );

    app.put(
      '/creators/:id/fan-wishes/setting',
      {
        preValidation: requireRole('owner'),
        schema: {
          params: CreatorParamsSchema,
          body: FanWishesSettingSchema,
          response: { 200: FanWishesSettingSchema },
        },
      },
      async (request) => {
        const { user } = request;
        if (user === null) throw new DomainError('session_unauthenticated', 'Connexion requise');
        const setting = await directory.setFanWishes(request.params.id, request.body, user.id);
        if (setting === null) throw new CreatorNotFound();
        return setting;
      },
    );

    // Créatrices › (elle) › Compte › Paliers de ses fans: the cap at a script's start (ADR 0098, avenant du 27/11/2026),
    // the agency's number, entered by the owner alone; none in the repository.
    app.get(
      '/creators/:id/staircase',
      {
        preValidation: requireRole('owner'),
        schema: { params: CreatorParamsSchema, response: { 200: StaircaseSettingSchema } },
      },
      async (request) => {
        const setting = await directory.staircase(request.params.id);
        if (setting === null) throw new CreatorNotFound();
        return setting;
      },
    );

    app.put(
      '/creators/:id/staircase',
      {
        // Money: the owner's call, with a recent sign-in, like her other money settings.
        preValidation: [requireRole('owner'), recentLogin],
        schema: {
          params: CreatorParamsSchema,
          body: StaircaseSettingSchema,
          response: { 200: StaircaseSettingSchema },
        },
      },
      async (request) => {
        const { user } = request;
        if (user === null) throw new DomainError('session_unauthenticated', 'Connexion requise');
        const setting = await directory.setStaircase(request.params.id, request.body, user.id);
        if (setting === null) throw new CreatorNotFound();
        return setting;
      },
    );

    // Créatrices › (elle) › Compte: after how many hours a fan who asks to see her is no longer new, close, very close
    // (guide 26/11). The owner's alone, like the tiers of her fans; `null` removes them.
    app.get(
      '/creators/:id/meeting-tiers',
      {
        preValidation: requireRole('owner'),
        schema: { params: CreatorParamsSchema, response: { 200: MeetingTiersBodySchema } },
      },
      async (request) => {
        const tiers = await directory.meetingTiers(request.params.id);
        if (tiers === null) throw new CreatorNotFound();
        return tiers;
      },
    );

    app.put(
      '/creators/:id/meeting-tiers',
      {
        preValidation: requireRole('owner'),
        schema: {
          params: CreatorParamsSchema,
          body: MeetingTiersBodySchema,
          response: { 200: MeetingTiersBodySchema },
        },
      },
      async (request) => {
        const { user } = request;
        if (user === null) throw new DomainError('session_unauthenticated', 'Connexion requise');
        const tiers = await directory.setMeetingTiers(request.params.id, request.body, user.id);
        if (tiers === null) throw new CreatorNotFound();
        return tiers;
      },
    );

    // Créatrices › (elle) › Compte › Time waster (ADR 0135 § 1 and § E): her rule and its measure against a control
    // group, the agency's method, the owner's alone; `null` removes it. Saved again, a rule the measure stopped
    // applies again (§ E 22).
    app.get(
      '/creators/:id/time-waster',
      {
        preValidation: requireRole('owner'),
        schema: { params: CreatorParamsSchema, response: { 200: TimeWasterBodySchema } },
      },
      async (request) => {
        const rule = await directory.timeWaster(request.params.id);
        if (rule === null) throw new CreatorNotFound();
        return rule;
      },
    );

    app.put(
      '/creators/:id/time-waster',
      {
        preValidation: requireRole('owner'),
        schema: {
          params: CreatorParamsSchema,
          body: TimeWasterInputBodySchema,
          response: { 200: TimeWasterBodySchema },
        },
      },
      async (request) => {
        const { user } = request;
        if (user === null) throw new DomainError('session_unauthenticated', 'Connexion requise');
        const rule = await directory.setTimeWaster(request.params.id, request.body, user.id);
        if (rule === null) throw new CreatorNotFound();
        return rule;
      },
    );

    // Créatrices › (elle) › Compte: whether Lyah plays the agency's texts around a step's media, and after how many
    // seconds each message after it leaves (ADR 0112 § 9 bis). The owner's alone; off and unset by default.
    app.get(
      '/creators/:id/script-texts',
      {
        preValidation: requireRole('owner'),
        schema: { params: CreatorParamsSchema, response: { 200: ScriptTextsBodySchema } },
      },
      async (request) => {
        const setting = await directory.scriptTexts(request.params.id);
        if (setting === null) throw new CreatorNotFound();
        return setting;
      },
    );

    app.put(
      '/creators/:id/script-texts',
      {
        preValidation: requireRole('owner'),
        schema: {
          params: CreatorParamsSchema,
          body: ScriptTextsBodySchema,
          response: { 200: ScriptTextsBodySchema },
        },
      },
      async (request) => {
        const { user } = request;
        if (user === null) throw new DomainError('session_unauthenticated', 'Connexion requise');
        const setting = await directory.setScriptTexts(request.params.id, request.body, user.id);
        if (setting === null) throw new CreatorNotFound();
        return setting;
      },
    );

    // Créatrices › (elle) › Compte: whether Lyah looks at the photos and videos he sends (ADR 0199). The owner's alone;
    // off by default: his media then goes to a human.
    app.get(
      '/creators/:id/fan-media-sight',
      {
        preValidation: requireRole('owner'),
        schema: { params: CreatorParamsSchema, response: { 200: FanMediaSightBodySchema } },
      },
      async (request) => {
        const setting = await directory.fanMediaSight(request.params.id);
        if (setting === null) throw new CreatorNotFound();
        return setting;
      },
    );

    app.put(
      '/creators/:id/fan-media-sight',
      {
        preValidation: requireRole('owner'),
        schema: {
          params: CreatorParamsSchema,
          body: FanMediaSightBodySchema,
          response: { 200: FanMediaSightBodySchema },
        },
      },
      async (request) => {
        const { user } = request;
        if (user === null) throw new DomainError('session_unauthenticated', 'Connexion requise');
        const setting = await directory.setFanMediaSight(request.params.id, request.body, user.id);
        if (setting === null) throw new CreatorNotFound();
        return setting;
      },
    );

    // Her round of the fans still waiting and the nudges Lyah judges (ADR 0208). The owner's alone; both off by default.
    app.get(
      '/creators/:id/outreach',
      {
        preValidation: requireRole('owner'),
        schema: { params: CreatorParamsSchema, response: { 200: OutreachSettingSchema } },
      },
      async (request) => {
        const setting = await directory.outreach(request.params.id);
        if (setting === null) throw new CreatorNotFound();
        return setting;
      },
    );

    app.put(
      '/creators/:id/outreach',
      {
        preValidation: requireRole('owner'),
        schema: {
          params: CreatorParamsSchema,
          body: OutreachSettingSchema,
          response: { 200: OutreachSettingSchema },
        },
      },
      async (request) => {
        const { user } = request;
        if (user === null) throw new DomainError('session_unauthenticated', 'Connexion requise');
        const setting = await directory.setOutreach(request.params.id, request.body, user.id);
        if (setting === null) throw new CreatorNotFound();
        return setting;
      },
    );

    return Promise.resolve();
  };
}

/** What her archiving needs from the other modules, given by the composition root (ADR 0071 § 2). */
export interface CreatorArchiving {
  /** What still plans someone on her (`scheduling`): she is archived only when both counts are zero. */
  planned(creatorId: CreatorId): Promise<CreatorPlanned>;
  /**
   * Closes what she still has open once she is archived: her links out are revoked, her agent stopped by its switch,
   * so it stays off when she is reopened. Run again on an archive asked twice, and harmless then.
   */
  close(input: { creatorId: CreatorId; userId: string; correlationId: string }): Promise<void>;
}

/**
 * `GET /v1/creators/archived`, `POST /v1/creators/:creatorId/archive` and `…/restore` (ADR 0071 § 2): the owner's
 * alone, a change with a recent sign-in. Nothing of hers is deleted; her history keeps her name.
 */
export function createCreatorArchiveRoutes(
  directory: CreatorDirectory,
  requireRole: RequireRole,
  recentLogin: preValidationAsyncHookHandler,
  archiving: CreatorArchiving,
): FastifyPluginAsyncZod {
  return (app) => {
    app.get(
      '/creators/archived',
      {
        preValidation: requireRole('owner'),
        schema: { response: { 200: ArchivedCreatorListSchema } },
      },
      async () => ({ creators: [...(await directory.archived())] }),
    );

    app.post(
      '/creators/:creatorId/archive',
      {
        preValidation: [requireRole('owner'), recentLogin],
        schema: { params: CreatorIdParamsSchema, response: { 200: ArchivedCreatorSchema } },
      },
      async (request) => {
        const { user } = request;
        if (user === null) throw new DomainError('session_unauthenticated', 'Connexion requise');
        const { creatorId } = request.params;
        // Still planned, nothing is archived: the owner ends her shifts in the agenda first, told how many remain.
        const planned = await archiving.planned(creatorId);
        if (planned.shiftsAhead > 0 || planned.templatesRunning > 0)
          throw new CreatorPlannedConflict(planned);
        const archived = await directory.archive(creatorId, user.id);
        if (archived === null) throw new CreatorNotFound();
        await archiving.close({ creatorId, userId: user.id, correlationId: request.id });
        return archived;
      },
    );

    app.post(
      '/creators/:creatorId/restore',
      {
        preValidation: [requireRole('owner'), recentLogin],
        schema: { params: CreatorIdParamsSchema, response: { 200: CreatorSummarySchema } },
      },
      async (request) => {
        const { user } = request;
        if (user === null) throw new DomainError('session_unauthenticated', 'Connexion requise');
        // Listed again, her agent still off and her space closed: the Dashboard resumes the one, a new link opens the
        // other.
        const restored = await directory.restore(request.params.creatorId, user.id);
        if (restored === null) throw new CreatorNotFound();
        return restored;
      },
    );
    return Promise.resolve();
  };
}
