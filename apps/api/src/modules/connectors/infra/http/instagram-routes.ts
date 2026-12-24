import {
  CreatorIdSchema,
  DomainError,
  INSTAGRAM_UNPROCESSABLE,
  InstagramAccountStatusSchema,
  InstagramAppStatusSchema,
  InstagramCallbackBodySchema,
  InstagramConsentSchema,
  InstagramRefusalBodySchema,
  RefusalError,
  SaveInstagramAppBodySchema,
  UserIdSchema,
  limitKeyOf,
  type UserId,
} from '@impera/contracts';
import { NotACreatorAccount, withCreatorAccount, type Database } from '@impera/db';
import type { FastifyRequest, preValidationAsyncHookHandler } from 'fastify';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';

import type { InstagramConnection, InstagramResult } from '../../application/instagram-connection';

/** A consent, a paste: far below a person's pace. */
const CALLS_PER_MINUTE = 20;

export interface InstagramRoutesOptions {
  /** `requireRole('owner')`: the application and the accounts are agency settings. */
  readonly ownerGuard: preValidationAsyncHookHandler;
  /** `requireRole('creator')`: her own account. */
  readonly creatorGuard: preValidationAsyncHookHandler;
  /** `requireRole('owner', 'creator')`: whoever started a consent finishes it. */
  readonly callbackGuard: preValidationAsyncHookHandler;
  /** `requireRecentLogin`: the application's secret, and the owner connecting or removing an account. */
  readonly recentLogin: preValidationAsyncHookHandler;
}

/** The common 429 `rate_limited` (server.ts), as the plugin's own limits answer. */
class InstagramLimitReached extends Error {
  readonly statusCode = 429;

  constructor() {
    super('instagram limit reached');
    this.name = 'InstagramLimitReached';
  }
}

class CreatorAccountForbidden extends DomainError {
  constructor() {
    super('creator_forbidden', 'Ce compte n’est lié à aucune créatrice');
  }
}

const CreatorParamsSchema = z.strictObject({ creatorId: CreatorIdSchema });

const actorOf = (request: FastifyRequest) => ({ userId: request.user?.id ?? null, ip: request.ip });

function userOf(request: FastifyRequest): UserId {
  if (request.user === null) throw new DomainError('session_unauthenticated', 'Connexion requise');
  return UserIdSchema.parse(request.user.id);
}

function valueOf<T>(result: InstagramResult<T>): T {
  if (!result.ok) throw new RefusalError(INSTAGRAM_UNPROCESSABLE, result.error);
  return result.value;
}

/**
 * The connection of her Instagram account read only (ADR 0120 § 1): `/v1/settings/instagram` for the owner,
 * `/v1/creator-space/instagram` for herself, and `/v1/instagram/callback` for the page Instagram sends back to. No
 * answer carries a secret or a token; request bodies are redacted from the logs (`*.body`, logger.ts).
 */
export function createInstagramRoutes(
  instagram: InstagramConnection,
  db: Database,
  options: InstagramRoutesOptions,
): FastifyPluginAsyncZod {
  return (app) => {
    const limit = app.createRateLimit({
      max: CALLS_PER_MINUTE,
      timeWindow: '1 minute',
      keyGenerator: (request) => `instagram:${request.user?.id ?? ''}:${limitKeyOf(request.ip)}`,
    });
    const limited: preValidationAsyncHookHandler = async (request, reply) => {
      const attempt = await limit(request);
      if (attempt.isAllowed || !attempt.isExceeded) return;
      void reply.header('retry-after', attempt.ttlInSeconds);
      throw new InstagramLimitReached();
    };

    const { ownerGuard, creatorGuard, callbackGuard, recentLogin } = options;
    const account = { 200: InstagramAccountStatusSchema };
    const consent = { 200: InstagramConsentSchema, 422: InstagramRefusalBodySchema };

    app.get(
      '/settings/instagram',
      { preValidation: ownerGuard, schema: { response: { 200: InstagramAppStatusSchema } } },
      () => instagram.appStatus(),
    );

    app.put(
      '/settings/instagram/app',
      {
        preValidation: [ownerGuard, recentLogin, limited],
        schema: {
          body: SaveInstagramAppBodySchema,
          response: { 200: InstagramAppStatusSchema, 422: InstagramRefusalBodySchema },
        },
      },
      async (request) =>
        valueOf(await instagram.saveApp(request.body.appId, request.body.secret, actorOf(request))),
    );

    app.get(
      '/settings/instagram/creators/:creatorId',
      { preValidation: ownerGuard, schema: { params: CreatorParamsSchema, response: account } },
      (request) => instagram.status(request.params.creatorId),
    );

    app.post(
      '/settings/instagram/creators/:creatorId/connect',
      {
        preValidation: [ownerGuard, recentLogin, limited],
        schema: { params: CreatorParamsSchema, response: consent },
      },
      async (request) => valueOf(await instagram.start(request.params.creatorId, userOf(request))),
    );

    app.delete(
      '/settings/instagram/creators/:creatorId',
      {
        preValidation: [ownerGuard, recentLogin],
        schema: { params: CreatorParamsSchema, response: account },
      },
      (request) => instagram.disconnect(request.params.creatorId, actorOf(request)),
    );

    const herOwn = async (request: FastifyRequest): Promise<string> => {
      try {
        return await withCreatorAccount(db, userOf(request), (_tx, creatorId) => Promise.resolve(creatorId));
      } catch (error) {
        if (error instanceof NotACreatorAccount) throw new CreatorAccountForbidden();
        throw error;
      }
    };

    app.get(
      '/creator-space/instagram',
      { preValidation: creatorGuard, schema: { response: account } },
      async (request) => instagram.status(await herOwn(request)),
    );

    app.post(
      '/creator-space/instagram/connect',
      { preValidation: [creatorGuard, limited], schema: { response: consent } },
      async (request) => valueOf(await instagram.start(await herOwn(request), userOf(request))),
    );

    app.delete(
      '/creator-space/instagram',
      { preValidation: creatorGuard, schema: { response: account } },
      async (request) => instagram.disconnect(await herOwn(request), actorOf(request)),
    );

    app.post(
      '/instagram/callback',
      {
        preValidation: [callbackGuard, limited],
        schema: {
          body: InstagramCallbackBodySchema,
          response: { 200: InstagramAccountStatusSchema, 422: InstagramRefusalBodySchema },
        },
      },
      async (request) =>
        valueOf(
          await instagram.complete(request.body, {
            userId: userOf(request),
            ip: request.ip,
          }),
        ),
    );

    return Promise.resolve();
  };
}
