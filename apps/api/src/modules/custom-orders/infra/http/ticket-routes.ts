import {
  DomainError,
  MyTicketsSchema,
  SendTicketBodySchema,
  TeamTicketParamsSchema,
  TeamTicketSchema,
  TeamTicketsParamsSchema,
  TeamTicketsQuerySchema,
  TeamTicketsSchema,
  TicketHourBodySchema,
  TicketInfoAnswerBodySchema,
  TicketQuoteQuerySchema,
  TicketQuoteSchema,
  TicketSlotsQuerySchema,
  TicketSlotsSchema,
  UserIdSchema,
  type CreatorId,
} from '@impera/contracts';
import type { FastifyRequest } from 'fastify';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';

import type { CustomPriceActor } from '../../domain/ports';
import { assertAsksForFan } from '../../domain/ticket-errors';
import type { TicketStore } from '../db/ticket-store';

import type { RequireRole } from './routes';

/** Asking a person for something to make: far beyond a shift, and a replay counts too. */
const SEND_LIMIT = { max: 30, timeWindow: '1 hour', skipOnError: false };

/** Whoever reads her chatter sheet, checked at every gesture: a shift that ends closes it. */
function askerOf(request: FastifyRequest, creatorId: CreatorId): CustomPriceActor {
  if (request.user === null) throw new DomainError('session_unauthenticated', 'Connexion requise');
  assertAsksForFan(request.user, creatorId);
  return { userId: UserIdSchema.parse(request.user.id), ip: request.ip };
}

/**
 * « Pour lui seul » (ADR 0211), her team's: `/v1/creators/:creatorId/tickets`. The price her grid gives leaves alone,
 * never the grid; her free hours leave without what keeps her busy.
 */
export function createTicketRoutes(
  store: TicketStore,
  requireRole: RequireRole,
  clock: () => Date,
): FastifyPluginAsyncZod {
  return (app) => {
    const team = { preValidation: requireRole('owner', 'operator') };

    app.get(
      '/creators/:creatorId/tickets',
      {
        ...team,
        schema: {
          params: TeamTicketsParamsSchema,
          querystring: TeamTicketsQuerySchema,
          response: { 200: TeamTicketsSchema },
        },
      },
      (request) => {
        const { creatorId } = request.params;
        const { userId } = askerOf(request, creatorId);
        return store.read(creatorId, userId, request.query.conversationId, clock());
      },
    );

    app.get(
      '/creators/:creatorId/tickets/mine',
      { ...team, schema: { params: TeamTicketsParamsSchema, response: { 200: MyTicketsSchema } } },
      (request) => {
        const { creatorId } = request.params;
        const { userId } = askerOf(request, creatorId);
        return store.mine(creatorId, userId, clock());
      },
    );

    app.get(
      '/creators/:creatorId/tickets/slots',
      {
        ...team,
        schema: {
          params: TeamTicketsParamsSchema,
          querystring: TicketSlotsQuerySchema,
          response: { 200: TicketSlotsSchema },
        },
      },
      (request) => {
        const { creatorId } = request.params;
        askerOf(request, creatorId);
        return store.slots(creatorId, request.query.minutes, clock());
      },
    );

    app.get(
      '/creators/:creatorId/tickets/quote',
      {
        ...team,
        schema: {
          params: TeamTicketsParamsSchema,
          querystring: TicketQuoteQuerySchema,
          response: { 200: TicketQuoteSchema },
        },
      },
      (request) => {
        const { creatorId } = request.params;
        askerOf(request, creatorId);
        return store.quote(creatorId, request.query);
      },
    );

    app.post(
      '/creators/:creatorId/tickets',
      {
        ...team,
        config: { rateLimit: SEND_LIMIT },
        schema: {
          params: TeamTicketsParamsSchema,
          body: SendTicketBodySchema,
          response: { 200: TeamTicketSchema },
        },
      },
      (request) => {
        const { creatorId } = request.params;
        return store.send(creatorId, askerOf(request, creatorId), request.body, clock());
      },
    );

    app.post(
      '/creators/:creatorId/tickets/:orderId/info',
      {
        ...team,
        schema: {
          params: TeamTicketParamsSchema,
          body: TicketInfoAnswerBodySchema,
          response: { 200: TeamTicketSchema },
        },
      },
      (request) => {
        const { creatorId, orderId } = request.params;
        const { userId } = askerOf(request, creatorId);
        return store.inform(creatorId, userId, orderId, request.body.answer, clock());
      },
    );

    app.post(
      '/creators/:creatorId/tickets/:orderId/hour',
      {
        ...team,
        schema: {
          params: TeamTicketParamsSchema,
          body: TicketHourBodySchema,
          response: { 200: TeamTicketSchema },
        },
      },
      (request) => {
        const { creatorId, orderId } = request.params;
        return store.rebook(creatorId, askerOf(request, creatorId), orderId, request.body.startsAt, clock());
      },
    );

    app.post(
      '/creators/:creatorId/tickets/:orderId/withdraw',
      { ...team, schema: { params: TeamTicketParamsSchema } },
      async (request, reply) => {
        const { creatorId, orderId } = request.params;
        await store.withdraw(creatorId, askerOf(request, creatorId), orderId, clock());
        return reply.code(204).send();
      },
    );

    return Promise.resolve();
  };
}
