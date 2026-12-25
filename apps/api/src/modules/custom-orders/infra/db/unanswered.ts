import {
  CreatorIdSchema,
  CustomFormatSchema,
  CustomOrderIdSchema,
  CustomOrderStateSchema,
  EVENT_PAYLOADS,
  EventIdSchema,
  newId,
  StoredCustomPriceGridSchema,
} from '@impera/contracts';
import { and, eq, inArray, schema, sql, withAdmin, withTenant, type Database } from '@impera/db';

import { unreachable } from '../../domain/cam';
import { isOverdue } from '../../domain/delivery';
import { unansweredOrders } from '../../domain/unanswered';

import type { OrderDrops } from './agency-store';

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
      .select({ id: orders.id, creatorId: orders.creatorId, flags: schema.fans.flags })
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
        }),
        actor: 'system',
        correlationId,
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
 * her tenant on `db`. Returns how many were told.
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
  const grids = schema.customPriceGrids;
  // Already told once: never read again, the outbox is not asked every five minutes.
  const untold = (type: 'custom_order_unanswered' | 'custom_order_late') =>
    sql`not exists (select 1 from ${schema.domainEvents} e where e.type = ${type} and e.payload->>'orderId' = ${orders.id}::text)`;
  return {
    run: async (now, correlationId) =>
      (await pauseCams(adminDb, db, now, correlationId)) +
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
        // Her grid in force: the latest version of each.
        const latest = await tx
          .selectDistinctOn([grids.creatorId], { creatorId: grids.creatorId, grid: grids.grid })
          .from(grids)
          .where(inArray(grids.creatorId, creatorIds))
          .orderBy(grids.creatorId, sql`${grids.version} desc`);
        const delaysOf = new Map(
          latest.map((row) => {
            const grid = StoredCustomPriceGridSchema.safeParse(row.grid);
            return [row.creatorId, grid.success ? grid.data.delays : null] as const;
          }),
        );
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
