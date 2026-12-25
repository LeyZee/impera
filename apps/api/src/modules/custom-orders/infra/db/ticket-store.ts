import {
  AuditEntryIdSchema,
  CustomFormatSchema,
  CustomOrderStateSchema,
  CustomTicketSchema,
  infoWanted,
  isCleared,
  isReadTooLate,
  isTonight,
  limitHits,
  MyTicketSchema,
  newId,
  TeamTicketSchema,
  ticketFormat,
  ticketTexts,
  type ConversationId,
  type CreatorId,
  type CustomOrderId,
  type CustomPriceGrid,
  type CustomOrderDelays,
  type CustomTicket,
  type SendTicketBody,
  type MyTickets,
  type TeamTicket,
  type TeamTickets,
  type TicketContent,
  type TicketQuote,
  type TicketSlots,
} from '@impera/contracts';
import {
  and,
  eq,
  inArray,
  schema,
  sql,
  withTenant,
  withTenantMember,
  type Database,
  type Transaction,
} from '@impera/db';

import { bookedAsBusy, unreachable } from '../../domain/cam';
import { deliverByOf } from '../../domain/delivery';
import { payByOf } from '../../domain/payment';
import type { CustomPriceActor } from '../../domain/ports';
import {
  askOf,
  detailsOf,
  hourWords,
  gridQuote,
  hereOnly,
  minutesOf,
  shownQuote,
  startsIn,
  type TicketAsk,
} from '../../domain/ticket';
import {
  TicketAlreadyWaiting,
  TicketDeclined,
  TicketFanPaused,
  TicketMoved,
  TicketNotFound,
  TicketReadTooLate,
  TicketSlotGone,
  TicketTouchesLimits,
} from '../../domain/ticket-errors';

import { bookCam, bookedCams, ticketHour, type CamAgenda } from './agency-store';

const { auditLog, conversations, creators, customOrders, fans, messages, teamMembers } = schema;
const MINUTE_MS = 60_000;
/** The latest requests of a fan his conversation shows. */
const SHOWN = 5;
const MINE_SHOWN = 20;
/** A refusal, or an order he has not paid in time, leaves his « Aujourd'hui » after a day: it stays in the conversation. */
const REFUSED_SHOWN_MS = 24 * 3_600_000;

/** « Pour lui seul » (ADR 0208), her team's side: whoever reads her chatter sheet, checked by the route before any. */
export interface TicketStore {
  read(creatorId: CreatorId, userId: string, conversationId: ConversationId, now: Date): Promise<TeamTickets>;
  /** His own that still move, and those refused or closed unpaid this last day. */
  mine(creatorId: CreatorId, userId: string, now: Date): Promise<MyTickets>;
  slots(creatorId: CreatorId, minutes: number, now: Date): Promise<TicketSlots>;
  quote(creatorId: CreatorId, ask: TicketAsk): Promise<TicketQuote>;
  send(creatorId: CreatorId, actor: CustomPriceActor, body: SendTicketBody, now: Date): Promise<TeamTicket>;
  /** What the fan answered to what she missed. */
  inform(
    creatorId: CreatorId,
    userId: string,
    orderId: CustomOrderId,
    answer: string,
    now: Date,
  ): Promise<TeamTicket>;
  /** Another hour agreed with the fan for a cam he has paid, among her free ones. */
  rebook(
    creatorId: CreatorId,
    actor: CustomPriceActor,
    orderId: CustomOrderId,
    startsAt: string,
    now: Date,
  ): Promise<TeamTicket>;
  /** His own, while she has not answered. */
  withdraw(creatorId: CreatorId, actor: CustomPriceActor, orderId: CustomOrderId, now: Date): Promise<void>;
}

/**
 * Her phone, once each: for a ticket, for each answer to what she missed (`answers`, 0 for the ticket), and for another
 * hour agreed for a paid cam.
 */
export type RingHer = (
  creatorId: CreatorId,
  of: {
    readonly orderId: CustomOrderId;
    readonly about: { readonly answers: number } | { readonly hour: string };
  },
  at: Date,
) => Promise<void>;

export interface TicketStoreDeps {
  readonly db: Database;
  readonly agenda: CamAgenda;
  readonly gridOf: (creatorId: CreatorId) => Promise<CustomPriceGrid | null>;
  /** Her limits, one by one, as her team reads them that day. */
  readonly limitsOf: (creatorId: CreatorId, at: Date) => Promise<readonly string[]>;
  /** The first moment she chose after `at`; `null` while she chose none. */
  readonly momentAfter: (creatorId: CreatorId, at: Date) => Promise<Date | null>;
  readonly ringHer: RingHer;
}

/** The ticket of a row: written by this module alone, still a boundary. */
export const ticketOf = (stored: unknown): CustomTicket | null => {
  const read = CustomTicketSchema.safeParse(stored);
  return read.success ? read.data : null;
};

type Row = typeof customOrders.$inferSelect;
/** When it last went to her: written, or completed with what she missed. */
const sentAt = (row: Row): Date =>
  (ticketOf(row.ticket)?.infos.length ?? 0) > 0 ? row.updatedAt : row.createdAt;

/** What a view needs beside the row: whether the fan may still be met, and her delays that time it. */
interface Around {
  readonly flags: unknown;
  readonly delays: Pick<CustomOrderDelays, 'payMinutes' | 'deliveryDays'> | null;
}

function viewOf(row: Row, userId: string, readAt: Date | null, around: Around): TeamTicket[] {
  const ticket = ticketOf(row.ticket);
  if (ticket === null) return [];
  const state = CustomOrderStateSchema.parse(row.state);
  const hour = ticketHour(ticket);
  const payBy = payByOf(
    {
      state,
      depositMinor: row.depositMinor,
      decidedAt: row.decidedAt,
      hour: hour === null ? null : new Date(hour),
    },
    around.delays?.payMinutes ?? null,
  );
  const deliverBy = deliverByOf(
    { ...row, state, format: CustomFormatSchema.nullable().parse(row.format) },
    around.delays?.deliveryDays ?? null,
  );
  return [
    TeamTicketSchema.parse({
      id: row.id,
      state,
      ticket,
      priceMinor: row.priceMinor,
      depositMinor: row.depositMinor,
      askedBy: row.askedByName ?? 'L’agence',
      mine: row.askedBy === userId,
      askedAt: row.createdAt.toISOString(),
      readAt: ticket.urgent ? null : (readAt?.toISOString() ?? null),
      decidedAt: row.decidedAt?.toISOString() ?? null,
      cam:
        row.camStartsAt === null || row.camEndsAt === null
          ? null
          : { startsAt: row.camStartsAt.toISOString(), endsAt: row.camEndsAt.toISOString() },
      payBy: payBy?.toISOString() ?? null,
      deliverBy: deliverBy?.toISOString() ?? null,
      needsHour:
        state === 'deposit_paid' &&
        ticket.content.kind === 'cam' &&
        row.camStartsAt === null &&
        !unreachable(around.flags),
    }),
  ];
}

const viewOrThrow = (
  row: Row | undefined,
  userId: string,
  readAt: Date | null,
  around: Around,
): TeamTicket => {
  const [view] = row === undefined ? [] : viewOf(row, userId, readAt, around);
  if (view === undefined) throw new TicketNotFound();
  return view;
};

/** Where a cam of `minutes` fits in what is really free of hers (her dispos, tasks, booked cams and days away). */
export async function openSlots(
  agenda: CamAgenda,
  creatorId: CreatorId,
  read: <T>(fn: (tx: Transaction) => Promise<T>) => Promise<T>,
  minutes: number,
  now: Date,
): Promise<TicketSlots & { readonly timeZone: string }> {
  const delays = await agenda.delays(creatorId);
  if (delays === null) return { set: false, days: [], timeZone: 'Europe/Paris' };
  const booked = await read((tx) => bookedCams(tx, agenda, creatorId, now));
  const { timeZone, parts } = await agenda.openings(creatorId, {
    from: new Date(now.getTime() + delays.noticeMinutes * MINUTE_MS),
    busy: bookedAsBusy(booked, delays.marginMinutes),
  });
  const days = await hereOnly(
    startsIn(parts, minutes),
    minutes,
    timeZone,
    async (at) => (await agenda.absence(creatorId, at)) !== null,
  );
  return { set: true, days, timeZone };
}

/** The tickets that wait on her and rang nobody yet; one she asked something about waits on the team. */
export async function ticketsWaiting(tx: Transaction, creatorId: CreatorId): Promise<number> {
  const rows = await tx
    .select({ ticket: customOrders.ticket })
    .from(customOrders)
    .where(
      and(
        eq(customOrders.creatorId, creatorId),
        eq(customOrders.state, 'awaiting_creator'),
        sql`${customOrders.ticket} is not null`,
      ),
    );
  return rows.filter((row) => {
    const ticket = ticketOf(row.ticket);
    return ticket !== null && !ticket.urgent && infoWanted(ticket) === null;
  }).length;
}

export function createTicketStore({
  db,
  agenda,
  gridOf,
  limitsOf,
  momentAfter,
  ringHer,
}: TicketStoreDeps): TicketStore {
  const audit = (tx: Transaction, actor: CustomPriceActor, action: string, orderId: string, details = {}) =>
    tx.insert(auditLog).values({
      id: newId(AuditEntryIdSchema),
      userId: actor.userId,
      action,
      entity: 'custom_order',
      entityId: orderId,
      ip: actor.ip,
      details,
    });
  const conversationOf = async (tx: Transaction, creatorId: CreatorId, id: ConversationId) => {
    const [row] = await tx
      .select({ fanId: conversations.fanId, flags: fans.flags })
      .from(conversations)
      .innerJoin(fans, eq(fans.id, conversations.fanId))
      .where(and(eq(conversations.id, id), eq(conversations.creatorId, creatorId)));
    if (row === undefined) throw new TicketNotFound();
    return row;
  };
  const flagsOf = async (tx: Transaction, fanId: string): Promise<unknown> => {
    const [fan] = await tx.select({ flags: fans.flags }).from(fans).where(eq(fans.id, fanId));
    return fan?.flags ?? {};
  };
  const zoneOf = async (tx: Transaction, creatorId: CreatorId): Promise<string> => {
    const [creator] = await tx
      .select({ timeZone: creators.timezone })
      .from(creators)
      .where(eq(creators.id, creatorId));
    if (creator === undefined) throw new TicketNotFound();
    return creator.timeZone;
  };
  const lockedTicket = async (tx: Transaction, creatorId: CreatorId, orderId: CustomOrderId) => {
    const [row] = await tx
      .select()
      .from(customOrders)
      .where(
        and(
          eq(customOrders.id, orderId),
          eq(customOrders.creatorId, creatorId),
          sql`${customOrders.ticket} is not null`,
        ),
      )
      .for('update');
    const ticket = row === undefined ? null : ticketOf(row.ticket);
    if (row === undefined || ticket === null) throw new TicketNotFound();
    return { row, ticket };
  };
  /** A cam's hour as it is free now; refused when it is not, the rest of the ticket stands on his screen. */
  const slotOrThrow = async (
    creatorId: CreatorId,
    userId: string,
    content: Extract<TicketContent, { kind: 'cam' }>,
    now: Date,
  ): Promise<string> => {
    const { days, timeZone } = await openSlots(
      agenda,
      creatorId,
      (fn) => withTenantMember(db, creatorId, userId, fn),
      content.minutes,
      now,
    );
    const wanted = new Date(content.startsAt).toISOString();
    if (!days.some((day) => day.starts.includes(wanted))) throw new TicketSlotGone();
    return timeZone;
  };

  return {
    read: async (creatorId, userId, conversationId, now) => {
      const [grid, nextReadAt] = await Promise.all([gridOf(creatorId), momentAfter(creatorId, now)]);
      const { rows, flags, timeZone } = await withTenantMember(db, creatorId, userId, async (tx) => {
        const { fanId, flags } = await conversationOf(tx, creatorId, conversationId);
        const found = await tx
          .select()
          .from(customOrders)
          .where(and(eq(customOrders.creatorId, creatorId), eq(customOrders.fanId, fanId)))
          .orderBy(sql`${customOrders.createdAt} desc`)
          .limit(50);
        return { rows: found, flags, timeZone: await zoneOf(tx, creatorId) };
      });
      const shown = rows.filter((row) => row.state !== 'cancelled' && row.ticket !== null).slice(0, SHOWN);
      const tickets = await Promise.all(
        shown.map(async (row) =>
          viewOf(row, userId, await momentAfter(creatorId, sentAt(row)), {
            flags,
            delays: grid?.delays ?? null,
          }),
        ),
      );
      return {
        creatorId,
        timeZone,
        nextReadAt: nextReadAt?.toISOString() ?? null,
        tickets: tickets.flat(),
        waiting: rows.some((row) => row.state === 'awaiting_creator'),
        asks: grid?.askHim ?? {},
      };
    },

    mine: async (creatorId, userId, now) => {
      const delays = (await gridOf(creatorId))?.delays ?? null;
      const { rows, timeZone } = await withTenantMember(db, creatorId, userId, async (tx) => ({
        timeZone: await zoneOf(tx, creatorId),
        rows: await tx
          .select({ order: customOrders, fanName: fans.displayName, flags: fans.flags })
          .from(customOrders)
          .innerJoin(fans, eq(fans.id, customOrders.fanId))
          .where(
            and(
              eq(customOrders.creatorId, creatorId),
              eq(customOrders.askedBy, userId),
              sql`(${customOrders.state} in ('awaiting_creator', 'creator_yes', 'deposit_paid') or (${customOrders.state} in ('creator_no', 'expired') and ${customOrders.updatedAt} > ${new Date(now.getTime() - REFUSED_SHOWN_MS).toISOString()}::timestamptz))`,
            ),
          )
          .orderBy(sql`${customOrders.updatedAt} desc`)
          .limit(MINE_SHOWN),
      }));
      const tickets = await Promise.all(
        rows.map(async ({ order, fanName, flags }) =>
          viewOf(order, userId, await momentAfter(creatorId, sentAt(order)), { flags, delays }).map((view) =>
            MyTicketSchema.parse({
              ...view,
              fan: { conversationId: order.conversationId, name: fanName },
            }),
          ),
        ),
      );
      return { timeZone, tickets: tickets.flat() };
    },

    slots: async (creatorId, minutes, now) => {
      const { set, days } = await openSlots(
        agenda,
        creatorId,
        (fn) => withTenant(db, creatorId, fn),
        minutes,
        now,
      );
      return { set, days };
    },

    quote: async (creatorId, ask) => shownQuote(gridQuote(await gridOf(creatorId), ask)),

    send: async (creatorId, actor, body, now) => {
      const { content } = body;
      const { userId } = actor;
      // The same ticket sent twice: answered as it stands, whatever became of the hour since.
      const before = await withTenantMember(db, creatorId, userId, async (tx) => {
        const [row] = await tx
          .select()
          .from(customOrders)
          .where(and(eq(customOrders.id, body.id), eq(customOrders.creatorId, creatorId)));
        return row === undefined ? undefined : { row, flags: await flagsOf(tx, row.fanId) };
      });
      if (before !== undefined)
        return viewOrThrow(before.row, userId, await momentAfter(creatorId, sentAt(before.row)), {
          flags: before.flags,
          delays: (await gridOf(creatorId))?.delays ?? null,
        });
      const readAt = await momentAfter(creatorId, now);
      const hits = limitHits(ticketTexts(content), await limitsOf(creatorId, now));
      const open = hits.filter((hit) => !isCleared(hit, body.cleared));
      if (open.length > 0) throw new TicketTouchesLimits(open);
      const quote = gridQuote(await gridOf(creatorId), askOf(content));
      if (quote?.kind === 'declined') throw new TicketDeclined();
      const timeZone = content.kind === 'cam' ? await slotOrThrow(creatorId, userId, content, now) : null;
      const startsAt = content.kind === 'cam' ? new Date(content.startsAt) : null;
      const urgent =
        body.payNow && startsAt !== null && timeZone !== null && isTonight(startsAt, now, timeZone);
      if (!urgent && startsAt !== null && isReadTooLate(startsAt, readAt)) throw new TicketReadTooLate();
      const sent = await withTenantMember(db, creatorId, userId, async (tx) => {
        const { fanId, flags } = await conversationOf(tx, creatorId, body.conversationId);
        if (unreachable(flags)) throw new TicketFanPaused();
        // One request at a time for a fan: two chatters at once wait for each other.
        await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`order:${fanId}`}))`);
        const pending = await tx
          .select({ id: customOrders.id, state: customOrders.state })
          .from(customOrders)
          .where(
            and(
              eq(customOrders.creatorId, creatorId),
              eq(customOrders.fanId, fanId),
              inArray(customOrders.state, ['gathering', 'awaiting_creator']),
            ),
          )
          .for('update');
        if (pending.some((one) => one.state === 'awaiting_creator')) throw new TicketAlreadyWaiting();
        // What Lyah was still gathering of him: the ticket says it whole, and takes its place.
        for (const one of pending)
          await tx
            .update(customOrders)
            .set({ state: 'cancelled', updatedAt: now })
            .where(eq(customOrders.id, one.id));
        const said =
          body.messageIds.length === 0
            ? []
            : await tx
                .select({ text: messages.text })
                .from(messages)
                .where(
                  and(
                    eq(messages.creatorId, creatorId),
                    eq(messages.conversationId, body.conversationId),
                    eq(messages.author, 'fan'),
                    inArray(messages.id, body.messageIds),
                    sql`${messages.text} <> ''`,
                  ),
                )
                .orderBy(messages.platformCreatedAt);
        const [member] = await tx
          .select({ name: teamMembers.displayName })
          .from(teamMembers)
          .where(eq(teamMembers.userId, userId));
        const ticket: CustomTicket = {
          content,
          said: said.map((one) => one.text),
          hits,
          urgent,
          quoteMinor: quote?.kind === 'price' ? quote.totalMinor : null,
          infos: [],
          herStartsAt: null,
        };
        const minutes = minutesOf(content);
        const format = ticketFormat(content);
        const details = detailsOf(
          content,
          startsAt === null || timeZone === null ? null : hourWords(startsAt, timeZone),
        );
        const [row] = await tx
          .insert(customOrders)
          .values({
            id: body.id,
            creatorId,
            fanId,
            state: 'awaiting_creator',
            format,
            supplements: [],
            minutes,
            details,
            card: { format, supplements: [], minutes, details, quote, to: 'creator', missing: [] },
            // No message of his made it: the ticket did.
            lastInboundMessageId: `ticket:${body.id}`,
            ticket,
            conversationId: body.conversationId,
            askedBy: userId,
            askedByName: member?.name ?? 'L’agence',
            createdAt: now,
            updatedAt: now,
          })
          .returning();
        await audit(tx, actor, 'custom_order.ticket', body.id, { kind: content.kind, urgent: ticket.urgent });
        return viewOrThrow(row, userId, readAt, { flags, delays: null });
      });
      // Every other ticket waits for the moments she chose; while she chose none, it rings like Lyah's orders.
      if (sent.readAt === null) await ringHer(creatorId, { orderId: sent.id, about: { answers: 0 } }, now);
      return sent;
    },

    inform: async (creatorId, userId, orderId, answer, now) => {
      const informed = await withTenantMember(db, creatorId, userId, async (tx) => {
        const { row, ticket } = await lockedTicket(tx, creatorId, orderId);
        // Said already, the same tap twice: as it stands.
        if (ticket.infos.at(-1)?.answer === answer) return row;
        if (row.state !== 'awaiting_creator' || infoWanted(ticket) === null) throw new TicketMoved();
        const next: CustomTicket = {
          ...ticket,
          infos: ticket.infos.map((info) => (info.answer === null ? { ...info, answer } : info)),
        };
        const [after] = await tx
          .update(customOrders)
          .set({ ticket: next, updatedAt: now })
          .where(eq(customOrders.id, orderId))
          .returning();
        return after;
      });
      const view = viewOrThrow(informed, userId, await momentAfter(creatorId, now), {
        flags: {},
        delays: null,
      });
      // She asked, he answered: what rang for the ticket rings for the answer too.
      if (view.readAt === null)
        await ringHer(creatorId, { orderId, about: { answers: view.ticket.infos.length } }, now);
      return view;
    },

    rebook: async (creatorId, actor, orderId, startsAt, now) => {
      const { userId } = actor;
      const [delays, readAt] = await Promise.all([
        gridOf(creatorId).then((grid) => grid?.delays ?? null),
        momentAfter(creatorId, now),
      ]);
      const read = () =>
        withTenantMember(db, creatorId, userId, async (tx) => {
          const { row, ticket } = await lockedTicket(tx, creatorId, orderId);
          return { row, ticket, flags: await flagsOf(tx, row.fanId) };
        });
      const before = await read();
      const { content } = before.ticket;
      // The same tap twice: agreed already.
      if (before.row.camStartsAt?.getTime() === Date.parse(startsAt))
        return viewOrThrow(before.row, userId, readAt, { flags: before.flags, delays });
      if (content.kind !== 'cam') throw new TicketMoved();
      if (unreachable(before.flags)) throw new TicketFanPaused();
      if (before.row.state !== 'deposit_paid' || before.row.camStartsAt !== null) throw new TicketMoved();
      // Only where a cam that long really fits in what she opened: she said yes to the cam, not to any hour.
      await slotOrThrow(creatorId, userId, { ...content, startsAt }, now);
      const hour = new Date(startsAt).toISOString();
      const view = await withTenantMember(db, creatorId, userId, async (tx) => {
        const { row, ticket } = await lockedTicket(tx, creatorId, orderId);
        if (row.state !== 'deposit_paid' || row.camStartsAt !== null) throw new TicketMoved();
        const cam = await bookCam(tx, agenda, creatorId, orderId, content.minutes, now, hour);
        if (!('camStartsAt' in cam)) throw new TicketSlotGone();
        const [after] = await tx
          .update(customOrders)
          .set({ ...cam, ticket: { ...ticket, herStartsAt: hour }, updatedAt: now })
          .where(eq(customOrders.id, orderId))
          .returning();
        await audit(tx, actor, 'custom_order.cam_time', orderId, { by: 'team' });
        return viewOrThrow(after, userId, readAt, { flags: before.flags, delays });
      });
      // She did not choose this hour: she knows it now, not at her reminder.
      await ringHer(creatorId, { orderId, about: { hour } }, now);
      return view;
    },

    withdraw: (creatorId, actor, orderId, now) =>
      withTenantMember(db, creatorId, actor.userId, async (tx) => {
        const { row } = await lockedTicket(tx, creatorId, orderId);
        const state = CustomOrderStateSchema.parse(row.state);
        if (state === 'cancelled') return;
        if (state !== 'awaiting_creator' || row.askedBy !== actor.userId) throw new TicketMoved();
        await tx
          .update(customOrders)
          .set({ state: 'cancelled', updatedAt: now })
          .where(eq(customOrders.id, orderId));
        await audit(tx, actor, 'custom_order.move', orderId, { from: state, to: 'cancelled' });
      }),
  };
}
