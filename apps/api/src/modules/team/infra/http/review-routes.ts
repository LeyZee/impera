import {
  ContestRemarkBodySchema,
  DecideRemarkBodySchema,
  DomainError,
  FaultParamsSchema,
  FaultSettingsSchema,
  MyReviewedShiftsSchema,
  MyShiftReviewSchema,
  PendingRemarksSchema,
  RemarkParamsSchema,
  ReviewShiftParamsSchema,
  ReviewShiftQuerySchema,
  RuleRemarkBodySchema,
  SaveFaultBodySchema,
  UserIdSchema,
  type UserId,
} from '@impera/contracts';
import type { FastifyRequest } from 'fastify';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';

import type { ReviewService } from '../../application/review';
import type { SeenRemarkService } from '../../application/seen-remarks';
import type { Actor } from '../../domain/ports';

import type { RequireRole } from './routes';

function userOf(request: FastifyRequest): UserId {
  if (request.user === null) throw new DomainError('session_unauthenticated', 'Connexion requise');
  return UserIdSchema.parse(request.user.id);
}

const actorOf = (request: FastifyRequest): Actor => ({ userId: userOf(request), ip: request.ip });
const SeenBodySchema = z.object({ creatorId: ReviewShiftQuerySchema.shape.creatorId });

/**
 * `/v1/team/review` (ADR 0170 §§ 12 to 14, 26 to 30): « Mon bilan » of a shift, read by the member himself; his
 * « vu », his contest; the ruling of the owner or a manager. Who reads and writes what is the policies' call
 * (`withTenantMember`, migration 0283) and the service's. The owner's own: what the code saw and waits for his OK, his
 * decision, and the level and words of each fault (§§ 28, 42, 46; migration 0338).
 */
export function createReviewRoutes(
  reviews: ReviewService,
  seen: SeenRemarkService,
  requireRole: RequireRole,
): FastifyPluginAsyncZod {
  const owner = requireRole('owner');
  const member = requireRole('operator');
  const ownerOrMember = requireRole('owner', 'operator');
  return (app) => {
    app.get(
      '/team/review/shifts',
      {
        preValidation: member,
        schema: { querystring: ReviewShiftQuerySchema, response: { 200: MyReviewedShiftsSchema } },
      },
      async (request) => reviews.myReviewedShifts(userOf(request), request.query.creatorId),
    );

    app.get(
      '/team/review/shifts/:shiftId',
      {
        preValidation: member,
        schema: {
          params: ReviewShiftParamsSchema,
          querystring: ReviewShiftQuerySchema,
          response: { 200: MyShiftReviewSchema },
        },
      },
      async (request) =>
        reviews.myShiftReview(userOf(request), request.query.creatorId, request.params.shiftId),
    );

    app.post(
      '/team/review/shifts/:shiftId/seen',
      { preValidation: member, schema: { params: ReviewShiftParamsSchema, body: SeenBodySchema } },
      async (request, reply) => {
        await reviews.markSeen(userOf(request), request.body.creatorId, request.params.shiftId);
        return reply.code(204).send();
      },
    );

    app.post(
      '/team/review/remarks/:remarkId/contest',
      { preValidation: member, schema: { params: RemarkParamsSchema, body: ContestRemarkBodySchema } },
      async (request, reply) => {
        await reviews.contest(actorOf(request), request.params.remarkId, request.body);
        return reply.code(204).send();
      },
    );

    app.post(
      '/team/review/remarks/:remarkId/ruling',
      { preValidation: ownerOrMember, schema: { params: RemarkParamsSchema, body: RuleRemarkBodySchema } },
      async (request, reply) => {
        await reviews.rule(actorOf(request), request.params.remarkId, request.body);
        return reply.code(204).send();
      },
    );

    app.get(
      '/team/review/pending',
      {
        preValidation: owner,
        schema: { querystring: ReviewShiftQuerySchema, response: { 200: PendingRemarksSchema } },
      },
      async (request) => seen.pending(userOf(request), request.query.creatorId),
    );

    app.post(
      '/team/review/pending/:remarkId/decision',
      { preValidation: owner, schema: { params: RemarkParamsSchema, body: DecideRemarkBodySchema } },
      async (request, reply) => {
        await seen.decide(userOf(request), request.params.remarkId, request.body);
        return reply.code(204).send();
      },
    );

    app.get(
      '/team/review/faults',
      { preValidation: owner, schema: { response: { 200: FaultSettingsSchema } } },
      async (request) => seen.faults(userOf(request)),
    );

    app.put(
      '/team/review/faults/:faultCode',
      { preValidation: owner, schema: { params: FaultParamsSchema, body: SaveFaultBodySchema } },
      async (request, reply) => {
        await seen.saveFault(userOf(request), request.params.faultCode, request.body);
        return reply.code(204).send();
      },
    );
    return Promise.resolve();
  };
}
