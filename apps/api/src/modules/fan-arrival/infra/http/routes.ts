import {
  CreatorIdSchema,
  DomainError,
  FanArrivalSchema,
  NewArrivalTextBodySchema,
  type CreatorId,
  type CurrentUser,
  type FanArrival,
  type UserRole,
} from '@impera/contracts';
import type { preValidationAsyncHookHandler } from 'fastify';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';

import { arrivalView, LOOK_BACK_DAYS } from '../../application/view';
import { ArrivalForbidden } from '../../domain/errors';
import type { ArrivalStore } from '../../domain/ports';
import { readsArrival } from '../../domain/reader';

/** The composition root's `requireRole`: 401 without a session, 403 with another role; sets `request.user`. */
export type RequireRole = (...roles: UserRole[]) => preValidationAsyncHookHandler;

const CreatorParamsSchema = z.strictObject({ creatorId: CreatorIdSchema });

/** `/v1/creators/:creatorId/arrival`: the owner and an active manager of hers, never a chatter nor herself. */
export function createArrivalRoutes(
  store: ArrivalStore,
  requireRole: RequireRole,
  clock: () => Date = () => new Date(),
): FastifyPluginAsyncZod {
  const allowed = (user: CurrentUser | null, creatorId: CreatorId): string => {
    if (user === null) throw new DomainError('session_unauthenticated', 'Connexion requise');
    if (!readsArrival(user, creatorId)) throw new ArrivalForbidden();
    return user.id;
  };
  const view = async (creatorId: CreatorId, userId: string): Promise<FanArrival> => {
    const now = clock();
    const facts = await store.read(creatorId, userId, new Date(now.getTime() - LOOK_BACK_DAYS * 86_400_000));
    if (facts === null) throw new ArrivalForbidden();
    return arrivalView(creatorId, facts, now);
  };
  return (app) => {
    const agency = { preValidation: requireRole('owner', 'operator') };

    app.get(
      '/creators/:creatorId/arrival',
      { ...agency, schema: { params: CreatorParamsSchema, response: { 200: FanArrivalSchema } } },
      (request) => {
        const { creatorId } = request.params;
        return view(creatorId, allowed(request.user, creatorId));
      },
    );

    app.post(
      '/creators/:creatorId/arrival/texts',
      {
        ...agency,
        schema: {
          params: CreatorParamsSchema,
          body: NewArrivalTextBodySchema,
          response: { 201: FanArrivalSchema },
        },
      },
      async (request, reply) => {
        const { creatorId } = request.params;
        const userId = allowed(request.user, creatorId);
        if (!(await store.add(creatorId, userId, request.body))) throw new ArrivalForbidden();
        return reply.code(201).send(await view(creatorId, userId));
      },
    );

    return Promise.resolve();
  };
}
