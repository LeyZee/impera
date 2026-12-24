import {
  AnswerEverydaySubjectBodySchema,
  CreatorIdSchema,
  DomainError,
  EverydaySettingsSchema,
  EverydaySubjectIdSchema,
  EverydaySubjectSchema,
  EverydaySubjectsSchema,
  NameEverydaySubjectBodySchema,
  TeamEverydaySubjectsSchema,
  type UserRole,
} from '@impera/contracts';
import { NotACreatorAccount } from '@impera/db';
import type { preValidationAsyncHookHandler } from 'fastify';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';

import { EverydayForbidden } from '../../domain/errors';
import type { EverydaySettingsStore } from '../db/settings-store';
import type { EverydayStore } from '../db/store';

/** The composition root's `requireRole`: 401 without a session, 403 with another role; sets `request.user`. */
export type RequireRole = (...roles: UserRole[]) => preValidationAsyncHookHandler;

function signedIn(user: { readonly id: string } | null): string {
  if (user === null) throw new DomainError('session_unauthenticated', 'Connexion requise');
  return user.id;
}

async function asCreator<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error) {
    if (error instanceof NotACreatorAccount) throw new EverydayForbidden();
    throw error;
  }
}

/** Her everyday subjects (ADR 0203): hers to read and answer in her account, her team's to read with who spoke. */
export function createEverydayRoutes(
  store: Omit<EverydayStore, 'turn'>,
  settings: EverydaySettingsStore,
  requireRole: RequireRole,
  clock: () => Date,
): FastifyPluginAsyncZod {
  return (app) => {
    const creatorOnly = { preValidation: requireRole('creator') };

    app.get(
      '/creator-space/everyday-subjects',
      { ...creatorOnly, schema: { response: { 200: EverydaySubjectsSchema } } },
      (request) => asCreator(() => store.forCreator(signedIn(request.user))),
    );

    app.post(
      '/creator-space/everyday-subjects',
      {
        ...creatorOnly,
        schema: { body: NameEverydaySubjectBodySchema, response: { 200: EverydaySubjectSchema } },
      },
      (request) => asCreator(() => store.name(signedIn(request.user), request.body, clock())),
    );

    app.post(
      '/creator-space/everyday-subjects/:id/answer',
      {
        ...creatorOnly,
        schema: {
          params: z.strictObject({ id: EverydaySubjectIdSchema }),
          body: AnswerEverydaySubjectBodySchema,
          response: { 200: EverydaySubjectSchema },
        },
      },
      (request) =>
        asCreator(() => store.answer(signedIn(request.user), request.params.id, request.body.state, clock())),
    );

    app.get(
      '/creators/:creatorId/everyday-subjects',
      {
        preValidation: requireRole('owner', 'operator'),
        schema: {
          params: z.strictObject({ creatorId: CreatorIdSchema }),
          response: { 200: TeamEverydaySubjectsSchema },
        },
      },
      (request) => store.forTeam(request.params.creatorId, signedIn(request.user)),
    );

    const ownerOnly = { preValidation: requireRole('owner') };
    const ofCreator = z.strictObject({ creatorId: CreatorIdSchema });

    app.get(
      '/creators/:creatorId/everyday-settings',
      { ...ownerOnly, schema: { params: ofCreator, response: { 200: EverydaySettingsSchema } } },
      (request) => settings.read(request.params.creatorId, signedIn(request.user)),
    );

    app.put(
      '/creators/:creatorId/everyday-settings',
      {
        ...ownerOnly,
        schema: {
          params: ofCreator,
          body: EverydaySettingsSchema,
          response: { 200: EverydaySettingsSchema },
        },
      },
      (request) => settings.write(request.params.creatorId, signedIn(request.user), request.body, clock()),
    );

    return Promise.resolve();
  };
}
