import {
  ACTIVE_CUSTOM_ORDER_STATES,
  AuditEntryIdSchema,
  CUSTOM_ORDER_MOVES,
  CustomOrderCardSchema,
  CustomOrderViewSchema,
  customDepositMinor,
  CustomDetailsSchema,
  CustomFormatSchema,
  CustomOrderStateSchema,
  CustomTicketSchema,
  newId,
  ticketStart,
  type AdvanceCustomOrderBody,
  type AgreeCamTimeBody,
  type CamTimeRefusal,
  type CreatorId,
  type CustomDetails,
  type CustomOrderId,
  type CustomOrderState,
  type CustomOrderView,
  type CustomTicket,
  type DecideCustomOrderBody,
} from '@impera/contracts';
import {
  and,
  eq,
  inArray,
  onCreatorList,
  schema,
  sql,
  withTenantMember,
  type Database,
  type Transaction,
} from '@impera/db';

import {
  agreedCamAt,
  camSlotOf,
  heldCam,
  needsCamSlot,
  unreachable,
  type CamDelays,
  type CamInterval,
  type CamSlotPorts,
} from '../../domain/cam';
import type { CustomPriceActor, OrderAnswer } from '../../domain/ports';
import { hourWords } from '../../domain/ticket';

type SQL = ReturnType<typeof sql>;

const { auditLog, conversations, creators, customOrders, fans } = schema;

/** What a gesture on one order gives back: the order after it, or why nothing changed. */
export type CustomOrderMove =
  | { readonly kind: 'moved'; readonly order: CustomOrderView }
  | { readonly kind: 'not_found' }
  /** The order is not in a state this move leaves from (already answered, delivered, cancelled…). */
  | { readonly kind: 'refused'; readonly state: CustomOrderState }
  /** The agreed hour cannot be kept (`agreeCamTime` alone). */
  | { readonly kind: 'cam_refused'; readonly why: CamTimeRefusal };

/**
 * His custom orders as the agency reads and answers them (ADR 0159 § A.3): read by the owner and by an active manager
 * who follows her; her answer (yes at a price, or no) and each later step entered by the owner alone. Every call runs
 * under her RLS with the scope read in the base, never from the session; nothing through the service role.
 */
export interface CustomOrderAgencyStore {
  /** Her orders, newest first: `active` until delivered, or `all`. Null: no such creator, or not readable by him. */
  list(
    creatorId: CreatorId,
    scope: 'active' | 'all',
    actor: CustomPriceActor,
  ): Promise<CustomOrderView[] | null>;
  decide(
    creatorId: CreatorId,
    orderId: CustomOrderId,
    body: DecideCustomOrderBody,
    actor: CustomPriceActor,
  ): Promise<CustomOrderMove | null>;
  advance(
    creatorId: CreatorId,
    orderId: CustomOrderId,
    body: AdvanceCustomOrderBody,
    actor: CustomPriceActor,
  ): Promise<CustomOrderMove | null>;
  /** « Ce n'était pas ça »: a deposit the code read on his tip goes back to her yes, its cam's slot freed. */
  undoDeposit(
    creatorId: CreatorId,
    orderId: CustomOrderId,
    actor: CustomPriceActor,
  ): Promise<CustomOrderMove | null>;
  /** « Heure convenue » (Charles 23/12/2026): a paid cam set, or moved, to the hour agreed with him and with her. */
  agreeCamTime(
    creatorId: CreatorId,
    orderId: CustomOrderId,
    body: AgreeCamTimeBody,
    actor: CustomPriceActor,
  ): Promise<CustomOrderMove | null>;
}

const COLUMNS = {
  id: customOrders.id,
  fanId: customOrders.fanId,
  fanName: fans.displayName,
  fanFlags: fans.flags,
  state: customOrders.state,
  format: customOrders.format,
  supplements: customOrders.supplements,
  minutes: customOrders.minutes,
  details: customOrders.details,
  card: customOrders.card,
  priceMinor: customOrders.priceMinor,
  depositMinor: customOrders.depositMinor,
  createdAt: customOrders.createdAt,
  updatedAt: customOrders.updatedAt,
  decidedAt: customOrders.decidedAt,
  camStartsAt: customOrders.camStartsAt,
  camEndsAt: customOrders.camEndsAt,
  depositSaleId: customOrders.depositSaleId,
  ticket: customOrders.ticket,
  // His latest conversation with her, to open from the card.
  conversationId: sql<
    string | null
  >`(select c.id from ${conversations} c where c.fan_id = ${customOrders.fanId} and c.creator_id = ${customOrders.creatorId} order by c.updated_at desc limit 1)`,
};

/** His orders with her under `where`, the fan's name beside each; locked for a move when `forMove`. */
function select(tx: Transaction, where: SQL | undefined, forMove: boolean) {
  const query = tx
    .select(COLUMNS)
    .from(customOrders)
    .innerJoin(fans, eq(fans.id, customOrders.fanId))
    .where(where)
    .orderBy(sql`${customOrders.updatedAt} desc`)
    .limit(200);
  return forMove ? query.for('update', { of: customOrders }) : query;
}

type Row = Awaited<ReturnType<typeof select>>[number];

/** A row as the contract has it: written by this module and the agent's turn, still parsed on the way out. */
export function viewOf(row: Row): CustomOrderView {
  const card = row.card === null ? null : CustomOrderCardSchema.safeParse(row.card);
  const { camStartsAt, camEndsAt, depositSaleId, fanFlags, ...rest } = row;
  return CustomOrderViewSchema.parse({
    ...rest,
    depositByTip: depositSaleId !== null,
    cam:
      camStartsAt === null || camEndsAt === null
        ? null
        : { startsAt: camStartsAt.toISOString(), endsAt: camEndsAt.toISOString() },
    paused: unreachable(fanFlags),
    // A card the contract cannot read stays out rather than breaking the list: the boxes beside it still show.
    card: !card?.success ? null : card.data,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    decidedAt: row.decidedAt === null ? null : row.decidedAt.toISOString(),
  });
}

export async function one(
  tx: Transaction,
  creatorId: CreatorId,
  orderId: CustomOrderId,
): Promise<Row | undefined> {
  const [row] = await select(
    tx,
    and(eq(customOrders.creatorId, creatorId), eq(customOrders.id, orderId)),
    true,
  );
  return row;
}

/** Her drops that answer the orders (audit des workflows, 24/12): kept by `content-drops`, asked here, never read. */
export interface OrderDrops {
  /** What answers each of these orders of hers; an order nothing answers is absent. */
  answers(
    creatorId: CreatorId,
    orderIds: readonly CustomOrderId[],
  ): Promise<ReadonlyMap<CustomOrderId, OrderAnswer>>;
  /** The order's drop is out with it, in the transaction that delivers it. */
  sentIn(tx: Transaction, actor: CustomPriceActor, orderId: CustomOrderId, now: Date): Promise<void>;
}

/** Where her cams are looked for: her dispos cam and her absence, read by the modules that own them. */
export interface CamAgenda {
  readonly room: (
    creatorId: CreatorId,
    ask: Parameters<CamSlotPorts['room']>[0],
  ) => ReturnType<CamSlotPorts['room']>;
  readonly absence: (creatorId: CreatorId, at: Date) => ReturnType<CamSlotPorts['absence']>;
  /** Every free part of her dispos cam, two weeks ahead, on her clock. */
  readonly openings: (
    creatorId: CreatorId,
    ask: { readonly from: Date; readonly busy: readonly CamInterval[] },
  ) => Promise<{ readonly timeZone: string; readonly parts: readonly CamInterval[] }>;
  /** Her cam delays as Charles typed them; null while one is empty, and then no cam is booked by the code. */
  readonly delays: (creatorId: CreatorId) => Promise<CamDelays | null>;
  /** How long her yes keeps its hour for a fan who has not paid; null while Charles typed none. */
  readonly holdMinutes: (creatorId: CreatorId) => Promise<number | null>;
}

/** The cams booked with her, paid and not cancelled, that meet `[from, to)`: what her agenda shows. */
export async function bookedCamsBetween(
  tx: Transaction,
  creatorId: string,
  from: Date,
  to: Date,
): Promise<{ startsAt: Date; endsAt: Date; fanName: string }[]> {
  const rows = await tx
    .select({ startsAt: customOrders.camStartsAt, endsAt: customOrders.camEndsAt, fanName: fans.displayName })
    .from(customOrders)
    .innerJoin(fans, eq(fans.id, customOrders.fanId))
    .where(
      and(
        eq(customOrders.creatorId, creatorId),
        inArray(customOrders.state, ['deposit_paid', 'delivered']),
        sql`${customOrders.camStartsAt} < ${to} and ${customOrders.camEndsAt} > ${from}`,
      ),
    )
    .orderBy(customOrders.camStartsAt);
  return rows.flatMap((row) =>
    row.startsAt === null || row.endsAt === null
      ? []
      : [{ startsAt: row.startsAt, endsAt: row.endsAt, fanName: row.fanName }],
  );
}

/**
 * The cams a new one never falls on: those booked with her and still to happen or happening, and the hours her yes
 * keeps for a fan who has not paid yet.
 */
export async function bookedCams(
  tx: Transaction,
  agenda: Pick<CamAgenda, 'holdMinutes'>,
  creatorId: CreatorId,
  now: Date,
  /** The order being moved: never in the way of itself. */
  except?: CustomOrderId,
): Promise<{ startsAt: Date; endsAt: Date }[]> {
  const others = except === undefined ? undefined : sql`${customOrders.id} <> ${except}`;
  const holdMinutes = await agenda.holdMinutes(creatorId);
  const promised = await tx
    .select({
      ticket: customOrders.ticket,
      minutes: customOrders.minutes,
      decidedAt: customOrders.decidedAt,
    })
    .from(customOrders)
    .where(
      and(
        eq(customOrders.creatorId, creatorId),
        eq(customOrders.state, 'creator_yes'),
        sql`${customOrders.ticket} is not null`,
        others,
      ),
    );
  const held = promised.flatMap(({ ticket, minutes, decidedAt }) => {
    const hour = ticketHour(ticket);
    if (hour === null || minutes === null || decidedAt === null) return [];
    const kept = heldCam({ startsAt: new Date(hour), minutes, decidedAt }, holdMinutes, now);
    return kept === null ? [] : [kept];
  });
  const rows = await tx
    .select({ startsAt: customOrders.camStartsAt, endsAt: customOrders.camEndsAt })
    .from(customOrders)
    .where(
      and(
        eq(customOrders.creatorId, creatorId),
        eq(customOrders.state, 'deposit_paid'),
        sql`${customOrders.camEndsAt} > ${now}`,
        others,
      ),
    );
  const booked = rows.flatMap((row) =>
    row.startsAt === null || row.endsAt === null ? [] : [{ startsAt: row.startsAt, endsAt: row.endsAt }],
  );
  return [...booked, ...held];
}

/** One cam placed at a time for her, until the transaction ends. */
const lockCams = (tx: Transaction, creatorId: CreatorId) =>
  tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`cam:${creatorId}`}))`);

/** An hour a person set, against her booked cams and her days away as they are now. */
export const agreedHour = (
  tx: Transaction,
  agenda: CamAgenda,
  creatorId: CreatorId,
  startsAt: string,
  minutes: number | null,
  now: Date,
  except?: CustomOrderId,
): ReturnType<typeof agreedCamAt> =>
  agreedCamAt(
    {
      absence: (day) => agenda.absence(creatorId, day),
      booked: () => bookedCams(tx, agenda, creatorId, now, except),
    },
    new Date(startsAt),
    minutes,
    now,
  );

/** The hour of a ticket's cam, hers when she moved it; null for any other order. */
export function ticketHour(stored: unknown): string | null {
  const ticket = CustomTicketSchema.safeParse(stored);
  return ticket.success ? ticketStart(ticket.data) : null;
}

/**
 * The slot booked for a call or a video call paid in full (ADR 0159 § 5): her first room in her dispos cam, or none.
 * Two payments for her at once wait for each other, so two cams never share a slot.
 */
export async function bookCam(
  tx: Transaction,
  agenda: CamAgenda,
  creatorId: CreatorId,
  /** The order it is for: the hour her yes keeps for him is no obstacle to him. */
  orderId: CustomOrderId,
  minutes: number,
  now: Date,
  /** The hour a ticket already agreed with him (ADR 0211): that one or none, never another behind his back. */
  agreed: string | null = null,
): Promise<{ camStartsAt: Date; camEndsAt: Date } | Record<string, never>> {
  await lockCams(tx, creatorId);
  if (agreed !== null) {
    const kept = await agreedHour(tx, agenda, creatorId, agreed, minutes, now, orderId);
    return 'refused' in kept ? {} : { camStartsAt: kept.cam.startsAt, camEndsAt: kept.cam.endsAt };
  }
  const slot = await camSlotOf(
    {
      room: (ask) => agenda.room(creatorId, ask),
      absence: (at) => agenda.absence(creatorId, at),
      booked: () => bookedCams(tx, agenda, creatorId, now, orderId),
    },
    minutes,
    now,
    await agenda.delays(creatorId),
  );
  return slot === null ? {} : { camStartsAt: slot.startsAt, camEndsAt: slot.endsAt };
}

/**
 * One order moved by a person (the owner, or herself in her app): the move checked against `CUSTOM_ORDER_MOVES`, a
 * call or a video call paid in full booked in her dispos cam, and the audit, never a price.
 */
export async function moveOrder(
  tx: Transaction,
  agenda: CamAgenda,
  creatorId: CreatorId,
  orderId: CustomOrderId,
  to: CustomOrderState,
  actor: CustomPriceActor,
  set: Partial<typeof customOrders.$inferInsert>,
  details: Record<string, unknown>,
): Promise<CustomOrderMove> {
  const before = await one(tx, creatorId, orderId);
  if (before === undefined) return { kind: 'not_found' };
  const from = CustomOrderStateSchema.parse(before.state);
  if (!CUSTOM_ORDER_MOVES[from].includes(to)) return { kind: 'refused', state: from };
  // A deposit to receive only when her price asks one.
  if (to === 'deposit_paid' && before.depositMinor === null) return { kind: 'refused', state: from };
  const at = new Date();
  // A call or a video call paid in full takes its slot in her dispos cam now, never before (ADR 0159 § 5).
  const format = CustomFormatSchema.nullable().parse(before.format);
  const cam =
    to === 'deposit_paid' && needsCamSlot(format) && before.minutes !== null
      ? await bookCam(tx, agenda, creatorId, orderId, before.minutes, at, ticketHour(before.ticket))
      : {};
  await tx
    .update(customOrders)
    .set({ ...set, ...cam, state: to, updatedAt: at })
    .where(and(eq(customOrders.id, orderId), eq(customOrders.creatorId, creatorId)));
  // The audit says who moved which order where, never a price (methods of the agency).
  await tx.insert(auditLog).values({
    id: newId(AuditEntryIdSchema),
    userId: actor.userId,
    action: 'custom_order.move',
    entity: 'custom_order',
    entityId: orderId,
    ip: actor.ip,
    details: { from, to, ...details, ...('camStartsAt' in cam && { cam: true }) },
  });
  const after = await one(tx, creatorId, orderId);
  if (after === undefined) throw new Error('custom order vanished after its move');
  return { kind: 'moved', order: viewOf(after) };
}

/** Her answer (yes at a price, or no), entered by her or by the owner in her place (ADR 0159 § A.3). */
export async function decideOrder(
  tx: Transaction,
  agenda: CamAgenda,
  creatorId: CreatorId,
  orderId: CustomOrderId,
  body: DecideCustomOrderBody,
  actor: CustomPriceActor,
  details: Record<string, unknown> = {},
): Promise<CustomOrderMove> {
  const decided = { decidedBy: actor.userId, decidedAt: new Date() };
  if (body.decision === 'no')
    return moveOrder(tx, agenda, creatorId, orderId, 'creator_no', actor, decided, details);
  const current = await one(tx, creatorId, orderId);
  if (current === undefined) return { kind: 'not_found' };
  const format = CustomFormatSchema.nullable().parse(current.format);
  const ticket = CustomTicketSchema.safeParse(current.ticket);
  let moved: { ticket: CustomTicket; details: CustomDetails } | Record<string, never> = {};
  // Her yes is to one hour, his or « Une autre heure »: it is kept for him while he pays, so it must be free now. Two
  // answers of hers at once wait for each other: no two fans are ever told yes for the same hour (ADR 0211).
  const hour = ticket.success ? (body.startsAt ?? ticketStart(ticket.data)) : null;
  if (
    ticket.success &&
    hour !== null &&
    ticketStart(ticket.data) !== null &&
    current.state === 'awaiting_creator'
  ) {
    await lockCams(tx, creatorId);
    const agreed = await agreedHour(tx, agenda, creatorId, hour, current.minutes, new Date(), orderId);
    if ('refused' in agreed) return { kind: 'cam_refused', why: agreed.refused };
    if (body.startsAt !== undefined) {
      const { startsAt } = agreed.cam;
      const [creator] = await tx
        .select({ timeZone: creators.timezone })
        .from(creators)
        .where(eq(creators.id, creatorId));
      if (creator === undefined) return { kind: 'not_found' };
      // Whoever reads the order in short reads her hour too, never the one she moved.
      moved = {
        ticket: { ...ticket.data, herStartsAt: startsAt.toISOString() },
        details: {
          ...CustomDetailsSchema.parse(current.details),
          availability: hourWords(startsAt, creator.timeZone),
        },
      };
    }
  }
  return moveOrder(
    tx,
    agenda,
    creatorId,
    orderId,
    'creator_yes',
    actor,
    {
      priceMinor: body.priceMinor,
      depositMinor: customDepositMinor(format, body.priceMinor),
      ...decided,
      ...moved,
    },
    { priced: true, ...details },
  );
}

export function createDrizzleCustomOrderAgencyStore(
  db: Database,
  agenda: CamAgenda,
  drops: OrderDrops,
  /** Her phone: the hour of a paid cam the agency set or moved, once each. */
  tellHour: (creatorId: CreatorId, orderId: CustomOrderId, hour: string, at: Date) => Promise<void>,
): CustomOrderAgencyStore {
  /** What she dropped beside each order, read after the orders: the drops have their own module and their own reader. */
  const withDrops = async (
    creatorId: CreatorId,
    orders: readonly CustomOrderView[],
  ): Promise<CustomOrderView[]> => {
    const answers = await drops.answers(
      creatorId,
      orders.map((order) => order.id),
    );
    return orders.map((order) => ({ ...order, drop: answers.get(order.id)?.drop ?? null }));
  };
  const moved = async (
    creatorId: CreatorId,
    move: CustomOrderMove | null,
  ): Promise<CustomOrderMove | null> => {
    if (move?.kind !== 'moved') return move;
    const [order] = await withDrops(creatorId, [move.order]);
    return order === undefined ? move : { kind: 'moved', order };
  };
  /** `fn` under her RLS when the actor may: `read` the owner or an active manager who follows her; else the owner. */
  const as = <T>(
    creatorId: CreatorId,
    actor: CustomPriceActor,
    right: 'read' | 'answer',
    fn: (tx: Transaction) => Promise<T>,
  ): Promise<T | null> =>
    withTenantMember(db, creatorId, actor.userId, async (tx, scope) => {
      const allowed =
        scope === 'owner' ||
        (right === 'read' && scope === 'agency' && (await onCreatorList(tx, actor.userId, creatorId)));
      if (!allowed) return null;
      // `creators` is the tenant root, without RLS: the same answer for a creator that does not exist.
      const [creator] = await tx.select({ id: creators.id }).from(creators).where(eq(creators.id, creatorId));
      return creator === undefined ? null : fn(tx);
    });

  return {
    list: async (creatorId, scope, actor) => {
      const orders = await as(creatorId, actor, 'read', async (tx) => {
        const rows = await select(
          tx,
          scope === 'active'
            ? and(
                eq(customOrders.creatorId, creatorId),
                inArray(customOrders.state, [...ACTIVE_CUSTOM_ORDER_STATES]),
              )
            : eq(customOrders.creatorId, creatorId),
          false,
        );
        return rows.map(viewOf);
      });
      return orders === null ? null : withDrops(creatorId, orders);
    },

    decide: (creatorId, orderId, body, actor) =>
      as(creatorId, actor, 'answer', (tx) => decideOrder(tx, agenda, creatorId, orderId, body, actor)),

    advance: async (creatorId, orderId, body, actor) =>
      moved(
        creatorId,
        await as(creatorId, actor, 'answer', async (tx) => {
          const move = await moveOrder(tx, agenda, creatorId, orderId, body.to, actor, {}, {});
          // « Marquer envoyée »: what she dropped for it is out too, both or neither.
          if (move.kind === 'moved' && body.to === 'delivered')
            await drops.sentIn(tx, actor, orderId, new Date());
          return move;
        }),
      ),

    agreeCamTime: async (creatorId, orderId, body, actor) => {
      const at = new Date();
      const move = await as(creatorId, actor, 'answer', async (tx): Promise<CustomOrderMove> => {
        const before = await one(tx, creatorId, orderId);
        if (before === undefined) return { kind: 'not_found' };
        const from = CustomOrderStateSchema.parse(before.state);
        // Only a paid cam: no hour is promised to him before (ADR 0159 § 5).
        if (from !== 'deposit_paid' || !needsCamSlot(CustomFormatSchema.nullable().parse(before.format)))
          return { kind: 'refused', state: from };
        // Paused (Charles 18/12/2026): the next run would free the hour again, and nobody may tell it to him.
        if (unreachable(before.fanFlags)) return { kind: 'cam_refused', why: 'paused' };
        await lockCams(tx, creatorId);
        const agreed = await agreedHour(
          tx,
          agenda,
          creatorId,
          body.startsAt,
          before.minutes ?? body.minutes ?? null,
          at,
          orderId,
        );
        if ('refused' in agreed) return { kind: 'cam_refused', why: agreed.refused };
        await tx
          .update(customOrders)
          .set({ camStartsAt: agreed.cam.startsAt, camEndsAt: agreed.cam.endsAt, updatedAt: at })
          .where(and(eq(customOrders.id, orderId), eq(customOrders.creatorId, creatorId)));
        await tx.insert(auditLog).values({
          id: newId(AuditEntryIdSchema),
          userId: actor.userId,
          action: 'custom_order.cam_time',
          entity: 'custom_order',
          entityId: orderId,
          ip: actor.ip,
          details: { moved: before.camStartsAt !== null },
        });
        const after = await one(tx, creatorId, orderId);
        if (after === undefined) throw new Error('custom order vanished after its cam time');
        return { kind: 'moved', order: viewOf(after) };
      });
      // Someone else chose this hour: she knows it now, not at her reminder.
      if (move?.kind === 'moved' && move.order.cam !== null)
        await tellHour(creatorId, orderId, move.order.cam.startsAt, at);
      return move;
    },

    undoDeposit: (creatorId, orderId, actor) =>
      as(creatorId, actor, 'answer', async (tx): Promise<CustomOrderMove> => {
        const before = await one(tx, creatorId, orderId);
        if (before === undefined) return { kind: 'not_found' };
        const from = CustomOrderStateSchema.parse(before.state);
        // Only a deposit the code read, still where it put it: a person's own « Acompte reçu » stays hers to move.
        if (from !== 'deposit_paid' || before.depositSaleId === null) return { kind: 'refused', state: from };
        const at = new Date();
        await tx
          .update(customOrders)
          .set({
            state: 'creator_yes',
            depositSaleId: null,
            camStartsAt: null,
            camEndsAt: null,
            updatedAt: at,
          })
          .where(and(eq(customOrders.id, orderId), eq(customOrders.creatorId, creatorId)));
        await tx.insert(auditLog).values({
          id: newId(AuditEntryIdSchema),
          userId: actor.userId,
          action: 'custom_order.undo_deposit',
          entity: 'custom_order',
          entityId: orderId,
          ip: actor.ip,
          details: { from, to: 'creator_yes', ...(before.camStartsAt !== null && { camFreed: true }) },
        });
        const after = await one(tx, creatorId, orderId);
        if (after === undefined) throw new Error('custom order vanished after its undo');
        return { kind: 'moved', order: viewOf(after) };
      }),
  };
}
