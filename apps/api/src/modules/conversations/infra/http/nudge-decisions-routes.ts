import {
  CreatorIdSchema,
  NudgeDecisionsViewSchema,
  type CreatorId,
  type NudgeDecisionsView,
} from '@impera/contracts';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';

import { actorFor, type RequireRole } from './routes';

/**
 * `GET /v1/creators/:creatorId/nudges/today` (ADR 0208): what Lyah decided today of whom she writes to first, the
 * owner's alone like the settings it answers for; a manager, a chatter and the creator are refused.
 */
export function createNudgeDecisionsRoutes(
  read: (creatorId: CreatorId) => Promise<NudgeDecisionsView>,
  requireRole: RequireRole,
): FastifyPluginAsyncZod {
  return (app) => {
    app.get(
      '/creators/:creatorId/nudges/today',
      {
        preValidation: requireRole('owner'),
        schema: {
          params: z.object({ creatorId: CreatorIdSchema }),
          response: { 200: NudgeDecisionsViewSchema },
        },
      },
      async (request) => {
        const { creatorId } = request.params;
        actorFor(request, creatorId);
        return read(creatorId);
      },
    );
    return Promise.resolve();
  };
}
