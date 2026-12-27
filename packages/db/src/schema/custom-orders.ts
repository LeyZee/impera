import { CUSTOM_ORDER_STATES } from '@impera/contracts';
import { sql } from 'drizzle-orm';
import {
  check,
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  unique,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

import { user } from './auth';
import {
  closedToCreator,
  createdAt,
  enumCheck,
  enumText,
  id,
  tenantPolicy,
  timestampTz,
  updatedAt,
} from './columns';
import { conversations } from './conversations';
import { fans } from './fans';
import { creators } from './tenancy';

/*
 * His custom orders (ADR 0159 § A): what the agent understood of his request, turn after turn, before and after her
 * yes. One open order per fan at most (`gathering` or `awaiting_creator`). Written by the agent's turn under her RLS
 * (`withTenant`), never by the service role; her own account reads nothing yet (her yes comes with the next lot). The
 * boxes hold what the brain read, never his message: each detail is short and checked by the contract on the way in.
 */

export const customOrders = pgTable(
  'custom_orders',
  {
    id: id(),
    creatorId: uuid('creator_id')
      .notNull()
      .references(() => creators.id, { onDelete: 'cascade' }),
    fanId: uuid('fan_id').notNull(),
    state: enumText('state').notNull(),
    format: text('format'),
    supplements: jsonb('supplements')
      .notNull()
      .default(sql`'[]'::jsonb`),
    minutes: integer('minutes'),
    details: jsonb('details')
      .notNull()
      .default(sql`'{}'::jsonb`),
    questionsAsked: integer('questions_asked').notNull().default(0),
    /** The card for her once ready (`custom_order_card_ready`), null before. */
    card: jsonb('card'),
    /** His last message this order took in: the same message read twice changes nothing (idempotence). */
    lastInboundMessageId: text('last_inbound_message_id').notNull(),
    /** Her price, entered by the owner with her yes (ADR 0159 § A.3); null before. */
    priceMinor: integer('price_minor'),
    /** What he pays before she starts, set with her price (`customDepositMinor`); null when paid at delivery. */
    depositMinor: integer('deposit_minor'),
    /** Who entered her answer, and when. */
    decidedBy: text('decided_by').references(() => user.id, { onDelete: 'set null' }),
    decidedAt: timestampTz('decided_at'),
    /** A call's or a video call's slot in her dispos cam, booked by the code with his full payment (ADR 0159 § 5). */
    camStartsAt: timestampTz('cam_starts_at'),
    camEndsAt: timestampTz('cam_ends_at'),
    /** How often he missed his cam (« Il n'est pas venu »): never refunded, another slot while her reports allow. */
    camNoShows: integer('cam_no_shows').notNull().default(0),
    /**
     * The register's line of his tip that was read as this order's deposit (ADR 0159 § 5, Charles 06/12/2026): set by
     * the code alone, never by a person; `null` when nobody or a person said « Acompte reçu ». One tip, one order.
     */
    depositSaleId: uuid('deposit_sale_id'),
    /** « Pour lui seul » (ADR 0211): what a chatter wrote for her, box by box; null for an order Lyah gathered. */
    ticket: jsonb('ticket'),
    /** Where he asked it, for whoever has the fan next. */
    conversationId: uuid('conversation_id').references(() => conversations.id, { onDelete: 'set null' }),
    askedBy: text('asked_by').references(() => user.id, { onDelete: 'set null' }),
    /** The name the team knows him by (ADR 0023); never read in her account. */
    askedByName: text('asked_by_name'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    enumCheck('custom_orders', t.state, CUSTOM_ORDER_STATES),
    check('custom_orders_questions_asked_check', sql`${t.questionsAsked} >= 0`),
    check('custom_orders_minutes_check', sql`${t.minutes} is null or ${t.minutes} >= 1`),
    check('custom_orders_supplements_check', sql`jsonb_typeof(${t.supplements}) = 'array'`),
    check('custom_orders_details_check', sql`jsonb_typeof(${t.details}) = 'object'`),
    check('custom_orders_price_check', sql`${t.priceMinor} is null or ${t.priceMinor} >= 100`),
    check(
      'custom_orders_deposit_check',
      sql`${t.depositMinor} is null or (${t.priceMinor} is not null and ${t.depositMinor} between 0 and ${t.priceMinor})`,
    ),
    check(
      'custom_orders_cam_check',
      sql`(${t.camStartsAt} is null and ${t.camEndsAt} is null) or ${t.camEndsAt} > ${t.camStartsAt}`,
    ),
    check('custom_orders_card_check', sql`${t.card} is null or jsonb_typeof(${t.card}) = 'object'`),
    check(
      'custom_orders_ticket_check',
      sql`(${t.ticket} is null and ${t.askedByName} is null) or (${t.ticket} is not null and jsonb_typeof(${t.ticket}) = 'object' and ${t.askedByName} is not null)`,
    ),
    uniqueIndex('custom_orders_open_per_fan')
      .on(t.creatorId, t.fanId)
      .where(sql`${t.state} in ('gathering', 'awaiting_creator')`),
    uniqueIndex('custom_orders_deposit_sale_unique')
      .on(t.depositSaleId)
      .where(sql`${t.depositSaleId} is not null`),
    index('custom_orders_fan_message').on(t.creatorId, t.fanId, t.lastInboundMessageId),
    // Named with its creator by her drop that answers it (`content_drops_custom_order_fk`).
    unique('custom_orders_creator_unique').on(t.id, t.creatorId),
    // His creator's own fan, never another's: the RLS checks `creator_id`, this ties the fan to it.
    foreignKey({
      name: 'custom_orders_fan_creator_fk',
      columns: [t.fanId, t.creatorId],
      foreignColumns: [fans.id, fans.creatorId],
    }).onDelete('cascade'),
    tenantPolicy(t.creatorId),
    closedToCreator(),
  ],
);
