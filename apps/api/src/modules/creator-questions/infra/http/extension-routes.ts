import {
  AskQuestionBodySchema,
  DomainError,
  ExtensionLinkTokenSchema,
  ExtensionQuestionGestureSchema,
  TeamQuestionSchema,
  TeamQuestionsParamsSchema,
  type CreatorId,
  type CurrentUser,
} from '@impera/contracts';
import type { FastifyRequest, RequestPayload } from 'fastify';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';

import type { TeamQuestionStore } from '../../domain/ports';
import { assertReads } from '../../domain/reader';

/** The person an extension link names, read as a session would read him; `null` for a link that names nobody. */
export type LinkUser = (token: string) => Promise<CurrentUser | null>;

class QuestionsLinkUnauthenticated extends DomainError {
  constructor() {
    super('extension_link_unauthenticated', 'Extension non reliée : relie-la depuis le CRM');
  }
}

/** Asking a person, as from the CRM. */
const ASK_LIMIT = { max: 30, timeWindow: '1 hour', skipOnError: false };
/** Copies and « Je lui ai dit », a wrong link counted (security.md § 6). Fails closed. */
const GESTURE_LIMIT = { max: 30, timeWindow: '1 minute', skipOnError: false };

const LinkHeadersSchema = z.looseObject({ 'x-extension-link': z.string().optional() });

/**
 * « Demander » from the copilot's panel (ADR 0086, amendement du 24/12): the CRM's own gestures, the same right read by
 * the same function at each of them, reached with the person's extension link instead of the dashboard's cookie.
 * Nothing is read here, and nothing goes to the platform.
 */
export function createExtensionQuestionRoutes(
  team: Pick<TeamQuestionStore, 'ask' | 'withdraw' | 'said' | 'used'>,
  linkUser: LinkUser,
  clock: () => Date,
): FastifyPluginAsyncZod {
  return (app) => {
    const linked = new WeakMap<FastifyRequest, CurrentUser>();
    const door = (rateLimit: typeof ASK_LIMIT) => ({
      // Its secret is in a header: nothing below `warn` is logged, and the extension has its own origin.
      logLevel: 'warn' as const,
      config: { originCheck: false, rateLimit },
      preParsing: async (request: FastifyRequest, _reply: unknown, payload: RequestPayload) => {
        const token = ExtensionLinkTokenSchema.safeParse(request.headers['x-extension-link']);
        const user = token.success ? await linkUser(token.data) : null;
        // The agency's door only, as the CRM's (`owner`, `operator`).
        if (user === null || (user.role !== 'owner' && user.role !== 'operator'))
          throw new QuestionsLinkUnauthenticated();
        linked.set(request, user);
        return payload;
      },
    });
    const readerOf = (request: FastifyRequest, creatorId: CreatorId): string => {
      const user = linked.get(request);
      if (user === undefined) throw new QuestionsLinkUnauthenticated();
      assertReads(user, creatorId);
      return user.id;
    };

    app.post(
      '/creators/:creatorId/questions/extension',
      {
        ...door(ASK_LIMIT),
        schema: {
          headers: LinkHeadersSchema,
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
      '/creators/:creatorId/questions/extension/gestures',
      {
        ...door(GESTURE_LIMIT),
        schema: {
          headers: LinkHeadersSchema,
          params: TeamQuestionsParamsSchema,
          body: ExtensionQuestionGestureSchema,
        },
      },
      async (request, reply) => {
        const { creatorId } = request.params;
        const userId = readerOf(request, creatorId);
        const { body } = request;
        if (body.kind === 'withdraw') await team.withdraw(creatorId, userId, body.id, clock());
        else if (body.kind === 'said')
          await team.said(creatorId, userId, body.id, body.conversationId, clock());
        else await team.used(creatorId, userId, body.id, body.copyId);
        return reply.code(204).send();
      },
    );
    return Promise.resolve();
  };
}
