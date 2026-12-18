import {
  CustomOrderIdSchema,
  EVENT_PAYLOADS,
  EventIdSchema,
  newId,
  StoredCustomPriceGridSchema,
} from '@impera/contracts';
import { and, eq, inArray, schema, sql, withAdmin, type Database } from '@impera/db';

import { unansweredOrders } from '../../domain/unanswered';

/**
 * `custom_orders.unanswered` (audit des workflows du 06/12, point 1), on the admin connection: every fan's order of a
 * creator not archived that waits for her answer past her « Temps pour répondre » publishes `custom_order_unanswered`
 * once (index `domain_events_custom_order_unanswered_unique`), so a run again publishes nothing new. The alert router
 * (ADR 0150) tells the owner and the managers who follow her; never a chatter. It writes nothing but the outbox: the
 * order stays where it is, a person answers with her or for her. Returns how many were new.
 */
export function createUnansweredCheck(adminDb: Database): {
  run(now: Date, correlationId: string): Promise<number>;
} {
  const orders = schema.customOrders;
  const creators = schema.creators;
  const grids = schema.customPriceGrids;
  return {
    run: (now, correlationId) =>
      withAdmin(adminDb, async (tx) => {
        const waiting = await tx
          .select({ id: orders.id, creatorId: orders.creatorId, updatedAt: orders.updatedAt })
          .from(orders)
          .innerJoin(creators, eq(creators.id, orders.creatorId))
          .where(
            and(
              eq(orders.state, 'awaiting_creator'),
              sql`${creators.archivedAt} is null`,
              // Already told once: never read again, the outbox is not asked every five minutes.
              sql`not exists (select 1 from ${schema.domainEvents} e where e.type = 'custom_order_unanswered' and e.payload->>'orderId' = ${orders.id}::text)`,
            ),
          )
          .orderBy(orders.updatedAt, orders.id);
        if (waiting.length === 0) return 0;
        const creatorIds = [...new Set(waiting.map((order) => order.creatorId))];
        // Her grid in force: the latest version of each.
        const latest = await tx
          .selectDistinctOn([grids.creatorId], { creatorId: grids.creatorId, grid: grids.grid })
          .from(grids)
          .where(inArray(grids.creatorId, creatorIds))
          .orderBy(grids.creatorId, sql`${grids.version} desc`);
        const answerHoursOf = new Map(
          latest.map((row) => {
            const grid = StoredCustomPriceGridSchema.safeParse(row.grid);
            return [row.creatorId, grid.success ? grid.data.delays.answerHours : null] as const;
          }),
        );
        let published = 0;
        for (const order of unansweredOrders(waiting, answerHoursOf, now)) {
          const rows = await tx
            .insert(schema.domainEvents)
            .values({
              id: newId(EventIdSchema),
              creatorId: order.creatorId,
              type: 'custom_order_unanswered',
              payload: EVENT_PAYLOADS.custom_order_unanswered.parse({
                orderId: CustomOrderIdSchema.parse(order.id),
              }),
              actor: 'system',
              correlationId,
            })
            .onConflictDoNothing()
            .returning({ id: schema.domainEvents.id });
          published += rows.length;
        }
        return published;
      }),
  };
}
