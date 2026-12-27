import {
  calendarDayAt,
  CreatorMorningReadSchema,
  CreatorMorningSeenBodySchema,
  CreatorMorningSettingsReadSchema,
  CreatorMorningSettingsSchema,
  DomainError,
  type CreatorMorningSettingsRead,
} from '@impera/contracts';
import { NotACreatorAccount } from '@impera/db';
import type { FastifyRequest } from 'fastify';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';

import { readCreatorMorning, type CreatorMorningDeps } from '../../application/creator';
import { CreatorMorningForbidden, MorningBriefDayInvalid } from '../../domain/errors';
import { nextMorningAt } from '../../domain/settings';

import type { RequireRole } from './routes';

function herself(request: FastifyRequest): string {
  const { user } = request;
  if (user === null) throw new DomainError('session_unauthenticated', 'Connexion requise');
  return user.id;
}

async function inHerSpace<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error) {
    if (error instanceof NotACreatorAccount) throw new CreatorMorningForbidden();
    throw error;
  }
}

/** `/v1/creator-space/morning…` (ADR 0202, avenant): « Ton matin », each creator's alone, read in her own account. */
export function createCreatorMorningRoutes(
  deps: CreatorMorningDeps & { readonly requireRole: RequireRole; readonly clock: () => Date },
): FastifyPluginAsyncZod {
  const { store, clock } = deps;
  const settingsOf = async (userId: string): Promise<CreatorMorningSettingsRead> => {
    const account = await store.account(userId);
    return { ...account.settings, nextAt: nextMorningAt(account, clock()).toISOString() };
  };
  return (app) => {
    const creator = { preValidation: deps.requireRole('creator') };

    app.get(
      '/creator-space/morning',
      { ...creator, schema: { response: { 200: CreatorMorningReadSchema } } },
      (request) =>
        inHerSpace(async () => ({ morning: await readCreatorMorning(deps, herself(request), clock()) })),
    );

    app.put(
      '/creator-space/morning/seen',
      { ...creator, schema: { body: CreatorMorningSeenBodySchema } },
      async (request, reply) => {
        const { day } = request.body;
        if (day >= calendarDayAt(clock(), deps.timeZone)) throw new MorningBriefDayInvalid();
        await inHerSpace(() => store.seen(herself(request), day));
        return reply.code(204).send();
      },
    );

    app.get(
      '/creator-space/morning/settings',
      { ...creator, schema: { response: { 200: CreatorMorningSettingsReadSchema } } },
      (request) => inHerSpace(() => settingsOf(herself(request))),
    );

    app.put(
      '/creator-space/morning/settings',
      {
        ...creator,
        schema: { body: CreatorMorningSettingsSchema, response: { 200: CreatorMorningSettingsReadSchema } },
      },
      (request) =>
        inHerSpace(async () => {
          const userId = herself(request);
          await store.saveSettings(userId, request.body);
          return settingsOf(userId);
        }),
    );

    return Promise.resolve();
  };
}
