import {
  AuditEntryIdSchema,
  CustomFormatSchema,
  CustomOrderIdSchema,
  EVENT_PAYLOADS,
  EventIdSchema,
  FanFlagsSchema,
  newId,
  type CreatorId,
  type JobPayload,
} from '@impera/contracts';
import { and, eq, schema, withTenant, type Database, type Transaction } from '@impera/db';

import { needsCamSlot } from '../../domain/cam';

import { bookCam, type CamAgenda } from './agency-store';

const { auditLog, customOrders, domainEvents, fans, platformSales } = schema;

/**
 * What one tip of his did to his orders (ADR 0159 § 5, Charles 06/12/2026). Only `recognized` moves an order; every
 * other outcome leaves it to a person, who still has « Acompte reçu » by hand. Logged by name, never with an amount.
 */
export type DepositOutcome =
  | 'recognized'
  | 'refund_told'
  | 'refund_not_a_deposit'
  | 'already_taken'
  | 'no_fan'
  | 'fan_flagged'
  | 'no_order'
  | 'several_orders'
  | 'no_deposit_asked'
  | 'before_her_yes'
  | 'other_currency'
  | 'too_low';

/**
 * A fan whose age is in doubt, reported, whose sales are frozen or who is not to be contacted: no order of his moves
 * by itself, whatever he pays (Sécurité, 06/12/2026).
 */
function isFlagged(raw: unknown): boolean {
  const parsed = FanFlagsSchema.safeParse(raw);
  // A flag the contract cannot read is a reason to wait for a person, never to go on.
  if (!parsed.success) return true;
  const flags = parsed.data;
  return (
    flags.ageDisputed !== undefined ||
    flags.minorReport !== undefined ||
    flags.salesFrozen !== undefined ||
    flags.doNotContact === true
  );
}

async function told(
  tx: Transaction,
  creatorId: CreatorId,
  type: 'custom_order_deposit_recognized' | 'custom_order_deposit_refunded',
  orderId: string,
  correlationId: string,
): Promise<void> {
  await tx.insert(domainEvents).values({
    id: newId(EventIdSchema),
    creatorId,
    type,
    payload: EVENT_PAYLOADS[type].parse({ orderId: CustomOrderIdSchema.parse(orderId) }),
    actor: 'system',
    correlationId,
  });
}

/** His refunded tip: the order it paid, if any, is told to the agency; nothing moves by itself. */
async function onRefund(
  tx: Transaction,
  payload: JobPayload<'custom_orders.deposit'>,
): Promise<DepositOutcome> {
  const [order] = await tx
    .select({ id: customOrders.id })
    .from(customOrders)
    .innerJoin(platformSales, eq(platformSales.id, customOrders.depositSaleId))
    .where(
      and(
        eq(customOrders.creatorId, payload.creatorId),
        eq(platformSales.platformAccountId, payload.platformAccountId),
        eq(platformSales.platformSaleId, payload.platformSaleId),
        eq(platformSales.event, 'sale'),
      ),
    );
  if (order === undefined) return 'refund_not_a_deposit';
  await told(tx, payload.creatorId, 'custom_order_deposit_refunded', order.id, payload.correlationId);
  return 'refund_told';
}

/**
 * `custom_orders.deposit`: his tip, read in the register, is the deposit of his one order she said yes to when it
 * came after her yes, in euros, and covers what she asks (ADR 0159 § 5). Then, under her RLS and in one transaction:
 * the order moves to « Acompte reçu », a call or a video call takes its slot in her dispos cam (none: a person fixes
 * the hour), the audit says the code did it, and the agency is told. One tip pays one order (`deposit_sale_id`
 * unique); a replay finds it taken and does nothing.
 */
export async function readDeposit(
  db: Database,
  agenda: CamAgenda,
  payload: JobPayload<'custom_orders.deposit'>,
  now: Date,
): Promise<DepositOutcome> {
  return withTenant(db, payload.creatorId, async (tx): Promise<DepositOutcome> => {
    if (payload.event === 'refund') return onRefund(tx, payload);

    const [taken] = await tx
      .select({ id: customOrders.id })
      .from(customOrders)
      .where(eq(customOrders.depositSaleId, payload.saleId));
    if (taken !== undefined) return 'already_taken';

    const [fan] = await tx
      .select({ id: fans.id, flags: fans.flags })
      .from(fans)
      .where(
        and(
          eq(fans.creatorId, payload.creatorId),
          eq(fans.platformAccountId, payload.platformAccountId),
          eq(fans.platformFanId, payload.platformFanId),
        ),
      );
    if (fan === undefined) return 'no_fan';
    if (isFlagged(fan.flags)) return 'fan_flagged';

    // Two tips of his at once wait for each other: the second sees the order already paid.
    const open = await tx
      .select({
        id: customOrders.id,
        format: customOrders.format,
        minutes: customOrders.minutes,
        depositMinor: customOrders.depositMinor,
        decidedAt: customOrders.decidedAt,
      })
      .from(customOrders)
      .where(
        and(
          eq(customOrders.creatorId, payload.creatorId),
          eq(customOrders.fanId, fan.id),
          eq(customOrders.state, 'creator_yes'),
        ),
      )
      .for('update');
    const [order] = open;
    if (order === undefined) return 'no_order';
    if (open.length > 1) return 'several_orders';
    if (order.depositMinor === null) return 'no_deposit_asked';
    if (order.decidedAt === null || order.decidedAt.getTime() >= new Date(payload.occurredAt).getTime())
      return 'before_her_yes';
    // Her grid is in euros: a tip in another currency is never compared with it.
    if (payload.currency !== 'EUR') return 'other_currency';
    if (payload.grossInclVatMinor < order.depositMinor) return 'too_low';

    const format = CustomFormatSchema.nullable().parse(order.format);
    const cam =
      needsCamSlot(format) && order.minutes !== null
        ? await bookCam(tx, agenda, payload.creatorId, order.minutes, now)
        : {};
    await tx
      .update(customOrders)
      .set({ ...cam, state: 'deposit_paid', depositSaleId: payload.saleId, updatedAt: now })
      .where(and(eq(customOrders.id, order.id), eq(customOrders.state, 'creator_yes')));
    // The audit says the code moved it on a tip, never the amount (methods of the agency).
    await tx.insert(auditLog).values({
      id: newId(AuditEntryIdSchema),
      userId: null,
      action: 'custom_order.move',
      entity: 'custom_order',
      entityId: order.id,
      ip: null,
      details: {
        from: 'creator_yes',
        to: 'deposit_paid',
        by: 'tip',
        ...('camStartsAt' in cam && { cam: true }),
      },
    });
    await told(tx, payload.creatorId, 'custom_order_deposit_recognized', order.id, payload.correlationId);
    return 'recognized';
  });
}
