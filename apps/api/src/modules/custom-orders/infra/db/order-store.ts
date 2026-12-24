import {
  CustomDetailsSchema,
  CustomFormatSchema,
  CustomOrderIdSchema,
  camKindOf,
  isPerMinute,
  type CamKind,
  type CustomOrderId,
  OpenCustomOrderSchema,
  newId,
  type CreatorId,
  type FanId,
  type OpenCustomOrder,
} from '@impera/contracts';
import { and, eq, inArray, schema, sql, type Transaction } from '@impera/db';

import type { CustomOrderTurn } from '../../domain/turn';

import { ticketHour } from './agency-store';

const { customOrders } = schema;

/** The states of an order still before her yes: at most one per fan (`custom_orders_open_per_fan`). */
const OPEN_STATES = ['gathering', 'awaiting_creator'] as const;

/** @public What the agent's turn hands in to keep its decision about his order. */
export interface CustomOrderRecord {
  readonly creatorId: CreatorId;
  readonly fanId: FanId;
  /** His last message the turn took in (platform id): the same message recorded twice changes nothing. */
  readonly inboundMessageId: string;
  readonly turn: CustomOrderTurn;
  readonly at: Date;
}

/**
 * His custom orders for the agent's turn (ADR 0159 § A). Both calls run in the turn's own transaction, under her RLS
 * (`withTenant` of the creator): nothing here opens one, nothing crosses creators.
 */
export interface CustomOrderStore {
  /** His order still before her yes (`gathering` or `awaiting_creator`), or null. */
  openFor(
    tx: Transaction,
    who: { readonly creatorId: CreatorId; readonly fanId: FanId },
  ): Promise<OpenCustomOrder | null>;
  /**
   * What the turn decided, kept: an order opens or moves on (`turn.order`), and closes when the turn ends it (`order`
   * null after a decline). A turn with nothing about an order, or a message already recorded, changes nothing.
   */
  record(tx: Transaction, record: CustomOrderRecord): Promise<void>;
  /**
   * His calls and video calls paid in full and not given yet (ADR 0159 § 5), soonest first, for the chatter on shift:
   * when, the kind, and his Instagram pseudo once given. For people; the AI gets the hours alone (Charles 23/12).
   */
  paidCamsFor(
    tx: Transaction,
    who: { readonly creatorId: CreatorId; readonly fanId: FanId },
  ): Promise<readonly PaidCam[]>;
}

/** @public A cam he paid, as the copilot panel shows it to the chatter on shift. */
export interface PaidCam {
  readonly startsAt: Date | null;
  readonly endsAt: Date | null;
  readonly camKind: CamKind | null;
  readonly instagram: string | null;
}

/** At most this many paid cams read for one fan. */
const PAID_CAMS_MAX = 10;

/** @public His cam she said yes to and he has not paid yet: what the agent may propose a slot for. */
export interface AgreedCam {
  readonly orderId: CustomOrderId;
  /** A video call's kind; null for a voice call. */
  readonly camKind: CamKind | null;
  readonly minutes: number;
  /** The hour a ticket already set with him (ADR 0208); null when the code still looks for one. */
  readonly startsAt: string | null;
}

/**
 * His latest call or video call in `creator_yes` (ADR 0159 § 5): her yes given, not paid yet. Before her yes there is
 * none, so no slot can ever be proposed to him (Charles, 26/11 : « toujours avec l'accord de la modèle »).
 */
export async function agreedCamOf(
  tx: Transaction,
  creatorId: CreatorId,
  fanId: FanId,
): Promise<AgreedCam | null> {
  const rows = await tx
    .select({
      id: customOrders.id,
      format: customOrders.format,
      minutes: customOrders.minutes,
      ticket: customOrders.ticket,
    })
    .from(customOrders)
    .where(
      and(
        eq(customOrders.creatorId, creatorId),
        eq(customOrders.fanId, fanId),
        eq(customOrders.state, 'creator_yes'),
      ),
    )
    .orderBy(sql`${customOrders.decidedAt} desc nulls last`);
  for (const row of rows) {
    const format = CustomFormatSchema.safeParse(row.format);
    if (!format.success || !isPerMinute(format.data) || row.minutes === null) continue;
    return {
      orderId: CustomOrderIdSchema.parse(row.id),
      camKind: camKindOf(format.data),
      minutes: row.minutes,
      startsAt: ticketHour(row.ticket),
    };
  }
  return null;
}

async function openRow(tx: Transaction, creatorId: CreatorId, fanId: FanId) {
  const [row] = await tx
    .select()
    .from(customOrders)
    .where(
      and(
        eq(customOrders.creatorId, creatorId),
        eq(customOrders.fanId, fanId),
        inArray(customOrders.state, [...OPEN_STATES]),
      ),
    )
    .for('update')
    .limit(1);
  return row;
}

async function alreadyRecorded(tx: Transaction, record: CustomOrderRecord): Promise<boolean> {
  const [row] = await tx
    .select({ id: customOrders.id })
    .from(customOrders)
    .where(
      and(
        eq(customOrders.creatorId, record.creatorId),
        eq(customOrders.fanId, record.fanId),
        eq(customOrders.lastInboundMessageId, record.inboundMessageId),
      ),
    )
    .limit(1);
  return row !== undefined;
}

export function createDrizzleCustomOrderStore(): CustomOrderStore {
  return {
    async paidCamsFor(tx, { creatorId, fanId }) {
      const rows = await tx
        .select({
          format: customOrders.format,
          details: customOrders.details,
          startsAt: customOrders.camStartsAt,
          endsAt: customOrders.camEndsAt,
        })
        .from(customOrders)
        .where(
          and(
            eq(customOrders.creatorId, creatorId),
            eq(customOrders.fanId, fanId),
            eq(customOrders.state, 'deposit_paid'),
          ),
        )
        .orderBy(sql`${customOrders.camStartsAt} asc nulls last, ${customOrders.updatedAt} desc`)
        .limit(PAID_CAMS_MAX * 2);
      return rows
        .flatMap((row) => {
          const format = CustomFormatSchema.safeParse(row.format);
          if (!format.success || !isPerMinute(format.data)) return [];
          const details = CustomDetailsSchema.safeParse(row.details);
          return [
            {
              startsAt: row.startsAt,
              endsAt: row.endsAt,
              camKind: camKindOf(format.data),
              instagram: details.success ? (details.data.instagram ?? null) : null,
            },
          ];
        })
        .slice(0, PAID_CAMS_MAX);
    },
    async openFor(tx, { creatorId, fanId }) {
      const row = await openRow(tx, creatorId, fanId);
      // Written by this module only, but a row is still a boundary: parsed by the contract.
      return row === undefined
        ? null
        : OpenCustomOrderSchema.parse({
            state: row.state,
            format: row.format,
            supplements: row.supplements,
            minutes: row.minutes,
            details: row.details,
            questionsAsked: row.questionsAsked,
          });
    },

    async record(tx, record) {
      const { turn } = record;
      if (turn.kind === 'none') return;
      if (await alreadyRecorded(tx, record)) return;
      const open = await openRow(tx, record.creatorId, record.fanId);
      // A chatter's ticket is written by people alone (ADR 0208): a turn never fills, moves nor closes it.
      if (open?.ticket !== undefined && open.ticket !== null) return;
      const next = turn.order === null ? null : OpenCustomOrderSchema.parse(turn.order);
      const card =
        turn.kind === 'reply' && turn.event?.type === 'custom_order_card_ready' ? turn.event.card : null;

      if (next === null) {
        // The turn ended his order before her (declined), or none opened (held): the open one, if any, is cancelled.
        if (open !== undefined)
          await tx
            .update(customOrders)
            .set({ state: 'cancelled', lastInboundMessageId: record.inboundMessageId, updatedAt: record.at })
            .where(eq(customOrders.id, open.id));
        return;
      }
      const values = {
        state: next.state,
        format: next.format,
        supplements: next.supplements,
        minutes: next.minutes,
        details: next.details,
        questionsAsked: next.questionsAsked,
        lastInboundMessageId: record.inboundMessageId,
        updatedAt: record.at,
        ...(card === null ? {} : { card }),
      };
      if (open === undefined)
        await tx.insert(customOrders).values({
          id: newId(CustomOrderIdSchema),
          creatorId: record.creatorId,
          fanId: record.fanId,
          createdAt: record.at,
          ...values,
        });
      else await tx.update(customOrders).set(values).where(eq(customOrders.id, open.id));
    },
  };
}
