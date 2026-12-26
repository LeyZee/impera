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
import { and, eq, inArray, schema, sql, withTenant, type Database, type Transaction } from '@impera/db';

import { needsCamSlot } from '../../domain/cam';
import { stillHis } from '../../domain/payment';

import { bookCam, ticketHour, type CamAgenda } from './agency-store';

const { auditLog, conversationEvents, conversations, customOrders, domainEvents, fans, platformSales } =
  schema;

/**
 * What one tip of his did to his orders (ADR 0159 § 5, Charles 06/12/2026). Only `recognized` moves an order; every
 * other outcome leaves it to a person, who still has « Acompte reçu » by hand. Logged by name, never with an amount.
 */
export type DepositOutcome =
  | 'recognized'
  | 'refund_told'
  | 'refund_already_told'
  | 'no_line'
  | 'refunded'
  | 'age_hold'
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

/**
 * A conversation of his still held by a handoff for his age (ADR 0178 § 2): a `handoff_requested` of cause `minor` is
 * the last word on the hand there. The same condition as the card's reading leaves out (revue Sécurité du 06/12): it
 * may exist without `ageDisputed`, and nothing is sold to a fan who may be a minor.
 */
async function heldForAge(tx: Transaction, fanId: string): Promise<boolean> {
  const [row] = await tx
    .select({ held: sql<boolean>`true` })
    .from(conversations)
    .where(
      and(
        eq(conversations.fanId, fanId),
        sql`coalesce((
          select e.type = 'handoff_requested' and e.payload->>'cause' = 'minor'
          from ${conversationEvents} e
          where e.conversation_id = ${conversations.id}
            and e.type in ('takeover_started', 'takeover_ended', 'handoff_requested')
          order by e.seq desc
          limit 1
        ), false)`,
      ),
    )
    .limit(1);
  return row !== undefined;
}

/**
 * His line as the register holds it, under her RLS, never as the job's payload says it: the job only names it. Null
 * when no such line of hers is in the register (another creator's line is invisible here).
 */
async function lineOf(tx: Transaction, payload: JobPayload<'custom_orders.deposit'>) {
  const [line] = await tx
    .select({
      platformSaleId: platformSales.platformSaleId,
      event: platformSales.event,
      saleType: platformSales.saleType,
      status: platformSales.status,
      currency: platformSales.currency,
      grossMinor: platformSales.grossInclVatMinor,
      platformFanId: platformSales.platformFanId,
      occurredAt: platformSales.occurredAt,
    })
    .from(platformSales)
    .where(
      and(
        eq(platformSales.id, payload.saleId),
        eq(platformSales.creatorId, payload.creatorId),
        eq(platformSales.platformAccountId, payload.platformAccountId),
      ),
    );
  if (line?.saleType !== 'tip' || line.platformFanId === null) return null;
  return { ...line, platformFanId: line.platformFanId };
}

/** Whether the register holds a refund of this tip, read before or after it (two jobs, no order between them). */
async function refundExists(tx: Transaction, accountId: string, platformSaleId: string): Promise<boolean> {
  const [row] = await tx
    .select({ id: platformSales.id })
    .from(platformSales)
    .where(
      and(
        eq(platformSales.platformAccountId, accountId),
        eq(platformSales.platformSaleId, platformSaleId),
        eq(platformSales.event, 'refund'),
      ),
    )
    .limit(1);
  return row !== undefined;
}

async function told(
  tx: Transaction,
  creatorId: CreatorId,
  type: 'custom_order_deposit_recognized' | 'custom_order_deposit_refunded' | 'custom_order_held',
  orderId: string,
  correlationId: string,
): Promise<void> {
  const order = { orderId: CustomOrderIdSchema.parse(orderId) };
  await tx.insert(domainEvents).values({
    id: newId(EventIdSchema),
    creatorId,
    type,
    payload: EVENT_PAYLOADS[type].parse(type === 'custom_order_held' ? { ...order, why: 'no_slot' } : order),
    actor: 'system',
    correlationId,
  });
}

/** His refunded tip: the order it paid, if any, is told to the agency; nothing moves by itself. */
async function onRefund(
  tx: Transaction,
  payload: JobPayload<'custom_orders.deposit'>,
  platformSaleId: string,
): Promise<DepositOutcome> {
  const [order] = await tx
    .select({ id: customOrders.id })
    .from(customOrders)
    .innerJoin(platformSales, eq(platformSales.id, customOrders.depositSaleId))
    .where(
      and(
        eq(customOrders.creatorId, payload.creatorId),
        eq(platformSales.platformAccountId, payload.platformAccountId),
        eq(platformSales.platformSaleId, platformSaleId),
        eq(platformSales.event, 'sale'),
      ),
    );
  if (order === undefined) return 'refund_not_a_deposit';
  // A replay after its commit tells nothing twice.
  const [already] = await tx
    .select({ id: domainEvents.id })
    .from(domainEvents)
    .where(
      and(
        eq(domainEvents.creatorId, payload.creatorId),
        eq(domainEvents.type, 'custom_order_deposit_refunded'),
        sql`${domainEvents.payload}->>'orderId' = ${order.id}`,
      ),
    )
    .limit(1);
  if (already !== undefined) return 'refund_already_told';
  await told(tx, payload.creatorId, 'custom_order_deposit_refunded', order.id, payload.correlationId);
  return 'refund_told';
}

/**
 * `custom_orders.deposit`: his tip, read in the register, is the deposit of his one order she said yes to when it
 * came after her yes, in euros, and covers what she asks (ADR 0159 § 5). Then, under her RLS and in one transaction:
 * the order moves to « Acompte reçu », a call or a video call takes its slot in her dispos cam (none: a person fixes
 * the hour, and is told so when a ticket had agreed one), the audit says the code did it, and the agency is told. One tip pays one order (`deposit_sale_id`
 * unique); a replay finds it taken and does nothing.
 */
export async function readDeposit(
  db: Database,
  agenda: CamAgenda,
  payload: JobPayload<'custom_orders.deposit'>,
  now: Date,
  /** « Paiement en retard », from her grid, out of reach of a tenant's path. */
  latePaymentDays: number | null,
): Promise<DepositOutcome> {
  return withTenant(db, payload.creatorId, async (tx): Promise<DepositOutcome> => {
    const line = await lineOf(tx, payload);
    if (line === null) return 'no_line';
    if (line.event === 'refund') return onRefund(tx, payload, line.platformSaleId);
    if (line.status !== 'paid') return 'no_line';
    // Its refund read first, by its own job: the tip is no deposit any more.
    if (await refundExists(tx, payload.platformAccountId, line.platformSaleId)) return 'refunded';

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
          eq(fans.platformFanId, line.platformFanId),
        ),
      );
    if (fan === undefined) return 'no_fan';
    if (isFlagged(fan.flags)) return 'fan_flagged';
    if (await heldForAge(tx, fan.id)) return 'age_hold';

    // Two tips of his at once wait for each other: the second sees the order already paid.
    // An order that closed because he had not paid is still his for as long as Charles typed.
    const found = await tx
      .select({
        id: customOrders.id,
        state: customOrders.state,
        updatedAt: customOrders.updatedAt,
        format: customOrders.format,
        minutes: customOrders.minutes,
        depositMinor: customOrders.depositMinor,
        ticket: customOrders.ticket,
        decidedAt: customOrders.decidedAt,
      })
      .from(customOrders)
      .where(
        and(
          eq(customOrders.creatorId, payload.creatorId),
          eq(customOrders.fanId, fan.id),
          inArray(customOrders.state, ['creator_yes', 'expired']),
        ),
      )
      .for('update');
    const agreedTo = found.filter((order) => order.state === 'creator_yes');
    const open =
      agreedTo.length > 0
        ? agreedTo
        : found.filter((order) => stillHis(order.updatedAt, line.occurredAt, latePaymentDays));
    const [order] = open;
    if (order === undefined) return 'no_order';
    if (open.length > 1) return 'several_orders';
    if (order.depositMinor === null) return 'no_deposit_asked';
    if (order.decidedAt === null || order.decidedAt.getTime() >= line.occurredAt.getTime())
      return 'before_her_yes';
    // Her grid is in euros: a tip in another currency is never compared with it.
    if (line.currency !== 'EUR') return 'other_currency';
    if (line.grossMinor < order.depositMinor) return 'too_low';

    const format = CustomFormatSchema.nullable().parse(order.format);
    const agreed = ticketHour(order.ticket);
    const cam =
      needsCamSlot(format) && order.minutes !== null
        ? await bookCam(
            tx,
            agenda,
            payload.creatorId,
            CustomOrderIdSchema.parse(order.id),
            order.minutes,
            now,
            agreed,
          )
        : {};
    await tx
      .update(customOrders)
      .set({ ...cam, state: 'deposit_paid', depositSaleId: payload.saleId, updatedAt: now })
      .where(and(eq(customOrders.id, order.id), eq(customOrders.state, order.state)));
    // The audit says the code moved it on a tip, never the amount (methods of the agency).
    await tx.insert(auditLog).values({
      id: newId(AuditEntryIdSchema),
      userId: null,
      action: 'custom_order.move',
      entity: 'custom_order',
      entityId: order.id,
      ip: null,
      details: {
        from: order.state,
        to: 'deposit_paid',
        by: 'tip',
        ...('camStartsAt' in cam && { cam: true }),
      },
    });
    await told(tx, payload.creatorId, 'custom_order_deposit_recognized', order.id, payload.correlationId);
    // He paid for an hour that is past or gone: never silent, a person agrees on another one with him.
    if (agreed !== null && !('camStartsAt' in cam))
      await told(tx, payload.creatorId, 'custom_order_held', order.id, payload.correlationId);
    return 'recognized';
  });
}
