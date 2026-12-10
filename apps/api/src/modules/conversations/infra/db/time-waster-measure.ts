import { CreatorSettingsSchema, TimeWasterGroupSchema, type CreatorId } from '@impera/contracts';
import { sql, withTenant, type Database } from '@impera/db';
import { z } from 'zod';

import type { TimeWasterEntry, TimeWasterMeasureRead } from '../../domain/time-waster-measure';

import { paidTables, spentOf } from './fan-standing';

const RowSchema = z.object({
  grp: TimeWasterGroupSchema,
  entered_at: z.coerce.date(),
  first_purchase_at: z.coerce.date().nullable(),
  eur60: z.coerce.number(),
  usd60: z.coerce.number(),
  last_message_at: z.coerce.date().nullable(),
  ai_cost: z.coerce.number(),
});

const RateSchema = z.object({ rate_micros: z.coerce.number().nullable() });

/**
 * Her time-waster rule and every fan who entered it (ADR 0135 § E), read in her tenant: his first entry journaled
 * (`fan_time_waster_changed` to a level) and its group; his first purchase after it and what he brought within 60 days
 * at her register, refunds out; his last message within his month; the AI spent on his conversation within his month.
 * Codes and figures only, never a word of his.
 */
export async function readTimeWasterMeasure(
  db: Database,
  creatorId: CreatorId,
): Promise<TimeWasterMeasureRead> {
  return withTenant(db, creatorId, async (tx) => {
    const creator = await tx.execute(sql`select settings from creators where id = ${creatorId}::uuid`);
    const settings = CreatorSettingsSchema.safeParse(
      z.array(z.object({ settings: z.unknown() })).parse(creator.rows)[0]?.settings ?? {},
    );
    const setting = settings.success ? settings.data.timeWaster : undefined;
    const rate = await tx.execute(
      sql`select rate_micros from exchange_rates where currency = 'USD' order by day desc limit 1`,
    );
    const rateMicros = z.array(RateSchema).parse(rate.rows)[0]?.rate_micros ?? null;
    const result = await tx.execute(sql`
      with ${paidTables(creatorId)},
      entries as (
        select distinct on (e.conversation_id) e.conversation_id, c.fan_id, e.created_at as entered_at,
               e.payload ->> 'group' as grp
          from conversation_events e
          join conversations c on c.id = e.conversation_id
         where e.creator_id = ${creatorId}::uuid
           and e.type = 'fan_time_waster_changed'
           and e.payload ->> 'to' is not null
         order by e.conversation_id, e.seq)
      select en.grp, en.entered_at,
             (select min(n.occurred_at) from net n
               where n.account = f.platform_account_id and n.fan = f.platform_fan_id
                 and n.gross > 0 and n.occurred_at > en.entered_at) as first_purchase_at,
             (select coalesce(sum(n.gross) filter (where n.currency = 'EUR'), 0) from net n
               where n.account = f.platform_account_id and n.fan = f.platform_fan_id
                 and n.occurred_at > en.entered_at
                 and n.occurred_at <= en.entered_at + interval '60 days') as eur60,
             (select coalesce(sum(n.gross) filter (where n.currency = 'USD'), 0) from net n
               where n.account = f.platform_account_id and n.fan = f.platform_fan_id
                 and n.occurred_at > en.entered_at
                 and n.occurred_at <= en.entered_at + interval '60 days') as usd60,
             (select max(m.platform_created_at) from messages m
               where m.conversation_id = en.conversation_id and m.author = 'fan'
                 and m.platform_created_at > en.entered_at
                 and m.platform_created_at <= en.entered_at + interval '30 days') as last_message_at,
             (select coalesce(sum(l.cost_micro_usd), 0) from llm_calls l
               where l.conversation_id = en.conversation_id
                 and l.created_at > en.entered_at
                 and l.created_at <= en.entered_at + interval '30 days') as ai_cost
        from entries en
        join fans f on f.id = en.fan_id`);
    const entries = z
      .array(RowSchema)
      .parse(result.rows)
      .map((row): TimeWasterEntry => ({
        group: row.grp,
        enteredAt: row.entered_at,
        firstPurchaseAt: row.first_purchase_at,
        revenue60Minor: spentOf(row.eur60, row.usd60, rateMicros),
        lastMessageInMonthAt: row.last_message_at,
        aiCost30MicroUsd: row.ai_cost,
      }));
    return { setting, entries };
  });
}

/**
 * Stops her rule (ADR 0135 § E 22): `stoppedAt` written in her setting, the rest of it as stored. `false` when there is
 * no rule or it was already stopped: written once. On the admin connection, as her settings are written by the owner's
 * routes; her id is the only one touched.
 */
export async function stopTimeWasterRule(
  adminDb: Database,
  creatorId: CreatorId,
  at: Date,
): Promise<boolean> {
  return adminDb.transaction(async (tx) => {
    const result = await tx.execute(sql`
      update creators
         set settings = jsonb_set(settings, '{timeWaster,stoppedAt}', to_jsonb(${at.toISOString()}::text))
       where id = ${creatorId}::uuid
         and settings ? 'timeWaster'
         and not (settings -> 'timeWaster' ? 'stoppedAt')
      returning id`);
    return result.rows.length > 0;
  });
}
