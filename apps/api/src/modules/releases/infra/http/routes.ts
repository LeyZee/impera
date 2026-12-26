import {
  ApproveReleaseBodySchema,
  DomainError,
  EditReleaseBodySchema,
  EditReleasePartBodySchema,
  HerReleasePartParamsSchema,
  HerReleaseSchema,
  HerReleasesSchema,
  HerWordsBodySchema,
  ReleaseDaysListSchema,
  ReleaseParamsSchema,
  ReleasePartParamsSchema,
  ReleaseSchema,
  ReleaseSettingsParamsSchema,
  ReleaseSettingsSchema,
  ReleasesSchema,
  SayReleasePartBodySchema,
  type ReleaseDays,
  type UserRole,
} from '@impera/contracts';
import { NotACreatorAccount } from '@impera/db';
import type { FastifyRequest, preValidationAsyncHookHandler } from 'fastify';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';

import type {
  AgencyReleases,
  HerReleasesStore,
  ReleaseActor,
  ReleaseSettingsStore,
} from '../../domain/ports';

/** The composition root's `requireRole`: 401 without a session, 403 with another role; sets `request.user`. */
export type RequireRole = (...roles: UserRole[]) => preValidationAsyncHookHandler;

export interface ReleaseRoutesDeps {
  readonly agency: AgencyReleases;
  readonly hers: HerReleasesStore;
  readonly settings: Pick<ReleaseSettingsStore, 'write'>;
  /** Her days as the screens read them, for each creator in this person's reach. */
  readonly days: (actor: ReleaseActor, now: Date) => Promise<ReleaseDays[]>;
  readonly requireRole: RequireRole;
  readonly clock: () => Date;
}

/** A `creator` session whose account is not linked to exactly one creator (the base forbids it): refused. */
class CreatorAccountForbidden extends DomainError {
  constructor() {
    super('creator_forbidden', 'Ce compte n’est lié à aucune créatrice');
  }
}

function actorOf(request: FastifyRequest): ReleaseActor {
  if (request.user === null) throw new DomainError('session_unauthenticated', 'Connexion requise');
  return { userId: request.user.id, ip: request.ip };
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
 * Her releases (ADR 0205). The agency's: `/v1/releases` over the creators in reach, then each gesture under the
 * creator. Hers: `/v1/creator-space/releases`. The stores read each person's right again in the base. Nothing here
 * sends anything to Reveal.
 */
export function createReleaseRoutes(deps: ReleaseRoutesDeps): FastifyPluginAsyncZod {
  const { agency, hers, settings, days, clock } = deps;
  return (app) => {
    // A chatter and a manager share the `operator` role: the store tells them apart.
    const agencyOnly = { preValidation: deps.requireRole('owner', 'operator') };
    const creatorOnly = { preValidation: deps.requireRole('creator') };

    app.get(
      '/releases',
      { ...agencyOnly, schema: { response: { 200: ReleasesSchema } } },
      async (request) => ({
        releases: await agency.list(actorOf(request), clock()),
      }),
    );

    app.post(
      '/creators/:creatorId/releases/:id/approve',
      {
        ...agencyOnly,
        schema: {
          params: ReleaseParamsSchema,
          body: ApproveReleaseBodySchema,
          response: { 200: ReleaseSchema },
        },
      },
      (request) =>
        agency.approve(
          actorOf(request),
          request.params.creatorId,
          request.params.id,
          request.body.parts,
          clock(),
        ),
    );

    app.patch(
      '/creators/:creatorId/releases/:id',
      {
        ...agencyOnly,
        schema: {
          params: ReleaseParamsSchema,
          body: EditReleaseBodySchema,
          response: { 200: ReleaseSchema },
        },
      },
      (request) =>
        agency.editContext(
          actorOf(request),
          request.params.creatorId,
          request.params.id,
          request.body.context,
          clock(),
        ),
    );

    app.patch(
      '/creators/:creatorId/releases/:id/parts/:part',
      {
        ...agencyOnly,
        schema: {
          params: ReleasePartParamsSchema,
          body: EditReleasePartBodySchema,
          response: { 200: ReleaseSchema },
        },
      },
      (request) =>
        agency.editPart(
          actorOf(request),
          request.params.creatorId,
          request.params.id,
          request.params.part,
          request.body,
          clock(),
        ),
    );

    app.post(
      '/creators/:creatorId/releases/:id/parts/:part/say',
      {
        ...agencyOnly,
        schema: {
          params: ReleasePartParamsSchema,
          body: SayReleasePartBodySchema,
          response: { 200: ReleaseSchema },
        },
      },
      (request) =>
        agency.say(
          actorOf(request),
          request.params.creatorId,
          request.params.id,
          request.params.part,
          request.body.said,
          clock(),
        ),
    );

    // When Impera prepares them (§ 7): the owner enters it, her manager reads it.
    app.get(
      '/release-days',
      { ...agencyOnly, schema: { response: { 200: ReleaseDaysListSchema } } },
      async (request) => ({ creators: await days(actorOf(request), clock()) }),
    );

    app.put(
      '/creators/:creatorId/release-settings',
      {
        preValidation: deps.requireRole('owner'),
        schema: {
          params: ReleaseSettingsParamsSchema,
          body: ReleaseSettingsSchema,
          response: { 200: ReleaseSettingsSchema },
        },
      },
      (request) => settings.write(actorOf(request), request.params.creatorId, request.body),
    );

    app.get(
      '/creator-space/releases',
      { ...creatorOnly, schema: { response: { 200: HerReleasesSchema } } },
      async (request) => ({
        releases: await asCreator(() => hers.list(actorOf(request).userId, clock())),
      }),
    );

    app.post(
      '/creator-space/releases/:id/parts/:part/withdraw',
      {
        ...creatorOnly,
        schema: { params: HerReleasePartParamsSchema, response: { 200: HerReleaseSchema } },
      },
      (request) =>
        asCreator(() => hers.withdraw(actorOf(request), request.params.id, request.params.part, clock())),
    );

    app.post(
      '/creator-space/releases/:id/parts/:part/words',
      {
        ...creatorOnly,
        schema: {
          params: HerReleasePartParamsSchema,
          body: HerWordsBodySchema,
          response: { 200: HerReleaseSchema },
        },
      },
      (request) =>
        asCreator(() =>
          hers.propose(actorOf(request), request.params.id, request.params.part, request.body.text, clock()),
        ),
    );

    return Promise.resolve();
  };
}
