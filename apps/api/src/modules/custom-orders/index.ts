/** Public entry point of the `custom-orders` module (ADR 0159). Other modules import this file only. */
import type { CreatorId, CustomOrderId, CustomPriceGrid, FanId, JobPayload } from '@impera/contracts';
import { withTenant, type Database } from '@impera/db';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';

/** @public The agent's turn on a custom request (ADR 0159 § A.1–A.2 bis); wired by the agent module. */
export { customOrderTurn } from './domain/turn';
/** @public What the agent's turn hands in and gets back. */
export type {
  CustomOrderCard,
  CustomOrderEvent,
  CustomOrderGuard,
  CustomOrderStop,
  CustomOrderTurn,
  CustomOrderTurnInput,
} from './domain/turn';
import { camDelaysOf, camSlotOf, type CamSlot } from './domain/cam';
import {
  agreedHour,
  bookedCams,
  bookedCamsBetween,
  createDrizzleCustomOrderAgencyStore,
  type CamAgenda,
  type OrderDrops,
} from './infra/db/agency-store';
import { createCreatorOrderStore, isMadeToDo } from './infra/db/creator-store';
import { readDeposit, type DepositOutcome } from './infra/db/deposit';
import { createCustomPriceGridReader, createDrizzleCustomPriceGridStore } from './infra/db/grid-store';
import {
  agreedCamOf,
  createDrizzleCustomOrderStore,
  type AgreedCam,
  type CustomOrderStore,
} from './infra/db/order-store';
import { createTicketStore, ticketsWaiting, type RingHer } from './infra/db/ticket-store';
import { createUnansweredCheck } from './infra/db/unanswered';
import {
  createCreatorOrderRoutes,
  createCustomOrderRoutes,
  createCustomPriceRoutes,
  type RequireRole,
} from './infra/http/routes';
import { createTicketRoutes } from './infra/http/ticket-routes';

/** @public What one tip of his did to his orders, for the job's log. */
export type { DepositOutcome } from './infra/db/deposit';
/** @public What answers an order, for whoever keeps her drops. */
export type { OrderDrops } from './infra/db/agency-store';
/** @public A cam's slot as the code proposes it. */
export type { CamSlot } from './domain/cam';
/** @public His orders for the agent's turn: read and written in the turn's own transaction, under her RLS. */
export type { AgreedCam, CustomOrderRecord, CustomOrderStore, PaidCam } from './infra/db/order-store';

export interface CustomOrdersModule {
  readonly name: 'custom-orders';
  /** Mounted under `/v1`: `/creators/:creatorId/custom-prices` (the owner's alone) and `…/custom-orders`. */
  readonly routes: FastifyPluginAsyncZod;
  /** Her grid in force for the agent's turn, read as the service role; null when never saved. */
  readonly gridOf: (creatorId: CreatorId) => Promise<CustomPriceGrid | null>;
  /** His open order and what the turn decided about it (ADR 0159 § A), in the turn's transaction. */
  readonly orders: CustomOrderStore;
  /**
   * His cam she said yes to and the slot it would take now in her dispos cam (ADR 0159 § 5): soon (« tout de suite »)
   * or later, or `slot` null when none has room. Null when she has not said yes to a cam of his: no hour ever goes to
   * him before her yes. Read only, under her tenant: the slot is booked with his full payment.
   */
  readonly camProposal: (
    creatorId: CreatorId,
    fanId: FanId,
    now: Date,
  ) => Promise<{ readonly cam: AgreedCam; readonly slot: CamSlot | null } | null>;
  /** How many tickets wait on her and did not ring at once (ADR 0211): told at the moments she chose. */
  readonly ticketsWaiting: (creatorId: CreatorId) => Promise<number>;
  /** Her cams booked with fans that meet `[from, to)`, for her agenda: when and the fan's pseudo, under her tenant. */
  readonly bookedCamsOf: (
    creatorId: string,
    from: Date,
    to: Date,
  ) => Promise<readonly { readonly startsAt: Date; readonly endsAt: Date; readonly fanName: string }[]>;
  /**
   * `custom_orders.deposit` (ADR 0159 § 5, Charles 06/12/2026): his tip read in the register moves his one order she
   * said yes to to « Acompte reçu » when it covers it; its refund is told to the agency. Under her RLS.
   */
  readonly deposit: (payload: JobPayload<'custom_orders.deposit'>, now: Date) => Promise<DepositOutcome>;
  /** Whether this order of hers waits for her drop now: made (not a cam), paid or paid at delivery, not closed. */
  readonly takesDrop: (creatorId: CreatorId, orderId: CustomOrderId) => Promise<boolean>;
  /**
   * `custom_orders.unanswered` (audit des workflows du 06/12, point 1): each fan's order past her « Temps pour répondre »
   * told to the agency once (`custom_order_unanswered`); how many were new. As the service role, outbox only.
   */
  readonly checkUnanswered: (now: Date, correlationId: string) => Promise<number>;
}

export interface CustomOrdersDeps {
  /** Application role: the owner reads and saves her grid under her RLS. */
  readonly db: Database;
  /** Service role: the agent's turn reads her grid, read only, one creator at a time. */
  readonly adminDb: Database;
  /** The owner's gate on the routes. */
  readonly requireRole: RequireRole;
  /** Her dispos cam (`creator-tasks`) and her absence (`creator-limits`); her cam delays are read here, from her grid. */
  readonly camAgenda: Omit<CamAgenda, 'delays' | 'holdMinutes'>;
  /** Her limits one by one, as her team reads them that day: a ticket is read against them again when it is sent. */
  readonly limitsOf: (creatorId: CreatorId, at: Date) => Promise<readonly string[]>;
  /** The first moment she chose after `at` (`creator-questions`); `null` while she chose none. */
  readonly momentAfter: (creatorId: CreatorId, at: Date) => Promise<Date | null>;
  /** Her phone, for a cam of tonight he wants to pay now or while she chose no moment, and for what she missed of it. */
  readonly ringHer: RingHer;
  /** Tests only: another clock than the server's, for the tickets. */
  readonly clock?: () => Date;
  /** What she dropped for each order, and that drop out with it (`content-drops`). */
  readonly drops: OrderDrops;
}

export function createCustomOrdersModule(deps: CustomOrdersDeps): CustomOrdersModule {
  const store = createDrizzleCustomPriceGridStore(deps.db);
  const gridOf = createCustomPriceGridReader(deps.adminDb);
  const camAgenda: CamAgenda = {
    ...deps.camAgenda,
    delays: async (creatorId) => camDelaysOf((await gridOf(creatorId))?.delays ?? null),
    holdMinutes: async (creatorId) => (await gridOf(creatorId))?.delays.payMinutes ?? null,
  };
  const prices = createCustomPriceRoutes(store, deps.requireRole);
  const orders = createCustomOrderRoutes(
    createDrizzleCustomOrderAgencyStore(deps.db, camAgenda, deps.drops),
    deps.requireRole,
  );
  const hers = createCreatorOrderRoutes(
    createCreatorOrderStore(deps.db, camAgenda, gridOf, deps.drops),
    deps.requireRole,
  );
  const tickets = createTicketRoutes(
    createTicketStore({
      db: deps.db,
      agenda: camAgenda,
      gridOf,
      limitsOf: deps.limitsOf,
      momentAfter: deps.momentAfter,
      ringHer: deps.ringHer,
    }),
    deps.requireRole,
    deps.clock ?? (() => new Date()),
  );
  return {
    name: 'custom-orders',
    routes: async (app, options) => {
      await prices(app, options);
      await orders(app, options);
      await hers(app, options);
      await tickets(app, options);
    },
    gridOf,
    orders: createDrizzleCustomOrderStore(),
    ticketsWaiting: (creatorId) => withTenant(deps.db, creatorId, (tx) => ticketsWaiting(tx, creatorId)),
    bookedCamsOf: (creatorId, from, to) =>
      withTenant(deps.db, creatorId, (tx) => bookedCamsBetween(tx, creatorId, from, to)),
    deposit: async (payload, now) =>
      readDeposit(
        deps.db,
        camAgenda,
        payload,
        now,
        (await gridOf(payload.creatorId))?.delays.latePaymentDays ?? null,
      ),
    takesDrop: (creatorId, orderId) =>
      withTenant(deps.db, creatorId, (tx) => isMadeToDo(tx, creatorId, orderId)),
    checkUnanswered: (now, correlationId) =>
      createUnansweredCheck(deps.adminDb, deps.db, deps.drops).run(now, correlationId),
    camProposal: async (creatorId, fanId, now) => {
      const cam = await withTenant(deps.db, creatorId, (tx) => agreedCamOf(tx, creatorId, fanId));
      if (cam === null) return null;
      if (cam.startsAt !== null) {
        const { startsAt } = cam;
        const [delays, kept] = await Promise.all([
          camAgenda.delays(creatorId),
          withTenant(deps.db, creatorId, (tx) =>
            agreedHour(tx, camAgenda, creatorId, startsAt, cam.minutes, now, cam.orderId),
          ),
        ]);
        const soonMs = (delays?.soonMinutes ?? 0) * 60_000;
        return {
          cam,
          slot:
            'refused' in kept
              ? null
              : { ...kept.cam, soon: kept.cam.startsAt.getTime() - now.getTime() <= soonMs },
        };
      }
      const slot = await camSlotOf(
        {
          room: (ask) => camAgenda.room(creatorId, ask),
          absence: (at) => camAgenda.absence(creatorId, at),
          booked: () => withTenant(deps.db, creatorId, (tx) => bookedCams(tx, camAgenda, creatorId, now)),
        },
        cam.minutes,
        now,
        await camAgenda.delays(creatorId),
      );
      return { cam, slot };
    },
  };
}
