import {
  CreatorIdSchema,
  DomainError,
  RefusalError,
  SaveXAppBodySchema,
  UserIdSchema,
  XAccountStatusSchema,
  XAppStatusSchema,
  XCallbackBodySchema,
  XConsentSchema,
  XRefusalBodySchema,
  X_UNPROCESSABLE,
  limitKeyOf,
} from '@impera/contracts';
import type { FastifyRequest, preValidationAsyncHookHandler } from 'fastify';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';

import type { XConnection, XResult } from '../../application/x-connection';

/** A consent, a paste: above a person's pace. Two limiters never share the same bounds (rate-limit-store.ts). */
const CALLS_PER_MINUTE = 15;

export interface XRoutesOptions {
  /** `requireRole('owner')`: he alone connects her X account (ADR 0177 § 1). */
  readonly guard: preValidationAsyncHookHandler;
  /** `requireRecentLogin`: the application's secret, connecting or removing an account. */
  readonly recentLogin: preValidationAsyncHookHandler;
}

/** The common 429 `rate_limited` (server.ts), as the plugin's own limits answer. */
class XLimitReached extends Error {
  readonly statusCode = 429;

  constructor() {
    super('x limit reached');
    this.name = 'XLimitReached';
  }
}

const CreatorParamsSchema = z.strictObject({ creatorId: CreatorIdSchema });

const actorOf = (request: FastifyRequest) => ({ userId: request.user?.id ?? null, ip: request.ip });

function userOf(request: FastifyRequest): string {
  if (request.user === null) throw new DomainError('session_unauthenticated', 'Connexion requise');
  return UserIdSchema.parse(request.user.id);
}

function valueOf<T>(result: XResult<T>): T {
  if (!result.ok) throw new RefusalError(X_UNPROCESSABLE, result.error);
  return result.value;
}

/**
 * The connection of her X account (ADR 0177 § 1), `/v1/settings/x`, for the owner alone. No answer carries a secret
 * or a token; request bodies are redacted from the logs (`*.body`, logger.ts).
 */
export function createXRoutes(x: XConnection, options: XRoutesOptions): FastifyPluginAsyncZod {
  return (app) => {
    const limit = app.createRateLimit({
      max: CALLS_PER_MINUTE,
      timeWindow: '1 minute',
      keyGenerator: (request) => `x:${request.user?.id ?? ''}:${limitKeyOf(request.ip)}`,
    });
    const limited: preValidationAsyncHookHandler = async (request, reply) => {
      const attempt = await limit(request);
      if (attempt.isAllowed || !attempt.isExceeded) return;
      void reply.header('retry-after', attempt.ttlInSeconds);
      throw new XLimitReached();
    };

    const { guard, recentLogin } = options;
    const account = { 200: XAccountStatusSchema };
    const refusal = { 422: XRefusalBodySchema };

    app.get('/settings/x', { preValidation: guard, schema: { response: { 200: XAppStatusSchema } } }, () =>
      x.appStatus(),
    );

    app.put(
      '/settings/x/app',
      {
        preValidation: [guard, recentLogin, limited],
        schema: { body: SaveXAppBodySchema, response: { 200: XAppStatusSchema, ...refusal } },
      },
      async (request) => valueOf(await x.saveApp(request.body, actorOf(request))),
    );

    app.get(
      '/settings/x/creators/:creatorId',
      { preValidation: guard, schema: { params: CreatorParamsSchema, response: account } },
      (request) => x.status(request.params.creatorId),
    );

    app.post(
      '/settings/x/creators/:creatorId/connect',
      {
        preValidation: [guard, recentLogin, limited],
        schema: { params: CreatorParamsSchema, response: { 200: XConsentSchema, ...refusal } },
      },
      async (request) => valueOf(await x.start(request.params.creatorId, userOf(request))),
    );

    app.delete(
      '/settings/x/creators/:creatorId',
      {
        preValidation: [guard, recentLogin, limited],
        schema: { params: CreatorParamsSchema, response: account },
      },
      (request) => x.disconnect(request.params.creatorId, actorOf(request)),
    );

    app.post(
      '/settings/x/callback',
      {
        preValidation: [guard, limited],
        schema: { body: XCallbackBodySchema, response: { ...account, ...refusal } },
      },
      async (request) => valueOf(await x.complete(request.body, { userId: userOf(request), ip: request.ip })),
    );

    return Promise.resolve();
  };
}
