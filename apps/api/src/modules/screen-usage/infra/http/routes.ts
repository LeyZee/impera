import {
  CountScreenBodySchema,
  DomainError,
  ScreenUsageSchema,
  ScreenUsageSettingsSchema,
  type UserRole,
} from '@impera/contracts';
import type { preValidationAsyncHookHandler } from 'fastify';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';

import type { ScreenUsageStore } from '../../domain/ports';

/** The composition root's `requireRole`: 401 without a session, 403 with another role; sets `request.user`. */
export type RequireRole = (...roles: UserRole[]) => preValidationAsyncHookHandler;

function signedIn<U extends { readonly id: string }>(user: U | null): U {
  if (user === null) throw new DomainError('session_unauthenticated', 'Connexion requise');
  return user;
}

/**
 * `/v1/screen-usage` (ADR 0201): the owner's alone. In « Voir comme » the request is the member's and read only, so
 * `requireRole` refuses all four.
 */
export function createScreenUsageRoutes(
  store: ScreenUsageStore,
  requireRole: RequireRole,
  clock: () => Date = () => new Date(),
): FastifyPluginAsyncZod {
  /** The server's day (UTC): the page never says which day it is. */
  const today = (): string => clock().toISOString().slice(0, 10);
  return (app) => {
    const owner = { preValidation: requireRole('owner') };

    app.get('/screen-usage', { ...owner, schema: { response: { 200: ScreenUsageSchema } } }, (request) =>
      store.read(signedIn(request.user).id, today()),
    );

    app.post(
      '/screen-usage/opens',
      { ...owner, schema: { body: CountScreenBodySchema } },
      async (request, reply) => {
        await store.count(signedIn(request.user).id, request.body.screen, today());
        return reply.code(204).send();
      },
    );

    app.put(
      '/screen-usage/settings',
      { ...owner, schema: { body: ScreenUsageSettingsSchema, response: { 200: ScreenUsageSettingsSchema } } },
      async (request) => {
        await store.setEnabled(signedIn(request.user).id, request.body.enabled);
        return request.body;
      },
    );

    app.delete('/screen-usage', { ...owner }, async (request, reply) => {
      await store.clear(signedIn(request.user).id);
      return reply.code(204).send();
    });

    return Promise.resolve();
  };
}
