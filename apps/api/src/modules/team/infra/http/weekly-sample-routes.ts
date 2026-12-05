import {
  DomainError,
  MyWeeklySamplesSchema,
  RemoveSamplePointBodySchema,
  SampleParamsSchema,
  SamplePointParamsSchema,
  SampleQueueSchema,
  UserIdSchema,
  WeeklySampleSettingsReadSchema,
  WeeklySampleSettingsSchema,
  type UserId,
} from '@impera/contracts';
import type { FastifyRequest } from 'fastify';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';

import type { WeeklySampleService } from '../../application/weekly-sample';

import type { RequireRole } from './routes';

function userOf(request: FastifyRequest): UserId {
  if (request.user === null) throw new DomainError('session_unauthenticated', 'Connexion requise');
  return UserIdSchema.parse(request.user.id);
}

/**
 * `/v1/team/samples` (ADR 0170 § 33): the owner's queue of the week's samples, his removals and his go; the chatter's
 * validated samples in « Mon bilan ». Who reads what is the policies' call (`withMember`, migration 0312).
 */
export function createWeeklySampleRoutes(
  samples: WeeklySampleService,
  requireRole: RequireRole,
): FastifyPluginAsyncZod {
  const owner = requireRole('owner');
  const member = requireRole('operator');
  return (app) => {
    app.get(
      '/team/samples/queue',
      { preValidation: owner, schema: { response: { 200: SampleQueueSchema } } },
      async (request) => samples.queue(userOf(request)),
    );

    app.get(
      '/team/samples/mine',
      { preValidation: member, schema: { response: { 200: MyWeeklySamplesSchema } } },
      async (request) => samples.mine(userOf(request)),
    );

    app.post(
      '/team/samples/:sampleId/points/:pointId/removal',
      {
        preValidation: owner,
        schema: { params: SamplePointParamsSchema, body: RemoveSamplePointBodySchema },
      },
      async (request, reply) => {
        await samples.removePoint(
          userOf(request),
          request.params.sampleId,
          request.params.pointId,
          request.body,
        );
        return reply.code(204).send();
      },
    );

    app.delete(
      '/team/samples/:sampleId/points/:pointId/removal',
      { preValidation: owner, schema: { params: SamplePointParamsSchema } },
      async (request, reply) => {
        await samples.restorePoint(userOf(request), request.params.sampleId, request.params.pointId);
        return reply.code(204).send();
      },
    );

    // The draw's numbers (rule 8 bis): entered by the owner, never written in the code.
    app.get(
      '/team/samples/settings',
      { preValidation: owner, schema: { response: { 200: WeeklySampleSettingsReadSchema } } },
      async (request) => samples.settings(userOf(request)),
    );

    app.put(
      '/team/samples/settings',
      { preValidation: owner, schema: { body: WeeklySampleSettingsSchema } },
      async (request, reply) => {
        await samples.saveSettings(userOf(request), request.body);
        return reply.code(204).send();
      },
    );

    app.post(
      '/team/samples/:sampleId/approval',
      { preValidation: owner, schema: { params: SampleParamsSchema } },
      async (request, reply) => {
        await samples.approve(userOf(request), request.params.sampleId);
        return reply.code(204).send();
      },
    );
    return Promise.resolve();
  };
}
