import {
  ACTIVE_CUSTOM_ORDER_STATES,
  CreatorCustomOrderSchema,
  CreatorIdSchema,
  CustomDetailsSchema,
  CustomOrderCardSchema,
  creatorOrderStep,
  CustomOrderStateSchema,
  type CreatorCustomOrder,
  type CreatorId,
  type CustomOrderId,
  type CustomPriceGrid,
  type DecideCustomOrderBody,
  type UserId,
} from '@impera/contracts';
import {
  and,
  eq,
  inArray,
  or,
  schema,
  sql,
  withCreatorAccount,
  withTenant,
  type Database,
  type Transaction,
} from '@impera/db';

import { decideOrder, type CamAgenda, type CustomOrderMove } from './agency-store';

const { customOrders, fans, platformSales } = schema;

/** How long a finished order stays in her « Terminées »: a week, then only the agency's list keeps it. */
const DONE_SHOWN_MS = 7 * 24 * 3_600_000;
const HOUR_MS = 3_600_000;

/** Her orders as her own app reads and answers them (maquette « Commandes de fans », Charles 06/12/2026). */
export interface CreatorOrderStore {
  /** Her orders still moving, and those finished this last week; newest first. */
  list(userId: UserId, now: Date): Promise<CreatorCustomOrder[]>;
  /** Her own answer: yes at a price, or no. */
  decide(
    userId: UserId,
    ip: string,
    orderId: CustomOrderId,
    body: DecideCustomOrderBody,
    now: Date,
  ): Promise<{ readonly move: CustomOrderMove; readonly order: CreatorCustomOrder | null }>;
}

/** Her creator, read in her account: a `creator` session linked to exactly one creator, or `NotACreatorAccount`. */
const creatorOf = (db: Database, userId: UserId): Promise<CreatorId> =>
  withCreatorAccount(db, userId, (_tx, creatorId) => Promise.resolve(CreatorIdSchema.parse(creatorId)));

/** What he has paid her in all, in euros, refunds taken off (sales of her own accounts only, under her RLS). */
const spent = sql<number>`coalesce((
  select sum(case when s.event = 'refund' then -s.gross_incl_vat_minor else s.gross_incl_vat_minor end)
  from ${platformSales} s
  where s.creator_id = ${customOrders.creatorId}
    and s.platform_account_id = ${fans.platformAccountId}
    and s.platform_fan_id = ${fans.platformFanId}
    and s.currency = 'EUR'
    and (s.event = 'refund' or s.status = 'paid')
), 0)::int`;

async function rows(tx: Transaction, creatorId: CreatorId, now: Date, orderId?: CustomOrderId) {
  const since = new Date(now.getTime() - DONE_SHOWN_MS);
  return tx
    .select({
      id: customOrders.id,
      fanName: fans.displayName,
      state: customOrders.state,
      format: customOrders.format,
      minutes: customOrders.minutes,
      details: customOrders.details,
      card: customOrders.card,
      priceMinor: customOrders.priceMinor,
      depositMinor: customOrders.depositMinor,
      camStartsAt: customOrders.camStartsAt,
      camEndsAt: customOrders.camEndsAt,
      createdAt: customOrders.createdAt,
      updatedAt: customOrders.updatedAt,
      spent,
    })
    .from(customOrders)
    .innerJoin(fans, eq(fans.id, customOrders.fanId))
    .where(
      and(
        eq(customOrders.creatorId, creatorId),
        orderId === undefined
          ? or(
              inArray(customOrders.state, [...ACTIVE_CUSTOM_ORDER_STATES]),
              sql`${customOrders.updatedAt} >= ${since}`,
            )
          : eq(customOrders.id, orderId),
      ),
    )
    .orderBy(sql`${customOrders.updatedAt} desc`)
    .limit(200);
}

type Row = Awaited<ReturnType<typeof rows>>[number];

/** A row as her app reads it: his Instagram only once a cam is paid in full, nothing of the agency's. */
function viewOf(row: Row, answerHours: number | null): CreatorCustomOrder {
  const state = CustomOrderStateSchema.parse(row.state);
  const parsed = CustomDetailsSchema.safeParse(row.details);
  const { instagram, ...rest } = parsed.success ? parsed.data : {};
  const card = row.card === null ? null : CustomOrderCardSchema.safeParse(row.card);
  const quote = card?.success === true ? card.data.quote : null;
  const deciding = state === 'awaiting_creator' || state === 'gathering';
  return CreatorCustomOrderSchema.parse({
    id: row.id,
    fanName: row.fanName,
    step: creatorOrderStep(state, row.depositMinor),
    state,
    format: row.format,
    minutes: row.minutes,
    details: state === 'deposit_paid' && instagram !== undefined ? { ...rest, instagram } : rest,
    suggestedMinor: quote?.kind === 'price' ? quote.totalMinor : null,
    priceMinor: row.priceMinor,
    depositMinor: row.depositMinor,
    fanSpentMinor: Math.max(0, row.spent),
    answerBy:
      deciding && answerHours !== null
        ? new Date(row.updatedAt.getTime() + answerHours * HOUR_MS).toISOString()
        : null,
    cam:
      row.camStartsAt === null || row.camEndsAt === null
        ? null
        : { startsAt: row.camStartsAt.toISOString(), endsAt: row.camEndsAt.toISOString() },
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  });
}

/**
 * Her orders in her app: her creator read in her account, then her rows under her tenant (the table stays closed to
 * a creator account's own RLS: what she sees is chosen here, field by field). Her answer goes through the same move as
 * the owner's, audited as hers.
 */
export function createCreatorOrderStore(
  db: Database,
  agenda: CamAgenda,
  gridOf: (creatorId: CreatorId) => Promise<CustomPriceGrid | null>,
): CreatorOrderStore {
  const answerHoursOf = async (creatorId: CreatorId): Promise<number | null> =>
    (await gridOf(creatorId))?.delays.answerHours ?? null;
  return {
    list: async (userId, now) => {
      const creatorId = await creatorOf(db, userId);
      const hours = await answerHoursOf(creatorId);
      const found = await withTenant(db, creatorId, (tx) => rows(tx, creatorId, now));
      return found.map((row) => viewOf(row, hours));
    },
    decide: async (userId, ip, orderId, body, now) => {
      const creatorId = await creatorOf(db, userId);
      const hours = await answerHoursOf(creatorId);
      return withTenant(db, creatorId, async (tx) => {
        const move = await decideOrder(
          tx,
          agenda,
          creatorId,
          orderId,
          body,
          { userId, ip },
          { by: 'creator' },
        );
        const [row] = move.kind === 'moved' ? await rows(tx, creatorId, now, orderId) : [];
        return { move, order: row === undefined ? null : viewOf(row, hours) };
      });
    },
  };
}
