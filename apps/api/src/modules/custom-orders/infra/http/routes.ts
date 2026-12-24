import {
  AdvanceCustomOrderBodySchema,
  AgreeCamTimeBodySchema,
  CamOutcomeBodySchema,
  CreatorCustomOrderSchema,
  CreatorCustomOrdersSchema,
  CreatorIdSchema,
  CustomOrderIdSchema,
  CustomOrderListQuerySchema,
  CustomOrderListSchema,
  CustomOrderViewSchema,
  DecideCustomOrderBodySchema,
  CustomPriceGridViewSchema,
  DomainError,
  SaveCustomPriceGridBodySchema,
  TicketInfoAskBodySchema,
  TicketSlotsQuerySchema,
  TicketSlotsSchema,
  UserIdSchema,
  type CamTimeRefusal,
  type CustomOrderErrorCode,
  type CustomPriceErrorCode,
  type UserRole,
} from '@impera/contracts';
import { NotACreatorAccount } from '@impera/db';
import type { FastifyRequest, preValidationAsyncHookHandler } from 'fastify';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';

import type { CustomPriceActor, CustomPriceGridStore } from '../../domain/ports';
import type { CustomOrderAgencyStore, CustomOrderMove } from '../db/agency-store';
import type { CreatorOrderStore } from '../db/creator-store';

/** The composition root's `requireRole`: 401 without a session, 403 with another role; sets `request.user`. */
export type RequireRole = (...roles: UserRole[]) => preValidationAsyncHookHandler;

class CustomPricesCreatorNotFound extends DomainError {
  constructor() {
    super('custom_prices_creator_not_found' satisfies CustomPriceErrorCode, 'Créatrice introuvable');
  }
}

class CustomPricesVersionConflict extends DomainError {
  constructor(current: number) {
    super(
      'custom_prices_version_conflict' satisfies CustomPriceErrorCode,
      'La grille a été enregistrée ailleurs entre-temps : recharge-la avant de la changer',
      { details: { current } },
    );
  }
}

class CustomOrderNotFound extends DomainError {
  constructor() {
    super('custom_order_not_found' satisfies CustomOrderErrorCode, 'Commande introuvable');
  }
}

class CustomOrderMoveConflict extends DomainError {
  constructor(state: string) {
    super(
      'custom_order_move_conflict' satisfies CustomOrderErrorCode,
      'Cette commande a déjà changé d’état : recharge la liste',
      { details: { state } },
    );
  }
}

const CAM_TIME_REFUSED: Readonly<Record<CamTimeRefusal, string>> = {
  past: 'Cette heure est déjà passée',
  taken: 'Une autre de ses cams est déjà à cette heure',
  away: 'Elle est absente ce jour-là',
  paused: 'Cette cam est en pause : plus personne n’écrit à ce fan',
  minutes_unknown: 'La durée de cette cam n’est pas connue',
};

class CustomOrderCamTimeConflict extends DomainError {
  constructor(why: CamTimeRefusal) {
    super(
      'custom_order_cam_time_conflict' satisfies CustomOrderErrorCode,
      `${CAM_TIME_REFUSED[why]} : rien n’a été enregistré`,
      { details: { why } },
    );
  }
}

/** The order after a move, or the refusal said plainly. */
function movedOrThrow(result: CustomOrderMove | null) {
  if (result === null || result.kind === 'not_found') throw new CustomOrderNotFound();
  if (result.kind === 'refused') throw new CustomOrderMoveConflict(result.state);
  if (result.kind === 'cam_refused') throw new CustomOrderCamTimeConflict(result.why);
  return result.order;
}

function actorOf(request: FastifyRequest): CustomPriceActor {
  if (request.user === null) throw new DomainError('session_unauthenticated', 'Connexion requise');
  return { userId: UserIdSchema.parse(request.user.id), ip: request.ip };
}

const CreatorParams = z.object({ creatorId: CreatorIdSchema });

/**
 * `/v1/creators/:creatorId/custom-prices` (ADR 0159 § C), the owner's alone: `GET` her grid in force, `PUT` a new
 * version of it on the one the screen read.
 */
export function createCustomPriceRoutes(
  store: CustomPriceGridStore,
  requireRole: RequireRole,
): FastifyPluginAsyncZod {
  return (app) => {
    const owner = { preValidation: requireRole('owner') };

    app.get(
      '/creators/:creatorId/custom-prices',
      { ...owner, schema: { params: CreatorParams, response: { 200: CustomPriceGridViewSchema } } },
      async (request) => {
        const view = await store.read(request.params.creatorId, actorOf(request));
        if (view === null) throw new CustomPricesCreatorNotFound();
        return view;
      },
    );

    app.put(
      '/creators/:creatorId/custom-prices',
      {
        ...owner,
        schema: {
          params: CreatorParams,
          body: SaveCustomPriceGridBodySchema,
          response: { 200: CustomPriceGridViewSchema },
        },
      },
      async (request) => {
        const saved = await store.save(
          request.params.creatorId,
          request.body.baseVersion,
          request.body.grid,
          actorOf(request),
        );
        if (saved === null) throw new CustomPricesCreatorNotFound();
        if (saved.kind === 'conflict') throw new CustomPricesVersionConflict(saved.current);
        return saved.view;
      },
    );
    return Promise.resolve();
  };
}

const OrderParams = z.object({ creatorId: CreatorIdSchema, orderId: CustomOrderIdSchema });

/**
 * `/v1/creators/:creatorId/custom-orders` (ADR 0159 § A.3): `GET` her orders (the owner, or an active manager who
 * follows her), `POST …/:orderId/decision` her answer (yes at a price, or no) and `POST …/:orderId/advance` the next
 * step (deposit received, delivered, cancelled) and `POST …/:orderId/undo-deposit` a deposit the code read on his tip, the
 * owner's alone. A refusal reads the same for an order of another
 * creator and for none.
 */
export function createCustomOrderRoutes(
  store: CustomOrderAgencyStore,
  requireRole: RequireRole,
): FastifyPluginAsyncZod {
  return (app) => {
    app.get(
      '/creators/:creatorId/custom-orders',
      {
        preValidation: requireRole('owner', 'operator'),
        schema: {
          params: CreatorParams,
          querystring: CustomOrderListQuerySchema,
          response: { 200: CustomOrderListSchema },
        },
      },
      async (request) => {
        const orders = await store.list(request.params.creatorId, request.query.scope, actorOf(request));
        if (orders === null) throw new CustomPricesCreatorNotFound();
        return { orders };
      },
    );

    app.post(
      '/creators/:creatorId/custom-orders/:orderId/decision',
      {
        preValidation: requireRole('owner'),
        schema: {
          params: OrderParams,
          body: DecideCustomOrderBodySchema,
          response: { 200: CustomOrderViewSchema },
        },
      },
      async (request) =>
        movedOrThrow(
          await store.decide(
            request.params.creatorId,
            request.params.orderId,
            request.body,
            actorOf(request),
          ),
        ),
    );

    app.post(
      '/creators/:creatorId/custom-orders/:orderId/advance',
      {
        preValidation: requireRole('owner'),
        schema: {
          params: OrderParams,
          body: AdvanceCustomOrderBodySchema,
          response: { 200: CustomOrderViewSchema },
        },
      },
      async (request) =>
        movedOrThrow(
          await store.advance(
            request.params.creatorId,
            request.params.orderId,
            request.body,
            actorOf(request),
          ),
        ),
    );

    // « Heure convenue » (Charles 23/12/2026): the hour agreed for a paid cam, where the code placed none, or moved.
    app.post(
      '/creators/:creatorId/custom-orders/:orderId/cam-time',
      {
        preValidation: requireRole('owner'),
        schema: {
          params: OrderParams,
          body: AgreeCamTimeBodySchema,
          response: { 200: CustomOrderViewSchema },
        },
      },
      async (request) =>
        movedOrThrow(
          await store.agreeCamTime(
            request.params.creatorId,
            request.params.orderId,
            request.body,
            actorOf(request),
          ),
        ),
    );

    // « Ce n'était pas ça » (ADR 0159 § 5, Charles 06/12/2026): a deposit the code read on his tip, set back to « Elle
    // accepte », its cam's slot freed. A deposit a person entered is never undone here.
    app.post(
      '/creators/:creatorId/custom-orders/:orderId/undo-deposit',
      {
        preValidation: requireRole('owner'),
        schema: { params: OrderParams, response: { 200: CustomOrderViewSchema } },
      },
      async (request) =>
        movedOrThrow(
          await store.undoDeposit(request.params.creatorId, request.params.orderId, actorOf(request)),
        ),
    );
    return Promise.resolve();
  };
}

/** A `creator` session whose account is not linked to exactly one creator (the base forbids it): refused. */
class CreatorAccountForbidden extends DomainError {
  constructor() {
    super('creator_forbidden', 'Ce compte n’est lié à aucune créatrice');
  }
}

async function asCreator<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error) {
    if (error instanceof NotACreatorAccount) throw new CreatorAccountForbidden();
    throw error;
  }
}

const HerOrderParams = z.object({ orderId: CustomOrderIdSchema });

/**
 * `/v1/creator-space/custom-orders` (maquette « Commandes de fans », Charles 06/12/2026): her own orders in her app,
 * and her answer to one (yes at a price, or no). Her creator is read in her account, never from the request.
 */
export function createCreatorOrderRoutes(
  store: CreatorOrderStore,
  requireRole: RequireRole,
  clock: () => Date = () => new Date(),
): FastifyPluginAsyncZod {
  return (app) => {
    const creatorOnly = { preValidation: requireRole('creator') };
    app.get(
      '/creator-space/custom-orders',
      { ...creatorOnly, schema: { response: { 200: CreatorCustomOrdersSchema } } },
      async (request) => ({
        orders: await asCreator(() => store.list(actorOf(request).userId, clock())),
      }),
    );

    app.post(
      '/creator-space/custom-orders/:orderId/decision',
      {
        ...creatorOnly,
        schema: {
          params: HerOrderParams,
          body: DecideCustomOrderBodySchema,
          response: { 200: CreatorCustomOrderSchema },
        },
      },
      async (request) => {
        const actor = actorOf(request);
        const { move, order } = await asCreator(() =>
          store.decide(actor.userId, actor.ip, request.params.orderId, request.body, clock()),
        );
        movedOrThrow(move);
        if (order === null) throw new CustomOrderNotFound();
        return order;
      },
    );

    // « Il me manque une info » (ADR 0208): one thing asked to whoever has the fan, before she answers a ticket.
    app.post(
      '/creator-space/custom-orders/:orderId/info',
      { ...creatorOnly, schema: { params: HerOrderParams, body: TicketInfoAskBodySchema } },
      async (request, reply) => {
        const { userId } = actorOf(request);
        await asCreator(() => store.askInfo(userId, request.params.orderId, request.body.question, clock()));
        return reply.code(204).send();
      },
    );

    // « Une autre heure »: where a cam of these minutes fits in her own dispos.
    app.get(
      '/creator-space/custom-orders/slots',
      {
        ...creatorOnly,
        schema: { querystring: TicketSlotsQuerySchema, response: { 200: TicketSlotsSchema } },
      },
      (request) => asCreator(() => store.slots(actorOf(request).userId, request.query.minutes, clock())),
    );

    // « Le soir de la cam »: once her paid cam has started, « C'est fait » or « Il n'est pas venu ».
    app.post(
      '/creator-space/custom-orders/:orderId/cam-outcome',
      {
        ...creatorOnly,
        schema: {
          params: HerOrderParams,
          body: CamOutcomeBodySchema,
          response: { 200: CreatorCustomOrderSchema },
        },
      },
      async (request) => {
        const actor = actorOf(request);
        const { move, order } = await asCreator(() =>
          store.camOutcome(actor.userId, actor.ip, request.params.orderId, request.body, clock()),
        );
        movedOrThrow(move);
        if (order === null) throw new CustomOrderNotFound();
        return order;
      },
    );

    // « J'ai un empêchement »: a paid cam still to come, its hour freed and the agency told.
    app.post(
      '/creator-space/custom-orders/:orderId/away',
      {
        ...creatorOnly,
        schema: { params: HerOrderParams, response: { 200: CreatorCustomOrderSchema } },
      },
      async (request) => {
        const actor = actorOf(request);
        const { move, order } = await asCreator(() =>
          store.away(actor.userId, actor.ip, request.params.orderId, clock()),
        );
        movedOrThrow(move);
        if (order === null) throw new CustomOrderNotFound();
        return order;
      },
    );

    // « Je n'y arriverai pas à temps »: a made order of hers to do, told to the agency once.
    app.post(
      '/creator-space/custom-orders/:orderId/late',
      {
        ...creatorOnly,
        schema: { params: HerOrderParams, response: { 200: CreatorCustomOrderSchema } },
      },
      async (request) => {
        const actor = actorOf(request);
        const { move, order } = await asCreator(() =>
          store.late(actor.userId, actor.ip, request.params.orderId, clock()),
        );
        movedOrThrow(move);
        if (order === null) throw new CustomOrderNotFound();
        return order;
      },
    );
    return Promise.resolve();
  };
}
