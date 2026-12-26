import {
  DomainError,
  InboxListSchema,
  InboxSnoozeListSchema,
  InboxSnoozeParamsSchema,
  InboxSnoozeSchema,
  PutInboxSnoozeBodySchema,
  type UserRole,
} from '@impera/contracts';
import type { preValidationAsyncHookHandler } from 'fastify';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';

import { readInbox } from '../../application/read-inbox';
import type { InboxSources, SnoozeStore } from '../../domain/ports';
import { checkSnooze } from '../../domain/snooze';

/** The composition root's `requireRole`: 401 without a session, 403 with another role; sets `request.user`. */
export type RequireRole = (...roles: UserRole[]) => preValidationAsyncHookHandler;

function signedIn<U extends { readonly id: string }>(user: U | null): U {
  if (user === null) throw new DomainError('session_unauthenticated', 'Connexion requise');
  return user;
}

/**
 * `/v1/inbox` (ADR 0188, lot 2): the reader's lines, composed here, and « Plus tard » under `/v1/inbox/snoozes` (§ 4).
 * Every signed-in account, its own lines only.
 */
export function createInboxRoutes(
  store: SnoozeStore,
  sources: InboxSources,
  requireRole: RequireRole,
  clock: () => Date = () => new Date(),
): FastifyPluginAsyncZod {
  return (app) => {
    const anyone = { preValidation: requireRole('owner', 'operator', 'creator') };

    app.get('/inbox', { ...anyone, schema: { response: { 200: InboxListSchema } } }, (request) =>
      readInbox(sources, signedIn(request.user).role, clock(), (kind, error) => {
        request.log.warn({ err: error, kind }, 'inbox: a read failed, its lines are left out');
      }),
    );

    app.get(
      '/inbox/snoozes',
      { ...anyone, schema: { response: { 200: InboxSnoozeListSchema } } },
      async (request) => ({
        snoozes: await store.list(signedIn(request.user).id, clock()),
      }),
    );

    app.put(
      '/inbox/snoozes/:key',
      {
        ...anyone,
        schema: {
          params: InboxSnoozeParamsSchema,
          body: PutInboxSnoozeBodySchema,
          response: { 200: InboxSnoozeSchema },
        },
      },
      (request) => {
        const now = clock();
        const until = new Date(request.body.until);
        checkSnooze(until, now);
        return store.put(signedIn(request.user).id, request.params.key, until, now);
      },
    );

    app.delete(
      '/inbox/snoozes/:key',
      { ...anyone, schema: { params: InboxSnoozeParamsSchema } },
      async (request, reply) => {
        await store.remove(signedIn(request.user).id, request.params.key);
        return reply.code(204).send();
      },
    );

    return Promise.resolve();
  };
}
