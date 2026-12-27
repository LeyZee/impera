import {
  AuditEntryIdSchema,
  CreatorIdSchema,
  CustomFormatSchema,
  CustomOrderIdSchema,
  CustomOrderStateSchema,
  EVENT_PAYLOADS,
  EventIdSchema,
  newId,
  StoredCustomPriceGridSchema,
  type CustomOrderDelays,
} from '@impera/contracts';
import {
  and,
  eq,
  inArray,
  schema,
  sql,
  withAdmin,
  withTenant,
  type Database,
  type Transaction,
} from '@impera/db';

import { unreachable } from '../../domain/cam';
import { isOverdue } from '../../domain/delivery';
import { payByOf } from '../../domain/payment';
import { unansweredOrders } from '../../domain/unanswered';

import { ticketHour, type OrderDrops } from './agency-store';

/**
 * A paid cam still to come with such a fan is paused (Charles 18/12/2026, « Mettre en pause, tu décides »): its slot
 * is freed, so it leaves her agenda, and the agency is told (`custom_order_held`, why `paused`) to decide of a refund.
 * Nothing else moves. The admin connection only reads who; each order is written under its creator's tenant, and only
 * while its slot is still there, so two runs tell once, and a slot the agency places again is paused and told again.
 * Returns how many were told.
 */
async function pauseCams(adminDb: Database, db: Database, now: Date, correlationId: string): Promise<number> {
  const orders = schema.customOrders;
  const coming = await withAdmin(adminDb, (tx) =>
    tx
      .select({
        id: orders.id,
        creatorId: orders.creatorId,
        startsAt: orders.camStartsAt,
        flags: schema.fans.flags,
      })
      .from(orders)
      .innerJoin(schema.fans, eq(schema.fans.id, orders.fanId))
      .where(
        and(eq(orders.state, 'deposit_paid'), sql`${orders.camStartsAt} > ${now.toISOString()}::timestamptz`),
      ),
  );
  let told = 0;
  for (const cam of coming.filter((row) => unreachable(row.flags))) {
    const creatorId = CreatorIdSchema.parse(cam.creatorId);
    told += await withTenant(db, creatorId, async (tx) => {
      const freed = await tx
        .update(orders)
        .set({ camStartsAt: null, camEndsAt: null, updatedAt: now })
        .where(
          and(
            eq(orders.id, cam.id),
            eq(orders.creatorId, creatorId),
            eq(orders.state, 'deposit_paid'),
            sql`${orders.camStartsAt} > ${now.toISOString()}::timestamptz`,
          ),
        )
        .returning({ id: orders.id });
      if (freed.length === 0) return 0;
      await tx.insert(schema.domainEvents).values({
        id: newId(EventIdSchema),
        creatorId,
        type: 'custom_order_held',
        payload: EVENT_PAYLOADS.custom_order_held.parse({
          orderId: CustomOrderIdSchema.parse(cam.id),
          why: 'paused',
          ...(cam.startsAt !== null && { startsAt: cam.startsAt.toISOString() }),
        }),
        actor: 'system',
        correlationId,
      });
      return 1;
    });
  }
  return told;
}

/** The delays of each creator, from her grid in force (its latest version); null for a grid that cannot be read. */
async function delaysIn(
  tx: Transaction,
  creatorIds: readonly string[],
): Promise<ReadonlyMap<string, CustomOrderDelays | null>> {
  const grids = schema.customPriceGrids;
  if (creatorIds.length === 0) return new Map();
  const latest = await tx
    .selectDistinctOn([grids.creatorId], { creatorId: grids.creatorId, grid: grids.grid })
    .from(grids)
    .where(inArray(grids.creatorId, [...creatorIds]))
    .orderBy(grids.creatorId, sql`${grids.version} desc`);
  return new Map(
    latest.map((row) => {
      const grid = StoredCustomPriceGridSchema.safeParse(row.grid);
      return [row.creatorId, grid.success ? grid.data.delays : null] as const;
    }),
  );
}

/**
 * An order she said yes to that he has not paid in time closes by itself (Charles, 25/12/2026): « Temps pour payer »,
 * and never past the hour agreed for a cam. Nothing is written to him; paid after all, it opens again (`readDeposit`).
 * Written under her tenant, and only while it still waits for that same yes. Returns how many closed.
 */
async function closeUnpaid(adminDb: Database, db: Database, now: Date): Promise<number> {
  const orders = schema.customOrders;
  const due = await withAdmin(adminDb, async (tx) => {
    const waiting = await tx
      .select({
        id: orders.id,
        creatorId: orders.creatorId,
        depositMinor: orders.depositMinor,
        decidedAt: orders.decidedAt,
        ticket: orders.ticket,
      })
      .from(orders)
      .innerJoin(schema.creators, eq(schema.creators.id, orders.creatorId))
      .where(
        and(
          eq(orders.state, 'creator_yes'),
          sql`${schema.creators.archivedAt} is null`,
          sql`${orders.depositMinor} is not null`,
        ),
      );
    const delays = await delaysIn(tx, [...new Set(waiting.map((order) => order.creatorId))]);
    return waiting.filter((order) => {
      const hour = ticketHour(order.ticket);
      const payBy = payByOf(
        { ...order, state: 'creator_yes', hour: hour === null ? null : new Date(hour) },
        delays.get(order.creatorId)?.payMinutes ?? null,
      );
      return payBy !== null && payBy <= now;
    });
  });
  let closed = 0;
  for (const order of due) {
    const creatorId = CreatorIdSchema.parse(order.creatorId);
    closed += await withTenant(db, creatorId, async (tx) => {
      const [current] = await tx
        .select({ state: orders.state, decidedAt: orders.decidedAt })
        .from(orders)
        .where(and(eq(orders.id, order.id), eq(orders.creatorId, creatorId)))
        .for('update');
      if (current?.state !== 'creator_yes' || current.decidedAt?.getTime() !== order.decidedAt?.getTime())
        return 0;
      await tx
        .update(orders)
        .set({ state: 'expired', updatedAt: now })
        .where(and(eq(orders.id, order.id), eq(orders.creatorId, creatorId)));
      await tx.insert(schema.auditLog).values({
        id: newId(AuditEntryIdSchema),
        userId: null,
        action: 'custom_order.move',
        entity: 'custom_order',
        entityId: order.id,
        ip: null,
        details: { from: 'creator_yes', to: 'expired', by: 'unpaid' },
      });
      return 1;
    });
  }
  return closed;
}

/**
 * A paid cam that is over and of which she has said nothing past her « Temps pour répondre »: the agency is told once
 * (`custom_order_held`, why `unsaid`). Nothing moves: she, or a person of the agency, says how it went. The admin
 * connection only reads which; each is told under its creator's tenant.
 */
async function unsaidCams(
  adminDb: Database,
  db: Database,
  now: Date,
  correlationId: string,
): Promise<number> {
  const orders = schema.customOrders;
  const { domainEvents } = schema;
  // Told once for that hour: one agreed since, and over too, is told in its turn.
  const unsaid = and(
    eq(orders.state, 'deposit_paid'),
    sql`${orders.camEndsAt} <= ${now.toISOString()}::timestamptz`,
    sql`not exists (
      select 1 from ${domainEvents} e
      where e.type = 'custom_order_held' and e.payload->>'orderId' = ${orders.id}::text
        and e.payload->>'why' = 'unsaid' and e.created_at >= ${orders.camEndsAt}
    )`,
  );
  const late = await withAdmin(adminDb, async (tx) => {
    const over = await tx
      .select({ id: orders.id, creatorId: orders.creatorId, endsAt: orders.camEndsAt })
      .from(orders)
      .innerJoin(schema.creators, eq(schema.creators.id, orders.creatorId))
      .where(and(unsaid, sql`${schema.creators.archivedAt} is null`));
    const delays = await delaysIn(tx, [...new Set(over.map((order) => order.creatorId))]);
    return over.filter(({ creatorId, endsAt }) => {
      const hours = delays.get(creatorId)?.answerHours ?? null;
      return endsAt !== null && hours !== null && endsAt.getTime() + hours * 3_600_000 <= now.getTime();
    });
  });
  let told = 0;
  for (const order of late) {
    const creatorId = CreatorIdSchema.parse(order.creatorId);
    told += await withTenant(db, creatorId, async (tx) => {
      // Read again under her tenant: she may have said it, or the hour have moved, since.
      const [current] = await tx
        .select({ endsAt: orders.camEndsAt })
        .from(orders)
        .where(and(eq(orders.id, order.id), eq(orders.creatorId, creatorId), unsaid))
        .for('update');
      if (current?.endsAt?.getTime() !== order.endsAt?.getTime()) return 0;
      await tx.insert(domainEvents).values({
        id: newId(EventIdSchema),
        creatorId,
        type: 'custom_order_held',
        payload: EVENT_PAYLOADS.custom_order_held.parse({
          orderId: CustomOrderIdSchema.parse(order.id),
          why: 'unsaid',
        }),
        actor: 'system',
        correlationId,
        createdAt: now,
      });
      return 1;
    });
  }
  return told;
}

/** Those of these orders whose drop has not reached the agency: hers done, what is left is the agency's to send. */
async function notDropped<T extends { readonly id: string; readonly creatorId: string }>(
  drops: OrderDrops,
  orders: readonly T[],
): Promise<T[]> {
  const kept: T[] = [];
  for (const creatorId of new Set(orders.map((order) => order.creatorId))) {
    const hers = orders.filter((order) => order.creatorId === creatorId);
    const answers = await drops.answers(
      CreatorIdSchema.parse(creatorId),
      hers.map((order) => CustomOrderIdSchema.parse(order.id)),
    );
    kept.push(
      ...hers.filter((order) => answers.get(CustomOrderIdSchema.parse(order.id))?.drop?.ready !== true),
    );
  }
  return kept;
}

/**
 * `custom_orders.unanswered` (audit des workflows du 06/12, point 1), on the admin connection: every fan's order of a
 * creator not archived that waits for her answer past her « Temps pour répondre » publishes `custom_order_unanswered`
 * once (index `domain_events_custom_order_unanswered_unique`), and every made order of hers to do past her « Délai de
 * livraison » publishes `custom_order_late` once (`overdue`, index `domain_events_custom_order_late_unique`, shared
 * with her own « Je n'y arriverai pas à temps »), so a run again publishes nothing new. The alert router (ADR 0150)
 * tells the owner and the managers who follow her; never a chatter. It writes nothing but the outbox: the order stays
 * where it is. The same run pauses a paid cam with a fan she is no longer pushed towards (`pauseCams`), written under
 * her tenant on `db`, closes the orders he has not paid in time (`closeUnpaid`), and tells of the cams that are over and
 * unsaid (`unsaidCams`). Returns how many were told or closed.
 */
export function createUnansweredCheck(
  adminDb: Database,
  db: Database,
  drops: OrderDrops,
): {
  run(now: Date, correlationId: string): Promise<number>;
} {
  const orders = schema.customOrders;
  const creators = schema.creators;
  // Already told once: never read again, the outbox is not asked every five minutes.
  const untold = (type: 'custom_order_unanswered' | 'custom_order_late') =>
    sql`not exists (select 1 from ${schema.domainEvents} e where e.type = ${type} and e.payload->>'orderId' = ${orders.id}::text)`;
  return {
    run: async (now, correlationId) =>
      (await closeUnpaid(adminDb, db, now)) +
      (await pauseCams(adminDb, db, now, correlationId)) +
      (await unsaidCams(adminDb, db, now, correlationId)) +
      (await withAdmin(adminDb, async (tx) => {
        const waiting = await tx
          .select({
            id: orders.id,
            creatorId: orders.creatorId,
            updatedAt: orders.updatedAt,
            urgent: sql<boolean>`coalesce(${orders.ticket}->>'urgent' = 'true', false)`,
          })
          .from(orders)
          .innerJoin(creators, eq(creators.id, orders.creatorId))
          .where(
            and(
              eq(orders.state, 'awaiting_creator'),
              sql`${creators.archivedAt} is null`,
              untold('custom_order_unanswered'),
            ),
          )
          .orderBy(orders.updatedAt, orders.id);
        const made = await tx
          .select({
            id: orders.id,
            creatorId: orders.creatorId,
            state: orders.state,
            format: orders.format,
            depositMinor: orders.depositMinor,
            decidedAt: orders.decidedAt,
            updatedAt: orders.updatedAt,
          })
          .from(orders)
          .innerJoin(creators, eq(creators.id, orders.creatorId))
          .where(
            and(
              inArray(orders.state, ['deposit_paid', 'creator_yes']),
              sql`${creators.archivedAt} is null`,
              untold('custom_order_late'),
            ),
          )
          .orderBy(orders.updatedAt, orders.id);
        const creatorIds = [...new Set([...waiting, ...made].map((order) => order.creatorId))];
        if (creatorIds.length === 0) return 0;
        const delaysOf = await delaysIn(tx, creatorIds);
        const answerHoursOf = new Map(
          creatorIds.map((id) => [id, delaysOf.get(id)?.answerHours ?? null] as const),
        );
        const past = made.filter((order) => {
          const state = CustomOrderStateSchema.parse(order.state);
          const format = CustomFormatSchema.safeParse(order.format);
          return isOverdue(
            { ...order, state, format: format.success ? format.data : null },
            delaysOf.get(order.creatorId)?.deliveryDays ?? null,
            now,
          );
        });
        const overdue = await notDropped(drops, past);
        const told = [
          ...unansweredOrders(waiting, answerHoursOf, now).map((order) => ({
            creatorId: order.creatorId,
            type: 'custom_order_unanswered' as const,
            payload: EVENT_PAYLOADS.custom_order_unanswered.parse({
              orderId: CustomOrderIdSchema.parse(order.id),
            }),
          })),
          ...overdue.map((order) => ({
            creatorId: order.creatorId,
            type: 'custom_order_late' as const,
            payload: EVENT_PAYLOADS.custom_order_late.parse({
              orderId: CustomOrderIdSchema.parse(order.id),
              by: 'overdue',
            }),
          })),
        ];
        let published = 0;
        for (const event of told) {
          const rows = await tx
            .insert(schema.domainEvents)
            .values({ id: newId(EventIdSchema), ...event, actor: 'system', correlationId })
            .onConflictDoNothing()
            .returning({ id: schema.domainEvents.id });
          published += rows.length;
        }
        return published;
      })),
  };
}
