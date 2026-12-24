import {
  calendarDayAt,
  DomainError,
  MorningBriefReadSchema,
  MorningBriefSeenBodySchema,
  MorningBriefSettingsSchema,
  type UserRole,
} from '@impera/contracts';
import type { FastifyRequest, preValidationAsyncHookHandler } from 'fastify';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';

import { readMorningBrief, type MorningBriefSources } from '../../application/read';
import { MorningBriefDayInvalid } from '../../domain/errors';
import type { MorningBriefStore } from '../db/store';

/** The composition root's `requireRole`: 401 without a session, 403 with another role; sets `request.user`. */
export type RequireRole = (...roles: UserRole[]) => preValidationAsyncHookHandler;

function ownerOf(request: FastifyRequest): string {
  const { user } = request;
  if (user === null) throw new DomainError('session_unauthenticated', 'Connexion requise');
  return user.id;
}

/**
 * `/v1/morning-brief…` (ADR 0202): the owner's alone, his own settings and his own « C'est vu ». In « Voir comme » the
 * request is the member's, so `requireRole` refuses all of them.
 */
export function createMorningBriefRoutes(deps: {
  readonly store: MorningBriefStore;
  readonly sources: MorningBriefSources;
  readonly timeZone: string;
  readonly requireRole: RequireRole;
  readonly clock: () => Date;
}): FastifyPluginAsyncZod {
  const { store, timeZone, clock } = deps;
  return (app) => {
    const owner = { preValidation: deps.requireRole('owner') };

    app.get(
      '/morning-brief',
      { ...owner, schema: { response: { 200: MorningBriefReadSchema } } },
      async (request) => {
        const userId = ownerOf(request);
        return { brief: await readMorningBrief(deps, await store.account(userId), userId, clock()) };
      },
    );

    app.put(
      '/morning-brief/seen',
      { ...owner, schema: { body: MorningBriefSeenBodySchema } },
      async (request, reply) => {
        const { day } = request.body;
        if (day >= calendarDayAt(clock(), timeZone)) throw new MorningBriefDayInvalid();
        await store.seen(ownerOf(request), day);
        return reply.code(204).send();
      },
    );

    app.get(
      '/morning-brief/settings',
      { ...owner, schema: { response: { 200: MorningBriefSettingsSchema } } },
      async (request) => (await store.account(ownerOf(request))).settings,
    );

    app.put(
      '/morning-brief/settings',
      {
        ...owner,
        schema: { body: MorningBriefSettingsSchema, response: { 200: MorningBriefSettingsSchema } },
      },
      async (request) => {
        await store.saveSettings(ownerOf(request), request.body);
        return request.body;
      },
    );

    return Promise.resolve();
  };
}
