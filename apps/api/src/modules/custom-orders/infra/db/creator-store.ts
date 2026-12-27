import {
  ACTIVE_CUSTOM_ORDER_STATES,
  AuditEntryIdSchema,
  CustomOrderIdSchema,
  EVENT_PAYLOADS,
  EventIdSchema,
  newId,
  CreatorCustomOrderSchema,
  CreatorIdSchema,
  CustomDetailsSchema,
  CustomOrderCardSchema,
  creatorOrderStep,
  CustomOrderStateSchema,
  CustomFormatSchema,
  type CreatorCustomOrder,
  type CreatorId,
  type CustomOrderId,
  type CustomPriceGrid,
  type CamOutcomeBody,
  type DecideCustomOrderBody,
  infoWanted,
  TICKET_INFOS_MAX,
  ticketStart,
  type TicketSlots,
  type UserId,
} from '@impera/contracts';
import {
  and,
  eq,
  inArray,
  or,
  schema,
  sql,
  withCreatorAccount,
  withTenant,
  type Database,
  type Transaction,
} from '@impera/db';

import { needsCamSlot } from '../../domain/cam';
import { deliverByOf, todoSince } from '../../domain/delivery';
import { payByOf } from '../../domain/payment';
import type { OrderAnswer } from '../../domain/ports';
import { TicketMoved, TicketNotFound } from '../../domain/ticket-errors';

import {
  decideOrder,
  moveOrder,
  one,
  ticketHour,
  viewOf as agencyViewOf,
  type CamAgenda,
  type CustomOrderMove,
  type OrderDrops,
} from './agency-store';
import { openSlots, ticketOf } from './ticket-store';

const { auditLog, customOrders, domainEvents, fans, platformSales } = schema;

/** How long a finished order stays in her « Terminées »: a week, then only the agency's list keeps it. */
const DONE_SHOWN_MS = 7 * 24 * 3_600_000;
const HOUR_MS = 3_600_000;

/** Her orders as her own app reads and answers them (maquette « Commandes de fans », Charles 06/12/2026). */
export interface CreatorOrderStore {
  /** Her orders still moving, and those finished this last week; newest first. */
  list(userId: UserId, now: Date): Promise<CreatorCustomOrder[]>;
  /** Her own answer: yes at a price, or no. */
  decide(
    userId: UserId,
    ip: string,
    orderId: CustomOrderId,
    body: DecideCustomOrderBody,
    now: Date,
  ): Promise<{ readonly move: CustomOrderMove; readonly order: CreatorCustomOrder | null }>;
  /** How her paid cam went, once it has started: made, or he did not come. */
  camOutcome(
    userId: UserId,
    ip: string,
    orderId: CustomOrderId,
    body: CamOutcomeBody,
    now: Date,
  ): Promise<{ readonly move: CustomOrderMove; readonly order: CreatorCustomOrder | null }>;
  /** « J'ai un empêchement »: a paid cam of hers still to come, its hour freed and the agency told. */
  away(
    userId: UserId,
    ip: string,
    orderId: CustomOrderId,
    now: Date,
  ): Promise<{ readonly move: CustomOrderMove; readonly order: CreatorCustomOrder | null }>;
  /** « Je n'y arriverai pas à temps »: a made order of hers to do, told to the agency once. */
  late(
    userId: UserId,
    ip: string,
    orderId: CustomOrderId,
    now: Date,
  ): Promise<{ readonly move: CustomOrderMove; readonly order: CreatorCustomOrder | null }>;
  /** « Il me manque une info » (ADR 0211): one thing asked to whoever has the fan, before she answers a ticket. */
  askInfo(userId: UserId, orderId: CustomOrderId, question: string, now: Date): Promise<void>;
  /** « Une autre heure »: where a cam of these minutes fits in her own dispos. */
  slots(userId: UserId, minutes: number, now: Date): Promise<TicketSlots>;
}

/** Her delays that her app shows: hers to answer, his to pay, and hers to deliver. */
type ShownDelays = Pick<CustomPriceGrid['delays'], 'answerHours' | 'deliveryDays' | 'payMinutes'> | null;

/** Her latest sales her part is read on: enough to follow a change of it, few enough to be quick. */
const SHARE_SALES = 50;

/** Her part of what a fan pays, in ten-thousandths, as her latest sales in euros paid her; null without any. */
export const shareBps = sql<number | null>`(
  select round(10000.0 * sum(s.creator_minor) / nullif(sum(s.gross_incl_vat_minor), 0))::int
  from (
    select p.creator_minor, p.gross_incl_vat_minor from ${platformSales} p
    where p.creator_id = ${customOrders.creatorId}
      and p.event = 'sale' and p.status = 'paid' and p.currency = 'EUR'
    order by p.occurred_at desc
    limit ${sql.raw(String(SHARE_SALES))}
  ) s
)`;

/** Her creator, read in her account: a `creator` session linked to exactly one creator, or `NotACreatorAccount`. */
const creatorOf = (db: Database, userId: UserId): Promise<CreatorId> =>
  withCreatorAccount(db, userId, (_tx, creatorId) => Promise.resolve(CreatorIdSchema.parse(creatorId)));

/** What he has paid her in all, in euros, refunds taken off (sales of her own accounts only, under her RLS). */
const spent = sql<number>`coalesce((
  select sum(case when s.event = 'refund' then -s.gross_incl_vat_minor else s.gross_incl_vat_minor end)
  from ${platformSales} s
  where s.creator_id = ${customOrders.creatorId}
    and s.platform_account_id = ${fans.platformAccountId}
    and s.platform_fan_id = ${fans.platformFanId}
    and s.currency = 'EUR'
    and (s.event = 'refund' or s.status = 'paid')
), 0)::int`;

async function rows(tx: Transaction, creatorId: CreatorId, now: Date, orderId?: CustomOrderId) {
  const since = new Date(now.getTime() - DONE_SHOWN_MS);
  return tx
    .select({
      id: customOrders.id,
      fanName: fans.displayName,
      state: customOrders.state,
      ticket: customOrders.ticket,
      format: customOrders.format,
      minutes: customOrders.minutes,
      details: customOrders.details,
      card: customOrders.card,
      priceMinor: customOrders.priceMinor,
      depositMinor: customOrders.depositMinor,
      camStartsAt: customOrders.camStartsAt,
      camEndsAt: customOrders.camEndsAt,
      decidedAt: customOrders.decidedAt,
      createdAt: customOrders.createdAt,
      updatedAt: customOrders.updatedAt,
      spent,
      shareBps,
      lateTold: sql<boolean>`exists (
        select 1 from ${domainEvents} e
        where e.type = 'custom_order_late' and e.payload->>'orderId' = ${customOrders.id}::text
      )`,
    })
    .from(customOrders)
    .innerJoin(fans, eq(fans.id, customOrders.fanId))
    .where(
      and(
        eq(customOrders.creatorId, creatorId),
        orderId === undefined
          ? or(
              inArray(customOrders.state, [...ACTIVE_CUSTOM_ORDER_STATES]),
              sql`${customOrders.updatedAt} >= ${since}`,
            )
          : eq(customOrders.id, orderId),
      ),
    )
    .orderBy(sql`${customOrders.updatedAt} desc`)
    .limit(200);
}

type Row = Awaited<ReturnType<typeof rows>>[number];

/** A row as her app reads it: his Instagram only once a cam is paid in full, nothing of the agency's. */
function viewOf(row: Row, delays: ShownDelays, answer: OrderAnswer | undefined): CreatorCustomOrder {
  const state = CustomOrderStateSchema.parse(row.state);
  const answerHours = delays?.answerHours ?? null;
  const format = CustomFormatSchema.safeParse(row.format);
  const deliverBy = deliverByOf(
    {
      state,
      format: format.success ? format.data : null,
      depositMinor: row.depositMinor,
      decidedAt: row.decidedAt,
      updatedAt: row.updatedAt,
    },
    delays?.deliveryDays ?? null,
  );
  const hour = ticketHour(row.ticket);
  const payBy = payByOf(
    {
      state,
      depositMinor: row.depositMinor,
      decidedAt: row.decidedAt,
      hour: hour === null ? null : new Date(hour),
    },
    delays?.payMinutes ?? null,
  );
  const parsed = CustomDetailsSchema.safeParse(row.details);
  const { instagram, ...rest } = parsed.success ? parsed.data : {};
  const card = row.card === null ? null : CustomOrderCardSchema.safeParse(row.card);
  const quote = card?.success === true ? card.data.quote : null;
  const ticket = ticketOf(row.ticket);
  // What she asked back waits on the chatter: she has no limit until she knows.
  const deciding =
    (state === 'awaiting_creator' || state === 'gathering') &&
    (ticket === null || infoWanted(ticket) === null);
  // An answer is of no use once the cam he asked for has started.
  const start = ticket === null ? null : ticketStart(ticket);
  return CreatorCustomOrderSchema.parse({
    id: row.id,
    fanName: row.fanName,
    step: creatorOrderStep(state, row.depositMinor),
    state,
    format: row.format,
    minutes: row.minutes,
    details: state === 'deposit_paid' && instagram !== undefined ? { ...rest, instagram } : rest,
    suggestedMinor: quote?.kind === 'price' ? quote.totalMinor : null,
    priceMinor: row.priceMinor,
    depositMinor: row.depositMinor,
    fanSpentMinor: Math.max(0, row.spent),
    answerBy:
      deciding && answerHours !== null
        ? new Date(
            Math.min(
              row.updatedAt.getTime() + answerHours * HOUR_MS,
              start === null ? Infinity : Date.parse(start),
            ),
          ).toISOString()
        : null,
    payBy: payBy?.toISOString() ?? null,
    shareBps: row.shareBps,
    cam:
      row.camStartsAt === null || row.camEndsAt === null
        ? null
        : { startsAt: row.camStartsAt.toISOString(), endsAt: row.camEndsAt.toISOString() },
    deliverBy: deliverBy?.toISOString() ?? null,
    lateTold: row.lateTold,
    ticket,
    drop: answer?.drop ?? null,
    redo: answer?.redo ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  });
}

/**
 * « Le soir de la cam » (maquette « Commandes de fans » v4): a paid cam whose slot has started. `done` closes it as
 * made. `no_show` is never refunded (Charles 06/12/2026): the slot is freed and the agency told to place another while
 * her « Reports si le fan ne vient pas » allow (`no_show`), else the order is closed as lost (`lost`). Audited as hers.
 */
async function cameOrNot(
  tx: Transaction,
  agenda: CamAgenda,
  creatorId: CreatorId,
  orderId: CustomOrderId,
  outcome: CamOutcomeBody['outcome'],
  reschedules: number | null,
  actor: { userId: UserId; ip: string },
  now: Date,
): Promise<CustomOrderMove> {
  const [before] = await tx
    .select({
      state: customOrders.state,
      startsAt: customOrders.camStartsAt,
      endsAt: customOrders.camEndsAt,
      noShows: customOrders.camNoShows,
    })
    .from(customOrders)
    .where(and(eq(customOrders.id, orderId), eq(customOrders.creatorId, creatorId)))
    .for('update');
  if (before === undefined) return { kind: 'not_found' };
  const from = CustomOrderStateSchema.parse(before.state);
  // Only a paid cam with its slot, once it has started: never before, never one the agency still has to place.
  if (from !== 'deposit_paid' || before.startsAt === null || before.startsAt > now)
    return { kind: 'refused', state: from };
  // Made only once its slot is over (Design, 18/12/2026); he may be seen missing from its first minute.
  if (outcome === 'done' && before.endsAt !== null && before.endsAt > now)
    return { kind: 'refused', state: from };
  if (outcome === 'done')
    return moveOrder(tx, agenda, creatorId, orderId, 'delivered', actor, {}, { camOutcome: 'done' });
  const noShows = before.noShows + 1;
  const lost = reschedules !== null && noShows > reschedules;
  await tx
    .update(customOrders)
    .set({
      camStartsAt: null,
      camEndsAt: null,
      camNoShows: noShows,
      updatedAt: now,
      ...(lost && { state: 'cancelled' }),
    })
    .where(and(eq(customOrders.id, orderId), eq(customOrders.creatorId, creatorId)));
  await tx.insert(auditLog).values({
    id: newId(AuditEntryIdSchema),
    userId: actor.userId,
    action: 'custom_order.cam_outcome',
    entity: 'custom_order',
    entityId: orderId,
    ip: actor.ip,
    details: { from, outcome, lost },
  });
  await tx.insert(domainEvents).values({
    id: newId(EventIdSchema),
    creatorId,
    type: 'custom_order_held',
    payload: EVENT_PAYLOADS.custom_order_held.parse({
      orderId: CustomOrderIdSchema.parse(orderId),
      why: lost ? 'lost' : 'no_show',
    }),
    actor: 'human',
    correlationId: newId(EventIdSchema),
  });
  const after = await one(tx, creatorId, orderId);
  if (after === undefined) throw new Error('custom order vanished after its cam outcome');
  return { kind: 'moved', order: agencyViewOf(after) };
}

/** A made order that is hers to do now, as its row says it. */
function madeToDo(row: {
  readonly state: string;
  readonly format: string | null;
  readonly depositMinor: number | null;
  readonly decidedAt: Date | null;
  readonly updatedAt: Date;
}): boolean {
  const format = CustomFormatSchema.safeParse(row.format);
  return (
    todoSince({
      ...row,
      state: CustomOrderStateSchema.parse(row.state),
      format: format.success ? format.data : null,
    }) !== null
  );
}

/** Whether her drop may answer this order now (`content-drops` asks it): one of hers, made, to do. */
export async function isMadeToDo(
  tx: Transaction,
  creatorId: CreatorId,
  orderId: CustomOrderId,
): Promise<boolean> {
  const [row] = await tx
    .select({
      state: customOrders.state,
      format: customOrders.format,
      depositMinor: customOrders.depositMinor,
      decidedAt: customOrders.decidedAt,
      updatedAt: customOrders.updatedAt,
    })
    .from(customOrders)
    .where(and(eq(customOrders.id, orderId), eq(customOrders.creatorId, creatorId)));
  return row !== undefined && madeToDo(row);
}

/**
 * « J'ai un empêchement » (maquette « suivi » du 25/12/2026): a paid cam of hers that has not started. Its hour is
 * freed, the order stays paid, and the agency is told at once: another hour is agreed with him, nothing is refunded
 * nor written to him by the code. Not one of his missed cams. Audited as hers.
 */
async function cannotMakeIt(
  tx: Transaction,
  creatorId: CreatorId,
  orderId: CustomOrderId,
  actor: { userId: UserId; ip: string },
  now: Date,
): Promise<CustomOrderMove> {
  const before = await one(tx, creatorId, orderId);
  if (before === undefined) return { kind: 'not_found' };
  const state = CustomOrderStateSchema.parse(before.state);
  const cam = needsCamSlot(CustomFormatSchema.nullable().parse(before.format));
  if (state !== 'deposit_paid' || !cam || before.camStartsAt === null || before.camStartsAt <= now)
    return { kind: 'refused', state };
  await tx
    .update(customOrders)
    .set({ camStartsAt: null, camEndsAt: null, updatedAt: now })
    .where(and(eq(customOrders.id, orderId), eq(customOrders.creatorId, creatorId)));
  await tx.insert(auditLog).values({
    id: newId(AuditEntryIdSchema),
    userId: actor.userId,
    action: 'custom_order.her_away',
    entity: 'custom_order',
    entityId: orderId,
    ip: actor.ip,
    details: { state, camFreed: true },
  });
  await tx.insert(domainEvents).values({
    id: newId(EventIdSchema),
    creatorId,
    type: 'custom_order_held',
    payload: EVENT_PAYLOADS.custom_order_held.parse({
      orderId: CustomOrderIdSchema.parse(orderId),
      why: 'her_away',
    }),
    actor: 'human',
    correlationId: newId(EventIdSchema),
  });
  const after = await one(tx, creatorId, orderId);
  if (after === undefined) throw new Error('custom order vanished after « un empêchement »');
  return { kind: 'moved', order: agencyViewOf(after) };
}

/**
 * « Je n'y arriverai pas à temps » (maquette « Commandes de fans » v4, § 3): a made order of hers to do (not a cam,
 * paid, or from her yes when paid at delivery). The agency is told once (`custom_order_late`, index unique per
 * order): said again, nothing more. Nothing moves in the order; audited as hers.
 */
async function tellLate(
  tx: Transaction,
  creatorId: CreatorId,
  orderId: CustomOrderId,
  actor: { userId: UserId; ip: string },
): Promise<CustomOrderMove> {
  const [before] = await tx
    .select({
      state: customOrders.state,
      format: customOrders.format,
      depositMinor: customOrders.depositMinor,
      decidedAt: customOrders.decidedAt,
      updatedAt: customOrders.updatedAt,
    })
    .from(customOrders)
    .where(and(eq(customOrders.id, orderId), eq(customOrders.creatorId, creatorId)))
    .for('update');
  if (before === undefined) return { kind: 'not_found' };
  const state = CustomOrderStateSchema.parse(before.state);
  if (!madeToDo(before)) return { kind: 'refused', state };
  const told = await tx
    .insert(domainEvents)
    .values({
      id: newId(EventIdSchema),
      creatorId,
      type: 'custom_order_late',
      payload: EVENT_PAYLOADS.custom_order_late.parse({
        orderId: CustomOrderIdSchema.parse(orderId),
        by: 'creator',
      }),
      actor: 'human',
      correlationId: newId(EventIdSchema),
    })
    .onConflictDoNothing()
    .returning({ id: domainEvents.id });
  if (told.length > 0)
    await tx.insert(auditLog).values({
      id: newId(AuditEntryIdSchema),
      userId: actor.userId,
      action: 'custom_order.late_told',
      entity: 'custom_order',
      entityId: orderId,
      ip: actor.ip,
      details: { state },
    });
  const after = await one(tx, creatorId, orderId);
  if (after === undefined) throw new Error('custom order vanished after « pas à temps »');
  return { kind: 'moved', order: agencyViewOf(after) };
}

/**
 * Her orders in her app: her creator read in her account, then her rows under her tenant (the table stays closed to
 * a creator account's own RLS: what she sees is chosen here, field by field). Her answer goes through the same move as
 * the owner's, audited as hers.
 */
export function createCreatorOrderStore(
  db: Database,
  agenda: CamAgenda,
  gridOf: (creatorId: CreatorId) => Promise<CustomPriceGrid | null>,
  drops: OrderDrops,
): CreatorOrderStore {
  const delaysOf = async (creatorId: CreatorId): Promise<ShownDelays> =>
    (await gridOf(creatorId))?.delays ?? null;
  /** Her orders with what she dropped for each: the drops have their own module, asked once for all of them. */
  const shown = async (
    creatorId: CreatorId,
    found: readonly Row[],
    delays: ShownDelays,
  ): Promise<CreatorCustomOrder[]> => {
    const answers = await drops.answers(
      creatorId,
      found.map((row) => CustomOrderIdSchema.parse(row.id)),
    );
    return found.map((row) => viewOf(row, delays, answers.get(CustomOrderIdSchema.parse(row.id))));
  };
  return {
    list: async (userId, now) => {
      const creatorId = await creatorOf(db, userId);
      const delays = await delaysOf(creatorId);
      const found = await withTenant(db, creatorId, (tx) => rows(tx, creatorId, now));
      return shown(creatorId, found, delays);
    },
    decide: async (userId, ip, orderId, body, now) => {
      const creatorId = await creatorOf(db, userId);
      const delays = await delaysOf(creatorId);
      const { move, row } = await withTenant(db, creatorId, async (tx) => {
        const move = await decideOrder(
          tx,
          agenda,
          creatorId,
          orderId,
          body,
          { userId, ip },
          { by: 'creator' },
        );
        const [row] = move.kind === 'moved' ? await rows(tx, creatorId, now, orderId) : [];
        return { move, row };
      });
      const [order] = row === undefined ? [] : await shown(creatorId, [row], delays);
      return { move, order: order ?? null };
    },
    askInfo: async (userId, orderId, question, now) => {
      const creatorId = await creatorOf(db, userId);
      await withTenant(db, creatorId, async (tx) => {
        const [row] = await tx
          .select({ state: customOrders.state, ticket: customOrders.ticket })
          .from(customOrders)
          .where(and(eq(customOrders.id, orderId), eq(customOrders.creatorId, creatorId)))
          .for('update');
        const ticket = row === undefined ? null : ticketOf(row.ticket);
        if (row === undefined || ticket === null) throw new TicketNotFound();
        // The same tap twice: asked once.
        if (infoWanted(ticket) === question) return;
        if (
          row.state !== 'awaiting_creator' ||
          infoWanted(ticket) !== null ||
          ticket.infos.length >= TICKET_INFOS_MAX
        )
          throw new TicketMoved();
        await tx
          .update(customOrders)
          .set({
            ticket: { ...ticket, infos: [...ticket.infos, { question, answer: null }] },
            updatedAt: now,
          })
          .where(and(eq(customOrders.id, orderId), eq(customOrders.creatorId, creatorId)));
      });
    },
    slots: async (userId, minutes, now) => {
      const creatorId = await creatorOf(db, userId);
      const { set, days } = await openSlots(
        agenda,
        creatorId,
        (fn) => withTenant(db, creatorId, fn),
        minutes,
        now,
      );
      return { set, days };
    },
    camOutcome: async (userId, ip, orderId, body, now) => {
      const creatorId = await creatorOf(db, userId);
      const grid = await gridOf(creatorId);
      const { move, row } = await withTenant(db, creatorId, async (tx) => {
        const move = await cameOrNot(
          tx,
          agenda,
          creatorId,
          orderId,
          body.outcome,
          grid?.delays.camReschedules ?? null,
          { userId, ip },
          now,
        );
        const [row] = move.kind === 'moved' ? await rows(tx, creatorId, now, orderId) : [];
        return { move, row };
      });
      const [order] = row === undefined ? [] : await shown(creatorId, [row], grid?.delays ?? null);
      return { move, order: order ?? null };
    },
    away: async (userId, ip, orderId, now) => {
      const creatorId = await creatorOf(db, userId);
      const delays = await delaysOf(creatorId);
      const { move, row } = await withTenant(db, creatorId, async (tx) => {
        const move = await cannotMakeIt(tx, creatorId, orderId, { userId, ip }, now);
        const [row] = move.kind === 'moved' ? await rows(tx, creatorId, now, orderId) : [];
        return { move, row };
      });
      const [order] = row === undefined ? [] : await shown(creatorId, [row], delays);
      return { move, order: order ?? null };
    },
    late: async (userId, ip, orderId, now) => {
      const creatorId = await creatorOf(db, userId);
      const delays = await delaysOf(creatorId);
      const { move, row } = await withTenant(db, creatorId, async (tx) => {
        const move = await tellLate(tx, creatorId, orderId, { userId, ip });
        const [row] = move.kind === 'moved' ? await rows(tx, creatorId, now, orderId) : [];
        return { move, row };
      });
      const [order] = row === undefined ? [] : await shown(creatorId, [row], delays);
      return { move, order: order ?? null };
    },
  };
}
