import {
  ExternalMediaSchema,
  FanFlagsSchema,
  SaleTypeSchema,
  type CreatorId,
  type FanId,
  type FanSales,
} from '@impera/contracts';
import { sql, withTenant, type Database } from '@impera/db';
import { z } from 'zod';

import { FanNotFound } from '../domain/errors';
import { fanSalesOf } from '../domain/sales';

/** What he buys, read in her tenant (écran Messages, 24/12). Read only. */
export interface FanSalesReader {
  /** `null` while his purchases must guide nobody: marked fragile, or his age in doubt. Throws `FanNotFound`. */
  read(creatorId: CreatorId, fanId: FanId): Promise<FanSales | null>;
}

const instant = z
  .union([z.string(), z.date()])
  .transform((value) => (value instanceof Date ? value : new Date(value)));

const FanRowsSchema = z.array(z.object({ flags: FanFlagsSchema }));
const PurchaseRowsSchema = z.array(
  z.object({
    at: instant,
    type: SaleTypeSchema,
    amount_minor: z.coerce.number().int().positive(),
    hour: z.coerce.number().int().min(0).max(23),
  }),
);
const OfferRowsSchema = z.array(
  z.object({
    at: instant,
    amount_minor: z.coerce.number().int().positive(),
    is_paid: z.boolean(),
    media: z.array(ExternalMediaSchema.pick({ kind: true })),
  }),
);

/** Euro cents, his dollars at the last known rate; `null` while no rate is known, and the line is left out. */
const inEuros = (amount: ReturnType<typeof sql>, currency: ReturnType<typeof sql>) => sql`
  case when ${currency} = 'EUR' then ${amount}
       else round(${amount} * (select rate_micros from exchange_rates where currency = 'USD' order by day desc limit 1)
                  / 1000000.0) end`;

export function createFanSalesReader(db: Database): FanSalesReader {
  return {
    read: (creatorId, fanId) =>
      withTenant(db, creatorId, async (tx) => {
        const fan = await tx.execute(
          sql`select flags from fans where id = ${fanId}::uuid and creator_id = ${creatorId}::uuid`,
        );
        const [row] = FanRowsSchema.parse(fan.rows);
        if (row === undefined) throw new FanNotFound();
        const { fragile, ageDisputed, minorReport } = row.flags;
        if (fragile === true || ageDisputed !== undefined || minorReport !== undefined) return null;
        // His lines of the register, a refund taken off its sale, as his total is summed (`paidTables`).
        const purchases = await tx.execute(sql`
          select * from (
            select s.occurred_at as at, s.sale_type as type,
                   ${inEuros(sql`(s.gross_incl_vat_minor - coalesce(r.gross_incl_vat_minor, 0))`, sql`s.currency`)}
                     as amount_minor,
                   extract(hour from s.occurred_at at time zone c.timezone) as hour
              from fans f
              join creators c on c.id = f.creator_id
              join platform_sales s
                on s.creator_id = f.creator_id and s.platform_account_id = f.platform_account_id
               and s.platform_fan_id = f.platform_fan_id and s.event = 'sale'
              left join platform_sales r
                on r.creator_id = f.creator_id and r.event = 'refund'
               and r.platform = s.platform and r.platform_sale_id = s.platform_sale_id
             where f.id = ${fanId}::uuid and f.creator_id = ${creatorId}::uuid
          ) lines where amount_minor > 0 order by at desc`);
        const offers = await tx.execute(sql`
          select * from (
            select m.platform_created_at as at, m.is_paid, m.platform_media as media,
                   ${inEuros(sql`m.price_minor`, sql`m.currency`)} as amount_minor
              from messages m
              join conversations c on c.id = m.conversation_id
             where c.fan_id = ${fanId}::uuid and c.creator_id = ${creatorId}::uuid
               and m.creator_id = ${creatorId}::uuid and m.direction = 'outbound' and m.price_minor > 0
          ) lines where amount_minor > 0 order by at desc`);
        return fanSalesOf(
          PurchaseRowsSchema.parse(purchases.rows).map((line) => ({
            at: line.at,
            type: line.type,
            amountMinor: line.amount_minor,
            hour: line.hour,
          })),
          OfferRowsSchema.parse(offers.rows).map((line) => ({
            at: line.at,
            amountMinor: line.amount_minor,
            isBought: line.is_paid,
            media: line.media.map((one) => one.kind),
          })),
        );
      }),
  };
}
