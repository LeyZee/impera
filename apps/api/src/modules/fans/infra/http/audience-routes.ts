import {
  AgentAudienceChoiceSchema,
  AgentAudienceExclusionBodySchema,
  AgentAudiencePreviewSchema,
  AgentAudienceViewSchema,
  CreatorIdSchema,
  DomainError,
  FanEntrustmentSchema,
  FanIdSchema,
  SetAgentAudienceBodySchema,
  SetAgentAudienceStopBodySchema,
  UserIdSchema,
  type UserId,
} from '@impera/contracts';
import type { FastifyRequest, preValidationAsyncHookHandler } from 'fastify';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';

import type { AudienceStore } from '../audience-store';

import type { RequireRole } from './flag-routes';

const CreatorParamsSchema = z.object({ id: CreatorIdSchema });
const FanParamsSchema = CreatorParamsSchema.extend({ fanId: FanIdSchema });

const userOf = (request: FastifyRequest): UserId => {
  if (request.user === null) throw new DomainError('session_unauthenticated', 'Connexion requise');
  return UserIdSchema.parse(request.user.id);
};

/**
 * « Avec qui elle parle » (ADR 0209), the owner's alone: her platform's lists as last read, those ticked for the
 * agent, the fans never entrusted, and the number that stops it by itself. Nothing is written on the platform.
 */
export function createAudienceRoutes(
  audience: AudienceStore,
  requireRole: RequireRole,
  recentLogin: preValidationAsyncHookHandler,
  now: () => Date = () => new Date(),
): FastifyPluginAsyncZod {
  return (app) => {
    app.get(
      '/creators/:id/agent-audience',
      {
        preValidation: requireRole('owner'),
        schema: { params: CreatorParamsSchema, response: { 200: AgentAudienceViewSchema } },
      },
      (request) => audience.view(request.params.id, now()),
    );

    // Who gives and takes fans to the agent signs in again, as for its hours.
    app.put(
      '/creators/:id/agent-audience',
      {
        preValidation: [requireRole('owner'), recentLogin],
        schema: {
          params: CreatorParamsSchema,
          body: SetAgentAudienceBodySchema,
          response: { 200: AgentAudienceViewSchema },
        },
      },
      async (request) => {
        const { id } = request.params;
        await audience.save(id, request.body, userOf(request), now());
        return audience.view(id, now());
      },
    );

    // A read, though it carries a body: what the choice would change, before it is saved.
    app.post(
      '/creators/:id/agent-audience/preview',
      {
        preValidation: requireRole('owner'),
        schema: {
          params: CreatorParamsSchema,
          body: AgentAudienceChoiceSchema,
          response: { 200: AgentAudiencePreviewSchema },
        },
      },
      (request) => audience.preview(request.params.id, request.body),
    );

    app.put(
      '/creators/:id/agent-audience/stop',
      {
        preValidation: requireRole('owner'),
        schema: {
          params: CreatorParamsSchema,
          body: SetAgentAudienceStopBodySchema,
          response: { 200: AgentAudienceViewSchema },
        },
      },
      async (request) => {
        const { id } = request.params;
        await audience.setStopAfter(id, request.body.stopAfter, userOf(request));
        return audience.view(id, now());
      },
    );

    // « Relire » : the next poll reads her lists again, within a minute or so.
    app.post(
      '/creators/:id/agent-audience/read',
      {
        preValidation: requireRole('owner'),
        schema: { params: CreatorParamsSchema, response: { 200: AgentAudienceViewSchema } },
      },
      async (request) => {
        const { id } = request.params;
        await audience.askRead(id, now());
        return audience.view(id, now());
      },
    );

    app.get(
      '/creators/:id/agent-audience/fans/:fanId',
      {
        preValidation: requireRole('owner'),
        schema: { params: FanParamsSchema, response: { 200: FanEntrustmentSchema } },
      },
      (request) => audience.entrustment(request.params.id, request.params.fanId),
    );

    app.put(
      '/creators/:id/agent-audience/fans/:fanId',
      {
        preValidation: requireRole('owner'),
        schema: {
          params: FanParamsSchema,
          body: AgentAudienceExclusionBodySchema,
          response: { 200: FanEntrustmentSchema },
        },
      },
      async (request) => {
        const { id, fanId } = request.params;
        await audience.setExcluded(id, fanId, request.body.excluded, userOf(request));
        return audience.entrustment(id, fanId);
      },
    );
    return Promise.resolve();
  };
}
