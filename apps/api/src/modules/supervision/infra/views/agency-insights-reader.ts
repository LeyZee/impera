import {
  CurrencySchema,
  PlatformSchema,
  SaleTypeSchema,
  type CreatorId,
  type Platform,
  type UserId,
} from '@impera/contracts';
import { sql, withTenantMember, type Database, type Transaction } from '@impera/db';
import { z } from 'zod';

import {
  agencyReadFrom,
  type AgencyCreatorRead,
  type HourSum,
  type RefundArrivedRead,
  type StatsDay,
} from '../../domain/agency-insights';

import type { SalesTotalsOf } from './reveal-sales-reader';

/**
 * The connectors' `dailyStatsOf` (ADR 0081), given by the composition root: the snapshot of the platforms' daily
 * statistics, read in the caller's transaction, under its RLS.
 */
export type DailyStatsOf = (
  tx: Transaction,
  range: { readonly from: string; readonly to: string },
) => Promise<readonly StatsDay[]>;

/** The connectors' `salesFeedTotals.refundsArrivedOf`, given by the composition root: the days' refunds by their own day. */
export type RefundsArrivedOf = (
  tx: Transaction,
  query: { readonly creatorId: CreatorId; readonly from: string; readonly to: string },
) => Promise<readonly RefundArrivedRead[]>;

/** What the route reads of one creator: nothing out of the account's team scope, nothing before a register is linked. */
type AgencyCreatorAnswer =
  | { readonly kind: 'out_of_scope' }
  | { readonly kind: 'not_linked' }
  | { readonly kind: 'read'; readonly read: AgencyCreatorRead };

export interface AgencyInsightsReader {
  /** One creator, in her tenant, as `userId`: `range` runs from the previous period's first day to today. */
  read(
    creatorId: CreatorId,
    userId: UserId,
    range: {
      readonly from: string;
      readonly previousFrom: string;
      readonly previousTo: string;
      readonly to: string;
    },
    /** A calendar month's first day, to read her revenue objective for it (ADR 0092 § 6); null off a month. */
    objectiveMonth?: string | null,
  ): Promise<AgencyCreatorAnswer>;
  /** Display names of the team, member id to name, read as `userId` through the first creator given. */
  memberNames(creatorId: CreatorId, userId: UserId): Promise<ReadonlyMap<string, string>>;
}

const LinkedSchema = z.array(z.object({ platform: PlatformSchema }));
const NameSchema = z.array(z.object({ display_name: z.string() }));
const HourSchema = z.array(
  z.object({
    iso_day: z.coerce.number().int().min(1).max(7),
    hour: z.coerce.number().int().min(0).max(23),
    sale_type: SaleTypeSchema,
    currency: CurrencySchema,
    gross: z.coerce.number().int(),
    refunded: z.coerce.number().int(),
  }),
);
const FanSchema = z.array(
  z.object({
    account: z.string(),
    fan: z.string(),
    currency: CurrencySchema,
    gross: z.coerce.number().int(),
    previous: z.boolean(),
    seen_before: z.boolean(),
  }),
);
const FirstSchema = z.array(z.object({ day: z.iso.date(), fans: z.coerce.number().int().positive() }));
const SinceSchema = z.array(z.object({ since: z.iso.date().nullable() }));
const CountSchema = z.array(z.object({ refunds: z.coerce.number().int().nonnegative() }));
const AccountSchema = z.array(z.object({ id: z.string() }));
const ObjectiveSchema = z.array(z.object({ amount_minor: z.coerce.number().int().positive() }));
const MemberSchema = z.array(z.object({ id: z.string(), display_name: z.string() }));

/**
 * The agency's read (ADR 0078 § 1, § 5): one creator at a time, inside her tenant (`platform_sales` is under RLS by
 * creator) and with the account's team scope. A scope of one's own reads nothing, not even the totals: with his own
 * sales he would get the others' (ADR 0043 § 7). `timeZoneOf` gives a platform's days' zone (the connectors').
 */
export function createAgencyInsightsReader(
  db: Database,
  totalsOf: SalesTotalsOf,
  timeZoneOf: (platform: Platform) => string | null,
  statsOf: DailyStatsOf,
  refundsArrivedOf: RefundsArrivedOf,
): AgencyInsightsReader {
  return {
    read: (creatorId, userId, range, objectiveMonth = null) =>
      withTenantMember(db, creatorId, userId, async (tx, scope): Promise<AgencyCreatorAnswer> => {
        if (scope === 'self') return { kind: 'out_of_scope' };
        const linked = LinkedSchema.parse(
          (
            await tx.execute(
              sql`select distinct platform from sales_feed_models where creator_id = ${creatorId}::uuid order by platform`,
            )
          ).rows,
        );
        const zone = linked.map((row) => timeZoneOf(row.platform)).find((one) => one !== null);
        if (zone === undefined) return { kind: 'not_linked' };
        const [creator] = NameSchema.parse(
          (await tx.execute(sql`select display_name from creators where id = ${creatorId}::uuid`)).rows,
        );
        if (creator === undefined) return { kind: 'not_linked' };
        // Earlier than the comparison: the curves' weekly means look back from its first day.
        const readFrom = agencyReadFrom(range);
        const totals = await totalsOf(tx, { creatorId, from: readFrom, to: range.to });
        const arrived = await refundsArrivedOf(tx, { creatorId, from: range.from, to: range.to });
        // The period's instants: from the first day's midnight to the midnight after today, in the platform's zone.
        const start = sql`((${range.from}::date)::timestamp at time zone ${zone})`;
        const end = sql`((${range.to}::date + 1)::timestamp at time zone ${zone})`;
        const previousStart = sql`((${range.previousFrom}::date)::timestamp at time zone ${zone})`;
        // A comparison chosen may end well before the period (ADR 0146 § 3): the days between count in neither.
        const previousEnd = sql`((${range.previousTo}::date + 1)::timestamp at time zone ${zone})`;
        const hoursIn = async (from: typeof start, before: typeof start): Promise<HourSum[]> =>
          HourSchema.parse(
            (
              await tx.execute(sql`
              select extract(isodow from l.occurred_at at time zone ${zone})::int as iso_day,
                     extract(hour from l.occurred_at at time zone ${zone})::int as hour,
                     l.sale_type, l.currency, sum(l.gross_incl_vat_minor)::bigint as gross,
                     coalesce(sum(r.gross_incl_vat_minor), 0)::bigint as refunded
                from platform_sales l
                -- Its refund, whenever refunded (at most one: the register is unique by sale and event).
                left join platform_sales r
                  on r.creator_id = ${creatorId}::uuid and r.event = 'refund'
                 and r.platform = l.platform and r.platform_sale_id = l.platform_sale_id
               where l.creator_id = ${creatorId}::uuid and l.event = 'sale'
                 and l.occurred_at >= ${from} and l.occurred_at < ${before}
               group by 1, 2, 3, 4`)
            ).rows,
          ).map((row) => ({
            isoDay: row.iso_day,
            hour: row.hour,
            saleType: row.sale_type,
            currency: row.currency,
            grossMinor: row.gross,
            refundedMinor: row.refunded,
          }));
        const hours = await hoursIn(start, end);
        // One day is drawn beside the hours of the day compared.
        const previousHours = range.from === range.to ? await hoursIn(previousStart, previousEnd) : [];
        // Each fan's sales of the period and of the one before, less their refunds whenever refunded (at most one per
        // sale: the register is unique by sale and event), and whether he bought before the period.
        const fans = FanSchema.parse(
          (
            await tx.execute(sql`
              with sold as (
                select s.platform, s.platform_sale_id, s.platform_account_id as account, s.platform_fan_id as fan,
                       s.currency, s.gross_incl_vat_minor as gross, s.occurred_at < ${start} as previous
                  from platform_sales s
                 where s.creator_id = ${creatorId}::uuid and s.event = 'sale' and s.platform_fan_id is not null
                   and ((s.occurred_at >= ${previousStart} and s.occurred_at < ${previousEnd})
                     or (s.occurred_at >= ${start} and s.occurred_at < ${end}))),
              spent as (
                select d.account, d.fan, d.currency, d.previous,
                       (sum(d.gross) - coalesce(sum(r.gross_incl_vat_minor), 0))::bigint as gross
                  from sold d
                  left join platform_sales r
                    on r.creator_id = ${creatorId}::uuid and r.event = 'refund'
                   and r.platform = d.platform and r.platform_sale_id = d.platform_sale_id
                 group by 1, 2, 3, 4),
              first as (
                select f.platform_account_id as account, f.platform_fan_id as fan, min(f.occurred_at) as first_at
                  from platform_sales f
                 where f.creator_id = ${creatorId}::uuid and f.event = 'sale' and f.platform_fan_id is not null
                 group by 1, 2)
              select p.account::text as account, p.fan, p.currency, p.gross, p.previous,
                     f.first_at < ${start} as seen_before
                from spent p
                join first f on f.account = p.account and f.fan = p.fan`)
          ).rows,
        );
        // Fans by the day of their first purchase in the register, a refunded one aside.
        const firstPurchases = FirstSchema.parse(
          (
            await tx.execute(sql`
              select (f.first_at at time zone ${zone})::date::text as day, count(*) as fans
                from (select min(s.occurred_at) as first_at
                        from platform_sales s
                       where s.creator_id = ${creatorId}::uuid and s.event = 'sale'
                         and s.platform_fan_id is not null
                         and not exists (
                           select 1 from platform_sales r
                            where r.creator_id = ${creatorId}::uuid and r.event = 'refund'
                              and r.platform = s.platform and r.platform_sale_id = s.platform_sale_id)
                       group by s.platform_account_id, s.platform_fan_id) f
               where f.first_at >= ((${readFrom}::date)::timestamp at time zone ${zone}) and f.first_at < ${end}
               group by 1`)
          ).rows,
        );
        // The register's first day, its oldest line in the platform's zone (ADR 0146 § 4).
        const [first] = SinceSchema.parse(
          (
            await tx.execute(sql`
              select (min(occurred_at) at time zone ${zone})::date::text as since
                from platform_sales where creator_id = ${creatorId}::uuid`)
          ).rows,
        );
        // A refund of the period whose sale the register does not hold: counted apart, as the totals do.
        const [orphans] = CountSchema.parse(
          (
            await tx.execute(sql`
              select count(*) as refunds
                from platform_sales r
               where r.creator_id = ${creatorId}::uuid and r.event = 'refund'
                 and r.occurred_at >= ${start} and r.occurred_at < ${end}
                 and not exists (
                   select 1 from platform_sales s
                    where s.creator_id = ${creatorId}::uuid and s.event = 'sale'
                      and s.platform = r.platform and s.platform_sale_id = r.platform_sale_id)`)
          ).rows,
        );
        // Her accounts' days in the statistics' snapshot, as early as the sales, which
        // covers the day before the previous period (its subscribers before it). Kept to her own accounts, whatever the policy gives the transaction.
        const mine = new Set(
          AccountSchema.parse(
            (
              await tx.execute(
                sql`select id::text as id from platform_accounts where creator_id = ${creatorId}::uuid`,
              )
            ).rows,
          ).map((row) => row.id),
        );
        const stats = (await statsOf(tx, { from: readFrom, to: range.to })).filter((line) =>
          mine.has(line.platformAccountId),
        );
        const [objective] =
          objectiveMonth === null
            ? []
            : ObjectiveSchema.parse(
                (
                  await tx.execute(sql`
                    select amount_minor from creator_revenue_objectives
                     where creator_id = ${creatorId}::uuid and month = ${objectiveMonth}::date`)
                ).rows,
              );
        return {
          kind: 'read',
          read: {
            creatorId,
            name: creator.display_name,
            totals,
            hours,
            previousHours,
            firstPurchases,
            fans: fans.map((row) => ({
              key: `${row.account}:${row.fan}`,
              currency: row.currency,
              grossMinor: row.gross,
              previous: row.previous,
              seenBefore: row.seen_before,
            })),
            refundsArrived: arrived,
            refundsWithoutSale: orphans?.refunds ?? 0,
            objectiveMinor: objective?.amount_minor ?? null,
            registerSince: first?.since ?? null,
            stats,
          },
        };
      }),
    memberNames: (creatorId, userId) =>
      withTenantMember(db, creatorId, userId, async (tx) => {
        const rows = MemberSchema.parse(
          (await tx.execute(sql`select id, display_name from team_members`)).rows,
        );
        return new Map(rows.map((row) => [row.id, row.display_name] as const));
      }),
  };
}
