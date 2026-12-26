import {
  CreatorIdSchema,
  DomainError,
  SilentFansQuerySchema,
  SilentFansSchema,
  type CreatorId,
} from '@impera/contracts';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';

import { ArrivalForbidden } from '../../domain/errors';
import type { SubscriberFacts, SubscriberStore } from '../../domain/ports';
import { silentFans } from '../../domain/silent';

import type { RequireRole } from './routes';

/**
 * `GET /v1/fans/silent` (« Jamais écrit », ADR 0214): the subscribers who never wrote, for the owner, an active manager of
 * hers, and the chatter whose shift is on her now, who reads her conversations then. Read one creator after the other: a
 * refresh holds one connection of the pool. Read only, and nobody is counted late with them.
 */
export function createSilentRoutes(
  store: SubscriberStore,
  requireRole: RequireRole,
  allCreatorIds: () => Promise<readonly CreatorId[]>,
  clock: () => Date,
): FastifyPluginAsyncZod {
  return (app) => {
    app.get(
      '/fans/silent',
      {
        preValidation: requireRole('owner', 'operator'),
        schema: { querystring: SilentFansQuerySchema, response: { 200: SilentFansSchema } },
      },
      async (request) => {
        const { user, query } = request;
        if (user === null) throw new DomainError('session_unauthenticated', 'Connexion requise');
        const shift = new Set(user.shiftCreatorIds);
        const hers =
          user.role === 'owner'
            ? await allCreatorIds()
            : [...new Set([...user.creatorIds, ...shift])].map((id) => CreatorIdSchema.parse(id));
        const wanted = query.creatorId === undefined ? hers : hers.filter((id) => id === query.creatorId);
        if (query.creatorId !== undefined && wanted.length === 0) throw new ArrivalForbidden();
        const now = clock();
        const facts: (SubscriberFacts & { creatorId: CreatorId })[] = [];
        for (const creatorId of wanted) {
          const read = await store.read(creatorId, { userId: user.id, onShift: shift.has(creatorId) }, now);
          if (read !== null) facts.push({ creatorId, ...read });
        }
        if (facts.length === 0 && user.role !== 'owner') throw new ArrivalForbidden();
        return silentFans(facts, user.id, query, now);
      },
    );
    return Promise.resolve();
  };
}
