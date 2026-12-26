import { ChatterWorkSchema, TeamMemberIdSchema } from '@impera/contracts';
import type { FastifyRequest, preValidationAsyncHookHandler } from 'fastify';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';

import type { ReadChatterWork } from '../../application/chatter-work';
import { ChatterWorkMemberNotFound } from '../../domain/errors';

const userOf = (request: FastifyRequest): string => {
  const id = request.user?.id;
  if (id === undefined) throw new ChatterWorkMemberNotFound();
  return id;
};

/**
 * `GET /v1/team/members/:memberId/platform-work` and `GET /v1/team/my-platform-work`, the session's own (ADR 0092,
 * avenant du 24/12/2026): read in the base, never a call to the platform. The guard lets the owner and the team's
 * accounts in; the base decides who reads whom.
 */
export const createChatterWorkRoutes =
  (read: ReadChatterWork, guard: preValidationAsyncHookHandler): FastifyPluginAsyncZod =>
  (app) => {
    app.addHook('preValidation', guard);
    app.get(
      '/team/members/:memberId/platform-work',
      {
        schema: {
          params: z.object({ memberId: TeamMemberIdSchema }),
          response: { 200: ChatterWorkSchema },
        },
      },
      (request) => read(userOf(request), request.params.memberId),
    );
    app.get('/team/my-platform-work', { schema: { response: { 200: ChatterWorkSchema } } }, (request) =>
      read(userOf(request), null),
    );
    return Promise.resolve();
  };
