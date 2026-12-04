import { CreatorSettingsSchema } from '@impera/contracts';
import { sql, withTenantMember, type Database } from '@impera/db';
import { z } from 'zod';

import type { BurnedFansReader, BurnCreatorAnswer, BurnFan, BurnMessage } from '../../domain/burned-fans';

const instant = z.union([z.string(), z.date()]).transform((v) => (v instanceof Date ? v : new Date(v)));

const CreatorSchema = z.array(z.object({ display_name: z.string(), settings: z.unknown() }));
const PeriodSchema = z.array(z.object({ from_at: instant, to_at: instant }));
const MessageSchema = z.array(
  z.object({
    fan_id: z.string(),
    at: instant,
    author: z.enum(['fan', 'human', 'ai']),
    text: z.string(),
    member_id: z.string().nullable(),
  }),
);
const MomentSchema = z.array(z.object({ fan_id: z.string(), at: instant }));
const FanIdSchema = z.array(z.object({ fan_id: z.string() }));
const MemberSchema = z.array(z.object({ id: z.string(), display_name: z.string() }));

const DAY_MS = 86_400_000;

/**
 * The count's read (ADR 0186): one creator at a time, inside her tenant and with the reader's team scope, as the
 * agency's figures are read (a scope of one's own reads nothing). Every fan who wrote or was written to since the
 * period's start less her silence days comes with all his messages (his texts only, never ours), his purchases, his
 * refunds asked and whether he is excluded now. A human message names its chatter only when the planning has one
 * single shift on the account at that minute.
 */
export function createBurnedFansReader(db: Database): BurnedFansReader {
  return {
    read: ({ creatorId, userId, fromDay, toDay, timeZone }) =>
      withTenantMember(db, creatorId, userId, async (tx, scope): Promise<BurnCreatorAnswer> => {
        if (scope === 'self') return { kind: 'out_of_scope' };
        const [creator] = CreatorSchema.parse(
          (await tx.execute(sql`select display_name, settings from creators where id = ${creatorId}::uuid`))
            .rows,
        );
        const [period] = PeriodSchema.parse(
          (
            await tx.execute(sql`
              select ((${fromDay}::date)::timestamp at time zone ${timeZone}) as from_at,
                     ((${toDay}::date + 1)::timestamp at time zone ${timeZone}) as to_at`)
          ).rows,
        );
        if (creator === undefined || period === undefined) return { kind: 'out_of_scope' };
        const parsed = CreatorSettingsSchema.safeParse(creator.settings ?? {});
        const setting = parsed.success ? (parsed.data.burnedFans ?? null) : null;
        const base = {
          creatorId,
          name: creator.display_name,
          setting,
          period: { from: period.from_at, to: period.to_at },
        };
        if (setting === null) return { kind: 'read', read: { ...base, fans: [], memberNames: new Map() } };

        // A burn known in the period broke at most her silence days before it (and a day of margin for the zones).
        const since = new Date(period.from_at.getTime() - (setting.silenceDays + 1) * DAY_MS).toISOString();
        const active = sql`
          select distinct c.fan_id
            from messages m join conversations c on c.id = m.conversation_id
           where m.creator_id = ${creatorId}::uuid and m.platform_created_at >= ${since}::timestamptz`;
        // The platform's automations are nobody's: an opener under his name, her welcome, the renewal reminder.
        const messages = MessageSchema.parse(
          (
            await tx.execute(sql`
              select c.fan_id::text as fan_id, m.platform_created_at as at, m.author,
                     case when m.direction = 'inbound' then m.text else '' end as text,
                     case when m.author = 'human' then (
                       select case when count(*) = 1 then min(s.member_id::text) end
                         from shifts s
                        where s.creator_id = ${creatorId}::uuid
                          and s.platform_account_id = m.platform_account_id
                          and s.cancelled_at is null
                          and s.starts_at <= m.platform_created_at and m.platform_created_at < s.ends_at)
                     end as member_id
                from messages m join conversations c on c.id = m.conversation_id
               where m.creator_id = ${creatorId}::uuid
                 and c.fan_id in (${active})
                 and (m.origin is null or (m.direction = 'inbound' and m.origin = 'story_reply'))
               order by c.fan_id, m.platform_created_at, m.id`)
          ).rows,
        );
        const fanOf = sql`
          select f.id from fans f
           where f.creator_id = ${creatorId}::uuid
             and f.platform_account_id = s.platform_account_id and f.platform_fan_id = s.platform_fan_id`;
        const purchases = MomentSchema.parse(
          (
            await tx.execute(sql`
              select * from (
                select (${fanOf})::text as fan_id, s.occurred_at as at
                  from platform_sales s
                 where s.creator_id = ${creatorId}::uuid and s.event = 'sale' and s.platform_fan_id is not null
              ) p where p.fan_id is not null order by p.at`)
          ).rows,
        );
        // A refund made comes at its own instant; one only asked, when the register first showed it asked.
        const refunds = MomentSchema.parse(
          (
            await tx.execute(sql`
              select * from (
                select (${fanOf})::text as fan_id,
                       case when s.event = 'refund' then s.occurred_at else s.recorded_at end as at
                  from platform_sales s
                 where s.creator_id = ${creatorId}::uuid and s.platform_fan_id is not null
                   and (s.event = 'refund' or s.status = 'refund_asked')
              ) r where r.fan_id is not null order by r.at`)
          ).rows,
        );
        // Excluded as of now (ADR 0186 § 4): sales frozen, his age in doubt or reported, nothing to write, care open.
        const excluded = FanIdSchema.parse(
          (
            await tx.execute(sql`
              select f.id::text as fan_id from fans f
               where f.creator_id = ${creatorId}::uuid
                 and (f.flags ?| array['salesFrozen', 'ageDisputed', 'minorReport', 'doNotContact']
                      or exists (select 1 from conversations c
                                  where c.fan_id = f.id and c.care_since is not null))`)
          ).rows,
        );
        const members = MemberSchema.parse(
          (await tx.execute(sql`select id::text as id, display_name from team_members`)).rows,
        );

        const byFan = new Map<string, BurnMessage[]>();
        for (const row of messages) {
          const list = byFan.get(row.fan_id) ?? [];
          list.push({ at: row.at, side: row.author, text: row.text, memberId: row.member_id });
          byFan.set(row.fan_id, list);
        }
        const group = (rows: readonly { fan_id: string; at: Date }[]): Map<string, Date[]> => {
          const out = new Map<string, Date[]>();
          for (const row of rows) out.set(row.fan_id, [...(out.get(row.fan_id) ?? []), row.at]);
          return out;
        };
        const bought = group(purchases);
        const asked = group(refunds);
        const out = new Set(excluded.map((row) => row.fan_id));
        const fans: BurnFan[] = [...byFan.entries()].map(([fanId, list]) => ({
          messages: list,
          purchases: bought.get(fanId) ?? [],
          refundAsks: asked.get(fanId) ?? [],
          excluded: out.has(fanId),
        }));
        return {
          kind: 'read',
          read: { ...base, fans, memberNames: new Map(members.map((row) => [row.id, row.display_name])) },
        };
      }),
  };
}
