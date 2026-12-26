import {
  CreatorIdSchema,
  DomainError,
  FansOnlineSchema,
  type CreatorId,
  type CurrentUser,
  type UserRole,
} from '@impera/contracts';
import type { preValidationAsyncHookHandler } from 'fastify';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';

import { FansOnlineForbidden } from '../../domain/errors';
import type { FansOnlineStore } from '../../domain/ports';
import { fansOnlineOf } from '../../domain/week';

/** The composition root's `requireRole`: 401 without a session, 403 with another role; sets `request.user`. */
export type RequireRole = (...roles: UserRole[]) => preValidationAsyncHookHandler;

/** The owner, or whoever has her on his list; the store then refuses a chatter (his team scope is his own). */
function readerOf(user: CurrentUser | null, creatorId: CreatorId): string {
  if (user === null) throw new DomainError('session_unauthenticated', 'Connexion requise');
  if (user.role !== 'owner' && !user.creatorIds.includes(creatorId)) throw new FansOnlineForbidden();
  return user.id;
}

/** `GET /v1/creators/:creatorId/fans-online`: the owner and an active manager of hers, never a chatter nor herself. */
export function createFansOnlineRoutes(
  store: Pick<FansOnlineStore, 'read'>,
  requireRole: RequireRole,
  clock: () => Date,
): FastifyPluginAsyncZod {
  return (app) => {
    app.get(
      '/creators/:creatorId/fans-online',
      {
        preValidation: requireRole('owner', 'operator'),
        schema: {
          params: z.strictObject({ creatorId: CreatorIdSchema }),
          response: { 200: FansOnlineSchema },
        },
      },
      async (request) => {
        const { creatorId } = request.params;
        const facts = await store.read(creatorId, readerOf(request.user, creatorId));
        if (facts === null) throw new FansOnlineForbidden();
        return fansOnlineOf(creatorId, facts, clock());
      },
    );
    return Promise.resolve();
  };
}
