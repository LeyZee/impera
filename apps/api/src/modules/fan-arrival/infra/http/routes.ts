import {
  CreatorIdSchema,
  DomainError,
  FanArrivalSchema,
  HerArrivalSchema,
  NewArrivalTextBodySchema,
  ReadArrivalBodySchema,
  WelcomeAnswerSchema,
  WelcomeAtPlatformSchema,
  WelcomeGestureBodySchema,
  WelcomeMediaSchema,
  type CreatorId,
  type CurrentUser,
  type FanArrival,
  type UserRole,
} from '@impera/contracts';
import { NotACreatorAccount } from '@impera/db';
import type { preValidationAsyncHookHandler } from 'fastify';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';

import { herView } from '../../application/her-view';
import { arrivalView, LOOK_BACK_DAYS } from '../../application/view';
import type { Welcome } from '../../application/welcome';
import { ArrivalForbidden, CreatorAccountForbidden } from '../../domain/errors';
import type { ArrivalStore } from '../../domain/ports';
import { readsArrival } from '../../domain/reader';

/** The composition root's `requireRole`: 401 without a session, 403 with another role; sets `request.user`. */
export type RequireRole = (...roles: UserRole[]) => preValidationAsyncHookHandler;

const CreatorParamsSchema = z.strictObject({ creatorId: CreatorIdSchema });

function signedIn(user: CurrentUser | null): string {
  if (user === null) throw new DomainError('session_unauthenticated', 'Connexion requise');
  return user.id;
}

async function asCreator<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error) {
    if (error instanceof NotACreatorAccount) throw new CreatorAccountForbidden();
    throw error;
  }
}

/**
 * `/v1/creators/:creatorId/arrival`: the owner and an active manager of hers, never a chatter nor herself; her welcome
 * put in the platform from here is the owner's alone (ADR 0214). Hers under
 * `/v1/creator-space/arrival`: the messages alone, and saying she reread them.
 */
export function createArrivalRoutes(
  store: ArrivalStore,
  welcome: Welcome,
  requireRole: RequireRole,
  clock: () => Date = () => new Date(),
): FastifyPluginAsyncZod {
  const allowed = (user: CurrentUser | null, creatorId: CreatorId): string => {
    const userId = signedIn(user);
    if (user === null || !readsArrival(user, creatorId)) throw new ArrivalForbidden();
    return userId;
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

    app.get(
      '/creators/:creatorId/arrival/welcome',
      { ...agency, schema: { params: CreatorParamsSchema, response: { 200: WelcomeAtPlatformSchema } } },
      (request) => {
        const { creatorId } = request.params;
        return welcome.view(creatorId, allowed(request.user, creatorId));
      },
    );

    app.post(
      '/creators/:creatorId/arrival/welcome',
      {
        preValidation: requireRole('owner'),
        schema: {
          params: CreatorParamsSchema,
          body: WelcomeGestureBodySchema,
          response: { 200: WelcomeAnswerSchema },
        },
      },
      (request) => {
        const { creatorId } = request.params;
        return welcome.ask(creatorId, allowed(request.user, creatorId), request.body);
      },
    );

    app.get(
      '/creators/:creatorId/arrival/media',
      { ...agency, schema: { params: CreatorParamsSchema, response: { 200: WelcomeMediaSchema } } },
      async (request) => {
        const { creatorId } = request.params;
        const media = await welcome.freeMedia(creatorId, allowed(request.user, creatorId));
        return { media: media.map((one) => ({ ...one, uploadedAt: one.uploadedAt.toISOString() })) };
      },
    );

    const hers = { preValidation: requireRole('creator') };

    app.get(
      '/creator-space/arrival',
      { ...hers, schema: { response: { 200: HerArrivalSchema } } },
      (request) => asCreator(async () => herView(await store.hers(signedIn(request.user)))),
    );

    app.post(
      '/creator-space/arrival/read',
      { ...hers, schema: { body: ReadArrivalBodySchema, response: { 200: HerArrivalSchema } } },
      (request) =>
        asCreator(async () => {
          const userId = signedIn(request.user);
          await store.reread(userId, request.body.ids);
          return herView(await store.hers(userId));
        }),
    );

    return Promise.resolve();
  };
}
