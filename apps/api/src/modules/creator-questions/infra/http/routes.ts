import {
  AgencyQuestionsListSchema,
  AnswerForHerBodySchema,
  AnswerQuestionBodySchema,
  AskQuestionBodySchema,
  CreatorIdSchema,
  DomainError,
  HerQuestionParamsSchema,
  HerQuestionsSchema,
  MyQuestionsSchema,
  QuestionMomentsBodySchema,
  QuestionSettingsBodySchema,
  SaidQuestionBodySchema,
  SayBodySchema,
  SettleQuestionBodySchema,
  TeamQuestionParamsSchema,
  TeamQuestionSchema,
  TeamQuestionsParamsSchema,
  TeamQuestionsQuerySchema,
  TeamQuestionsSchema,
  UsedQuestionBodySchema,
  type AgencyQuestions,
  type CreatorId,
  type UserRole,
} from '@impera/contracts';
import { NotACreatorAccount } from '@impera/db';
import type { FastifyRequest, preValidationAsyncHookHandler } from 'fastify';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';

import { CreatorAccountForbidden } from '../../domain/errors';
import type { Actor, AgencyQuestionStore, HerQuestionStore, TeamQuestionStore } from '../../domain/ports';
import { assertReads } from '../../domain/reader';

/** The composition root's `requireRole`: 401 without a session, 403 with another role; sets `request.user`. */
export type RequireRole = (...roles: UserRole[]) => preValidationAsyncHookHandler;

export interface QuestionRoutesDeps {
  readonly team: TeamQuestionStore;
  readonly hers: HerQuestionStore;
  readonly agency: AgencyQuestionStore;
  readonly requireRole: RequireRole;
  readonly allCreatorIds: () => Promise<readonly CreatorId[]>;
  readonly clock: () => Date;
}

/** Asking a person: thirty an hour is far beyond a shift, and a replay counts too. */
const ASK_LIMIT = { max: 30, timeWindow: '1 hour', skipOnError: false };

function actorOf(request: FastifyRequest): Actor {
  if (request.user === null) throw new DomainError('session_unauthenticated', 'Connexion requise');
  return { userId: request.user.id, ip: request.ip };
}

/** Whoever reads her chatter sheet, checked at every gesture: a shift that ends closes it. */
function readerOf(request: FastifyRequest, creatorId: CreatorId): string {
  if (request.user === null) throw new DomainError('session_unauthenticated', 'Connexion requise');
  assertReads(request.user, creatorId);
  return request.user.id;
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
 * « Demander à la modèle » (ADR 0210): her team under `/v1/creators/:creatorId/questions`, hers under
 * `/v1/creator-space/questions`, the agency's eye under `/v1/creator-questions/agency`.
 */
export function createQuestionRoutes(deps: QuestionRoutesDeps): FastifyPluginAsyncZod {
  const { team, hers, agency, clock } = deps;
  return (app) => {
    const teamOnly = { preValidation: deps.requireRole('owner', 'operator') };
    const ownerOnly = { preValidation: deps.requireRole('owner') };
    const creatorOnly = { preValidation: deps.requireRole('creator') };

    app.get(
      '/creators/:creatorId/questions',
      {
        ...teamOnly,
        schema: {
          params: TeamQuestionsParamsSchema,
          querystring: TeamQuestionsQuerySchema,
          response: { 200: TeamQuestionsSchema },
        },
      },
      (request) => {
        const { creatorId } = request.params;
        return team.read(
          creatorId,
          readerOf(request, creatorId),
          request.query.conversationId ?? null,
          clock(),
        );
      },
    );

    app.get(
      '/creator-questions/mine',
      { ...teamOnly, schema: { response: { 200: MyQuestionsSchema } } },
      async (request) => {
        const { userId } = actorOf(request);
        const open = [...(request.user?.creatorIds ?? []), ...(request.user?.shiftCreatorIds ?? [])];
        const all = new Set([...open, ...(request.user?.routedCreatorIds ?? [])]);
        const creators = [];
        for (const id of all)
          creators.push(await team.mine(CreatorIdSchema.parse(id), userId, open.includes(id), clock()));
        return { creators };
      },
    );

    app.post(
      '/creators/:creatorId/questions',
      {
        ...teamOnly,
        config: { rateLimit: ASK_LIMIT },
        schema: {
          params: TeamQuestionsParamsSchema,
          body: AskQuestionBodySchema,
          response: { 200: TeamQuestionSchema },
        },
      },
      (request) => {
        const { creatorId } = request.params;
        return team.ask(creatorId, readerOf(request, creatorId), request.body, clock());
      },
    );

    app.post(
      '/creators/:creatorId/questions/:id/withdraw',
      { ...teamOnly, schema: { params: TeamQuestionParamsSchema } },
      async (request, reply) => {
        const { creatorId, id } = request.params;
        await team.withdraw(creatorId, readerOf(request, creatorId), id, clock());
        return reply.code(204).send();
      },
    );

    app.post(
      '/creators/:creatorId/questions/:id/said',
      { ...teamOnly, schema: { params: TeamQuestionParamsSchema, body: SaidQuestionBodySchema } },
      async (request, reply) => {
        const { creatorId, id } = request.params;
        await team.said(creatorId, readerOf(request, creatorId), id, request.body.conversationId, clock());
        return reply.code(204).send();
      },
    );

    app.post(
      '/creators/:creatorId/questions/:id/used',
      { ...teamOnly, schema: { params: TeamQuestionParamsSchema, body: UsedQuestionBodySchema } },
      async (request, reply) => {
        const { creatorId, id } = request.params;
        await team.used(creatorId, readerOf(request, creatorId), id, request.body.id);
        return reply.code(204).send();
      },
    );

    app.put(
      '/creators/:creatorId/questions/settings',
      { ...ownerOnly, schema: { params: TeamQuestionsParamsSchema, body: QuestionSettingsBodySchema } },
      async (request, reply) => {
        await agency.setSettings(request.params.creatorId, actorOf(request), request.body, clock());
        return reply.code(204).send();
      },
    );

    app.post(
      '/creators/:creatorId/questions/:id/settle',
      { ...ownerOnly, schema: { params: TeamQuestionParamsSchema, body: SettleQuestionBodySchema } },
      async (request, reply) => {
        const { creatorId, id } = request.params;
        await agency.settle(creatorId, actorOf(request), id, request.body.keep, clock());
        return reply.code(204).send();
      },
    );

    app.post(
      '/creators/:creatorId/questions/:id/answer',
      { ...ownerOnly, schema: { params: TeamQuestionParamsSchema, body: AnswerForHerBodySchema } },
      async (request, reply) => {
        const { creatorId, id } = request.params;
        await agency.answerFor(creatorId, actorOf(request), id, request.body, clock());
        return reply.code(204).send();
      },
    );

    app.get(
      '/creator-questions/agency',
      { ...teamOnly, schema: { response: { 200: AgencyQuestionsListSchema } } },
      async (request) => {
        const { userId } = actorOf(request);
        // One tenant transaction per creator (RLS), one after the other: a chatter is refused at the first.
        const creators: AgencyQuestions[] = [];
        for (const creatorId of await deps.allCreatorIds()) {
          const one = await agency.read(creatorId, userId, clock());
          if (one !== null) creators.push(one);
        }
        return { creators };
      },
    );

    app.get(
      '/creator-space/questions',
      { ...creatorOnly, schema: { response: { 200: HerQuestionsSchema } } },
      (request) => asCreator(() => hers.read(actorOf(request).userId, clock())),
    );

    app.post(
      '/creator-space/questions',
      { ...creatorOnly, schema: { body: SayBodySchema } },
      async (request, reply) => {
        await asCreator(() => hers.say(actorOf(request).userId, request.body, clock()));
        return reply.code(204).send();
      },
    );

    app.put(
      '/creator-space/questions/moments',
      { ...creatorOnly, schema: { body: QuestionMomentsBodySchema } },
      async (request, reply) => {
        await asCreator(() => hers.setMoments(actorOf(request).userId, request.body.moments, clock()));
        return reply.code(204).send();
      },
    );

    app.post(
      '/creator-space/questions/:id/answer',
      { ...creatorOnly, schema: { params: HerQuestionParamsSchema, body: AnswerQuestionBodySchema } },
      async (request, reply) => {
        await asCreator(() => hers.answer(actorOf(request).userId, request.params.id, request.body, clock()));
        return reply.code(204).send();
      },
    );

    app.post(
      '/creator-space/questions/:id/refuse',
      { ...creatorOnly, schema: { params: HerQuestionParamsSchema } },
      async (request, reply) => {
        await asCreator(() => hers.refuse(actorOf(request).userId, request.params.id, clock()));
        return reply.code(204).send();
      },
    );

    app.post(
      '/creator-space/questions/:id/reopen',
      { ...creatorOnly, schema: { params: HerQuestionParamsSchema } },
      async (request, reply) => {
        await asCreator(() => hers.reopen(actorOf(request).userId, request.params.id, clock()));
        return reply.code(204).send();
      },
    );

    app.post(
      '/creator-space/questions/:id/later',
      { ...creatorOnly, schema: { params: HerQuestionParamsSchema } },
      async (request, reply) => {
        await asCreator(() => hers.later(actorOf(request).userId, request.params.id, clock()));
        return reply.code(204).send();
      },
    );

    return Promise.resolve();
  };
}
