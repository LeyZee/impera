import {
  CreatorIdSchema,
  DomainError,
  FanWishesBoardSchema,
  type CreatorId,
  type FanWishesBoard,
  type ScriptErrorCode,
} from '@impera/contracts';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';

import type { RequireRole } from './routes';

const CreatorParamsSchema = z.object({ creatorId: CreatorIdSchema });

class FanWishesNotFound extends DomainError {
  constructor() {
    super('fan_wishes_not_found' satisfies ScriptErrorCode, 'Créatrice introuvable');
  }
}

/** Her board, `null` when she does not exist or the reader may not read her fans. */
export type FanWishesBoardOf = (
  creatorId: CreatorId,
  userId: string,
  now: Date,
) => Promise<FanWishesBoard | null>;

/**
 * `GET /v1/creators/:creatorId/fan-wishes` (Charles, 04/12/2026): « Envies des fans », read only, by the owner and the
 * active managers of her list; the same 404 for anyone else and for a creator who does not exist. Off, it says so
 * with nothing counted.
 */
export function createFanWishRoutes(
  boardOf: FanWishesBoardOf,
  requireRole: RequireRole,
): FastifyPluginAsyncZod {
  return (app) => {
    app.get(
      '/creators/:creatorId/fan-wishes',
      {
        preValidation: requireRole('owner', 'operator'),
        schema: { params: CreatorParamsSchema, response: { 200: FanWishesBoardSchema } },
      },
      async (request) => {
        const { user } = request;
        if (user === null) throw new DomainError('session_unauthenticated', 'Connexion requise');
        const board = await boardOf(request.params.creatorId, user.id, new Date());
        if (board === null) throw new FanWishesNotFound();
        return board;
      },
    );
    return Promise.resolve();
  };
}
