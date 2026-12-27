import { DropStateSchema } from '@impera/contracts';
import { inArray, schema, withTenantJob, type Database } from '@impera/db';

import { orderAnswer, type OrderAnswer, type OrderDrop } from '../../domain/drops';

const { contentDrops } = schema;

/**
 * What she dropped for each of these fans' orders, by order id; an order with nothing to say is absent. Under her tenant
 * as the job that reads what she dropped (`drop_media`): the orders' own module asks it, whoever reads the order.
 */
export async function orderAnswers(
  db: Database,
  creatorId: string,
  orderIds: readonly string[],
): Promise<ReadonlyMap<string, OrderAnswer>> {
  if (orderIds.length === 0) return new Map();
  const rows = await withTenantJob(db, creatorId, 'drop_media', (tx) =>
    tx
      .select({
        id: contentDrops.id,
        orderId: contentDrops.customOrderId,
        state: contentDrops.state,
        blockedReason: contentDrops.blockedReason,
        redoSentence: contentDrops.redoSentence,
        withdrawnAt: contentDrops.withdrawnAt,
        updatedAt: contentDrops.updatedAt,
      })
      .from(contentDrops)
      .where(inArray(contentDrops.customOrderId, [...orderIds])),
  );
  const dropsOf = new Map<string, OrderDrop[]>();
  for (const row of rows) {
    if (row.orderId === null) continue;
    const list = dropsOf.get(row.orderId) ?? [];
    list.push({ ...row, state: DropStateSchema.parse(row.state) });
    dropsOf.set(row.orderId, list);
  }
  return new Map([...dropsOf].map(([orderId, drops]) => [orderId, orderAnswer(drops)] as const));
}
