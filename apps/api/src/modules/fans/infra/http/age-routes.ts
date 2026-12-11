import {
  AgeCasesSchema,
  AgeDoubtBodySchema,
  AgeLiftDecisionBodySchema,
  AgeLiftRequestBodySchema,
  CreatorIdSchema,
  DomainError,
  FanFlagsViewSchema,
  FanIdSchema,
  MinorReportBodySchema,
  UserIdSchema,
  type CreatorId,
  type FanFlagsView,
  type FanId,
  type UserId,
} from '@impera/contracts';
import type { FastifyRequest } from 'fastify';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';

import type { FansService } from '../../application/fans';
import { AgeDisputeForbidden } from '../../domain/errors';

import { noFanAccess, readerFor, type FanAccess, type RequireRole } from './flag-routes';

const FanParamsSchema = z.object({ id: FanIdSchema });
const CreatorQuerySchema = z.object({ creatorId: CreatorIdSchema });

class CreatorForbidden extends DomainError {
  constructor() {
    super('creator_forbidden', 'Créatrice hors de ton périmètre');
  }
}

/**
 * Who decides on her fans: the owner, or a member who has her on his own list (a manager, ADR 0178 § 4: for his
 * creators only). The database's scope is read again with each write (`withTenantMember`).
 */
function deciderFor(request: FastifyRequest, creatorId: CreatorId): UserId {
  const { user } = request;
  if (user === null) throw new DomainError('session_unauthenticated', 'Connexion requise');
  if (user.role !== 'owner' && !user.creatorIds.includes(creatorId)) throw new CreatorForbidden();
  return UserIdSchema.parse(user.id);
}

/**
 * A member's doubt on a fan's age (scene 14): it cuts at once, the same from the CRM and from the extension's panel
 * (ADR 0109, amendement du 06/12). Returns his limits as they now stand.
 */
export async function signalAgeDoubt(
  fans: Pick<FansService, 'suspectMinor' | 'flagsFor'>,
  ask: {
    readonly creatorId: CreatorId;
    readonly fanId: FanId;
    readonly userId: UserId;
    readonly correlationId: string;
    readonly reason?: string | undefined;
  },
): Promise<FanFlagsView> {
  const { creatorId, fanId, userId } = ask;
  await fans.suspectMinor(
    creatorId,
    fanId,
    { by: 'human', strong: false, alert: { reason: 'team' } },
    {
      author: `human:${userId}`,
      correlationId: ask.correlationId,
      ...(ask.reason !== undefined && { reason: ask.reason }),
    },
  );
  return { fanId, ...(await fans.flagsFor(creatorId, fanId, userId)) };
}

/**
 * The routes of a fan whose age is in doubt (ADR 0178): the cases for « À toi », « Bloquer et signaler » and its two
 * steps, a chatter's doubt and his request for a lift, and the answer to it. Nothing here acts on Reveal: Impera guides
 * a person and keeps the trace.
 */
export function createAgeRoutes(
  fans: FansService,
  requireRole: RequireRole,
  access: FanAccess = noFanAccess,
): FastifyPluginAsyncZod {
  return (app) => {
    const person = (userId: UserId, request: FastifyRequest) => ({
      author: `human:${userId}` as const,
      correlationId: request.id,
    });

    app.get(
      '/fans/age-cases',
      {
        preValidation: requireRole('owner', 'operator'),
        schema: { querystring: CreatorQuerySchema, response: { 200: AgeCasesSchema } },
      },
      async (request) => {
        const { creatorId } = request.query;
        const cases = await fans.ageCases(creatorId, deciderFor(request, creatorId));
        if (cases === null) throw new AgeDisputeForbidden();
        return { cases };
      },
    );

    app.post(
      '/fans/:id/minor-report',
      {
        preValidation: requireRole('owner', 'operator'),
        schema: {
          params: FanParamsSchema,
          querystring: CreatorQuerySchema,
          body: MinorReportBodySchema,
          response: { 200: FanFlagsViewSchema },
        },
      },
      async (request) => {
        const { creatorId } = request.query;
        const fanId = request.params.id;
        const userId = deciderFor(request, creatorId);
        const written = await fans.reportMinor(creatorId, fanId, request.body.step, person(userId, request));
        return { fanId, ...written };
      },
    );

    // A chatter who reads his conversation signals a doubt: it cuts at once (scene 14). Whoever reads the fan's sheet.
    app.post(
      '/fans/:id/age-doubt',
      {
        preValidation: requireRole('owner', 'operator'),
        schema: {
          params: FanParamsSchema,
          querystring: CreatorQuerySchema,
          body: AgeDoubtBodySchema,
          response: { 200: FanFlagsViewSchema },
        },
      },
      async (request) => {
        const { creatorId } = request.query;
        const fanId = request.params.id;
        const userId = await readerFor(request, creatorId, fanId, access, 'flags');
        return signalAgeDoubt(fans, { creatorId, fanId, userId, correlationId: request.id, ...request.body });
      },
    );

    app.post(
      '/fans/:id/age-lift-request',
      {
        preValidation: requireRole('owner', 'operator'),
        schema: {
          params: FanParamsSchema,
          querystring: CreatorQuerySchema,
          body: AgeLiftRequestBodySchema,
          response: { 200: FanFlagsViewSchema },
        },
      },
      async (request) => {
        const { creatorId } = request.query;
        const fanId = request.params.id;
        const userId = await readerFor(request, creatorId, fanId, access, 'flags');
        const written = await fans.requestAgeLift(
          creatorId,
          fanId,
          request.body.reason,
          person(userId, request),
        );
        return { fanId, ...written };
      },
    );

    app.post(
      '/fans/:id/age-lift-request/decision',
      {
        preValidation: requireRole('owner', 'operator'),
        schema: {
          params: FanParamsSchema,
          querystring: CreatorQuerySchema,
          body: AgeLiftDecisionBodySchema,
          response: { 200: FanFlagsViewSchema },
        },
      },
      async (request) => {
        const { creatorId } = request.query;
        const fanId = request.params.id;
        const userId = deciderFor(request, creatorId);
        const written = await fans.decideAgeLift(
          creatorId,
          fanId,
          request.body.accept,
          person(userId, request),
        );
        return { fanId, ...written };
      },
    );
    return Promise.resolve();
  };
}
