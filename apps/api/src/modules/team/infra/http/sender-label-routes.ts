import {
  DomainError,
  SenderLabelLinkBodySchema,
  SenderLabelLinkParamsSchema,
  SenderLabelsQuerySchema,
  SenderLabelsViewSchema,
  UserIdSchema,
  type UserId,
} from '@impera/contracts';
import type { FastifyRequest } from 'fastify';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';

import type { SenderLabelService } from '../../application/sender-labels';

import type { RequireRole } from './routes';

function userOf(request: FastifyRequest): UserId {
  if (request.user === null) throw new DomainError('session_unauthenticated', 'Connexion requise');
  return UserIdSchema.parse(request.user.id);
}

/**
 * `/v1/team/sender-labels` (ADR 0170 § 7): the names seen on a creator's human messages, and the owner's links of a
 * name to a member or to the agent. The owner's alone; the policies of migration 0318 say it again.
 */
export function createSenderLabelRoutes(
  labels: SenderLabelService,
  requireRole: RequireRole,
): FastifyPluginAsyncZod {
  const owner = requireRole('owner');
  return (app) => {
    app.get(
      '/team/sender-labels',
      {
        preValidation: owner,
        schema: { querystring: SenderLabelsQuerySchema, response: { 200: SenderLabelsViewSchema } },
      },
      async (request) => labels.labels(userOf(request), request.query.creatorId),
    );

    app.put(
      '/team/sender-labels/links',
      { preValidation: owner, schema: { body: SenderLabelLinkBodySchema } },
      async (request, reply) => {
        await labels.link(userOf(request), request.body);
        return reply.code(204).send();
      },
    );

    app.delete(
      '/team/sender-labels/links/:linkId',
      { preValidation: owner, schema: { params: SenderLabelLinkParamsSchema } },
      async (request, reply) => {
        await labels.unlink(userOf(request), request.params.linkId);
        return reply.code(204).send();
      },
    );
    return Promise.resolve();
  };
}
