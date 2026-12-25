import {
  CreatorSettingsSchema,
  fanTierOf,
  FanIdSchema,
  type CreatorId,
  type FanId,
  type FanStanding,
  type FanTiersSetting,
  type StaircaseSetting,
  type MeetingTierSettings,
  type TimeWasterSetting,
} from '@impera/contracts';
import { eq, inArray, schema, sql, type Transaction } from '@impera/db';
import { z } from 'zod';

import { resumedOf } from '../../domain/resumed';

/**
 * What a fan paid her, as « Fans » reads it (ADR 0124): the platform's register, his sales less their refunds, by
 * currency, VAT included as Reveal shows it; his dollars at the last known rate, none known and they do not count.
 * Shared by « À qui parler » and the extension's panel (Charles, 21/11).
 */

const RateRowsSchema = z.array(z.object({ rate_micros: z.coerce.number().int().positive() }));
const PaidRowsSchema = z.array(
  z.object({
    fan_id: FanIdSchema,
    eur_minor: z.coerce.number().int(),
    usd_minor: z.coerce.number().int(),
    first_seen_at: z.union([z.string(), z.date()]).transform((v) => (v instanceof Date ? v : new Date(v))),
    last_purchase_at: z
      .union([z.string(), z.date()])
      .nullable()
      .transform((v) => (v === null ? null : v instanceof Date ? v : new Date(v))),
  }),
);

/** Her tier thresholds (the defaults for settings that no longer read) and the last dollar rate known. */
export async function tiersAndRate(
  tx: Transaction,
  creatorId: CreatorId,
): Promise<{ readonly tiers: FanTiersSetting; readonly rateMicros: number | null }> {
  const [creator] = await tx
    .select({ settings: schema.creators.settings })
    .from(schema.creators)
    .where(eq(schema.creators.id, creatorId));
  const settings = CreatorSettingsSchema.safeParse(creator?.settings ?? {});
  const rate = await tx.execute(
    sql`select rate_micros from exchange_rates where currency = 'USD' order by day desc limit 1`,
  );
  return {
    tiers: (settings.success ? settings.data : CreatorSettingsSchema.parse({})).fanTiers,
    rateMicros: RateRowsSchema.parse(rate.rows)[0]?.rate_micros ?? null,
  };
}

/** Her rules for the agent that the owner or the agency set, each absent when never set. */
export interface AgentRules {
  /** Her time-waster rule (ADR 0135); absent, nobody is a time-waster. */
  readonly timeWaster?: TimeWasterSetting;
  /** Her meeting tiers (guide 26/11); absent, no fan goes past the second. */
  readonly meetingTiers?: MeetingTierSettings;
}

/** Her rules from her stored settings: none when they no longer read (nobody is ever judged on a broken setting). */
export function agentRulesOf(settings: unknown): AgentRules {
  const parsed = CreatorSettingsSchema.safeParse(settings ?? {});
  if (!parsed.success) return {};
  const { timeWaster, meetingTiers } = parsed.data;
  return {
    ...(timeWaster !== undefined && { timeWaster }),
    ...(meetingTiers !== undefined && { meetingTiers }),
  };
}

/** Her rules for the agent, read in one go with the fan's figures. */
export async function agentRulesFor(tx: Transaction, creatorId: CreatorId): Promise<AgentRules> {
  const [creator] = await tx
    .select({ settings: schema.creators.settings })
    .from(schema.creators)
    .where(eq(schema.creators.id, creatorId));
  return agentRulesOf(creator?.settings);
}

/** Her staircase settings (ADR 0098, avenant du 27/11/2026), or `undefined` when they no longer read: all off. */
export async function staircaseSettingOf(
  tx: Transaction,
  creatorId: CreatorId,
): Promise<StaircaseSetting | undefined> {
  const [creator] = await tx
    .select({ settings: schema.creators.settings })
    .from(schema.creators)
    .where(eq(schema.creators.id, creatorId));
  const settings = CreatorSettingsSchema.safeParse(creator?.settings ?? {});
  return settings.success ? settings.data.staircase : undefined;
}

/** His euros and his dollars at that rate, in euro cents, never below zero. */
export const spentOf = (eurMinor: number, usdMinor: number, rateMicros: number | null): number =>
  Math.max(0, eurMinor + (rateMicros === null ? 0 : Math.round((usdMinor * rateMicros) / 1_000_000)));

/** The `net` and `paid` common table expressions of her register, by account and platform fan. */
export const paidTables = (creatorId: CreatorId): ReturnType<typeof sql> => sql`
  net as (
    select s.platform_account_id as account, s.platform_fan_id as fan, s.currency, s.occurred_at,
           s.gross_incl_vat_minor - coalesce(r.gross_incl_vat_minor, 0) as gross
      from platform_sales s
      left join platform_sales r
        on r.creator_id = ${creatorId}::uuid and r.event = 'refund'
       and r.platform = s.platform and r.platform_sale_id = s.platform_sale_id
     where s.creator_id = ${creatorId}::uuid and s.event = 'sale' and s.platform_fan_id is not null),
  paid as (
    select account, fan,
           coalesce(sum(gross) filter (where currency = 'EUR'), 0) as eur_minor,
           coalesce(sum(gross) filter (where currency = 'USD'), 0) as usd_minor,
           max(occurred_at) filter (where gross > 0) as last_purchase_at
      from net group by account, fan)`;

/** The standing of each of these fans: what he spent, his tier, his last purchase; one she does not have is left out. */
export async function fanStandings(
  tx: Transaction,
  creatorId: CreatorId,
  fanIds: readonly FanId[],
  now: Date,
): Promise<ReadonlyMap<FanId, FanStanding>> {
  if (fanIds.length === 0) return new Map();
  const { tiers, rateMicros } = await tiersAndRate(tx, creatorId);
  const result = await tx.execute(sql`
    with ${paidTables(creatorId)}
    select f.id as fan_id, coalesce(p.eur_minor, 0) as eur_minor, coalesce(p.usd_minor, 0) as usd_minor,
           -- A fan resumed (« fan repris »): never « new » since Impera first saw him; known long without a date.
           case when f.resumed is true then coalesce(least(f.platform_since, f.first_seen_at), 'epoch'::timestamptz)
                else f.first_seen_at end as first_seen_at,
           p.last_purchase_at
      from fans f
      left join paid p on p.account = f.platform_account_id and p.fan = f.platform_fan_id
     where ${inArray(sql`f.id`, [...fanIds])} and f.creator_id = ${creatorId}::uuid`);
  return new Map(
    PaidRowsSchema.parse(result.rows).map((row) => {
      const spentMinor = spentOf(row.eur_minor, row.usd_minor, rateMicros);
      return [
        row.fan_id,
        {
          tier: fanTierOf({ spentMinor, fanSince: row.first_seen_at }, tiers, now),
          spentMinor,
          lastPurchaseAt: row.last_purchase_at?.toISOString() ?? null,
        },
      ];
    }),
  );
}

/** One fan's standing. `null` when she has no such fan. */
export async function fanStanding(
  tx: Transaction,
  creatorId: CreatorId,
  fanId: FanId,
  now: Date,
): Promise<FanStanding | null> {
  return (await fanStandings(tx, creatorId, [fanId], now)).get(fanId) ?? null;
}

const BoughtRowsSchema = z.array(
  z.object({ eur_minor: z.coerce.number().int(), usd_minor: z.coerce.number().int() }),
);

/**
 * What he bought from her in the register, his subscription and its renewals left out: a new subscriber has paid
 * Reveal's monthly price and bought nothing yet, which is what her first-sale rules read.
 */
export async function fanBoughtMinor(tx: Transaction, creatorId: CreatorId, fanId: FanId): Promise<number> {
  const { rateMicros } = await tiersAndRate(tx, creatorId);
  const result = await tx.execute(sql`
    select coalesce(sum(s.gross_incl_vat_minor - coalesce(r.gross_incl_vat_minor, 0))
             filter (where s.currency = 'EUR'), 0) as eur_minor,
           coalesce(sum(s.gross_incl_vat_minor - coalesce(r.gross_incl_vat_minor, 0))
             filter (where s.currency = 'USD'), 0) as usd_minor
      from fans f
      join platform_sales s on s.platform_account_id = f.platform_account_id and s.platform_fan_id = f.platform_fan_id
       and s.creator_id = ${creatorId}::uuid and s.event = 'sale' and s.sale_type not in ('subscription', 'renewal')
      left join platform_sales r on r.creator_id = ${creatorId}::uuid and r.event = 'refund'
       and r.platform = s.platform and r.platform_sale_id = s.platform_sale_id
     where f.id = ${fanId}::uuid and f.creator_id = ${creatorId}::uuid`);
  const [row] = BoughtRowsSchema.parse(result.rows);
  return row === undefined ? 0 : spentOf(row.eur_minor, row.usd_minor, rateMicros);
}

const ResumedRowsSchema = z.array(
  z.object({
    read: z.boolean().nullable(),
    platform_since: z
      .union([z.string(), z.date()])
      .nullable()
      .transform((v) => (v === null ? null : v instanceof Date ? v : new Date(v))),
    first_poll_at: z
      .union([z.string(), z.date()])
      .nullable()
      .transform((v) => (v === null ? null : v instanceof Date ? v : new Date(v))),
    bought_before: z.boolean(),
  }),
);

/**
 * Whether his conversation existed before Impera (« fan repris », 03/12/2026, `resumedOf`): the poll's reading of the
 * platform, else his messages before her account's first read, else a pay-per-view of his in her register before the
 * first message Impera holds of him. `undefined` when he is not resumed.
 */
export async function fanResumed(
  tx: Transaction,
  creatorId: CreatorId,
  fanId: FanId,
  firstMessageAt: Date | null,
): Promise<{ readonly platformSince: Date | null } | undefined> {
  const before = firstMessageAt === null ? null : firstMessageAt.toISOString();
  const result = await tx.execute(sql`
    select f.resumed as read, f.platform_since, a.first_poll_at,
           exists (
             select 1 from platform_sales s
              where s.creator_id = ${creatorId}::uuid and s.platform_account_id = f.platform_account_id
                and s.platform_fan_id = f.platform_fan_id and s.event = 'sale' and s.sale_type = 'ppv'
                and (${before}::timestamptz is null or s.occurred_at < ${before}::timestamptz)
           ) as bought_before
      from fans f
      join platform_accounts a on a.id = f.platform_account_id
     where f.id = ${fanId}::uuid and f.creator_id = ${creatorId}::uuid`);
  const [row] = ResumedRowsSchema.parse(result.rows);
  if (row === undefined) return undefined;
  return resumedOf({
    read: row.read,
    platformSince: row.platform_since,
    firstMessageAt,
    firstPollAt: row.first_poll_at,
    boughtBefore: row.bought_before,
  });
}
