import { CreatorSettingsSchema } from '@impera/contracts';
import { sql, withTenantMember, type Database } from '@impera/db';
import { z } from 'zod';

import type { BurnedFansReader, BurnCreatorAnswer, BurnFan, BurnMessage } from '../../domain/burned-fans';

const instant = z.union([z.string(), z.date()]).transform((v) => (v instanceof Date ? v : new Date(v)));
const count = z.union([z.number(), z.string()]).transform(Number).pipe(z.number().int().nonnegative());

const CreatorSchema = z.array(z.object({ display_name: z.string(), settings: z.unknown() }));
const PeriodSchema = z.array(z.object({ from_at: instant, to_at: instant, cutoff_at: instant }));
const MessageSchema = z.array(
  z.object({
    fan_id: z.string(),
    account_id: z.string(),
    at: instant,
    author: z.enum(['fan', 'human', 'ai']),
    text: z.string(),
  }),
);
const BeforeSchema = z.array(z.object({ fan_id: z.string(), messages: count, days: count }));
const ShiftSchema = z.array(
  z.object({ account_id: z.string(), member_id: z.string(), starts_at: instant, ends_at: instant }),
);
const MomentSchema = z.array(z.object({ fan_id: z.string(), at: instant }));
const FanIdSchema = z.array(z.object({ fan_id: z.string() }));
const MemberSchema = z.array(z.object({ id: z.string(), display_name: z.string() }));

const DAY_MS = 86_400_000;
/**
 * How far back, beyond what the period needs, his messages are loaded one by one: older ones come as two counts only
 * (for whether he was acquired). A technical bound of the read (Sécurité, #1176), the largest day count the rule takes,
 * not a number of the method.
 */
const LOOK_BACK_DAYS = 90;
/** A Dashboard read never holds a connection of the small server longer than this. */
const STATEMENT_TIMEOUT = '15s';

/**
 * Rows checked at the boundary. A row that does not fit throws without its content: his words never reach a log nor an
 * error (Sécurité, #1176).
 */
function rowsOf<T>(schema: z.ZodType<T>, rows: unknown, what: string): T {
  const parsed = schema.safeParse(rows);
  if (!parsed.success) throw new Error(`burned fans: unexpected ${what} rows`);
  return parsed.data;
}

/**
 * The count's read (ADR 0186): one creator at a time, inside her tenant and with the reader's team scope, as the
 * agency's figures are read (a scope of one's own reads nothing). Bounded: every fan who wrote or was written to since
 * the period's start less her silence days comes with his messages of a look-back before it (his texts only, never
 * ours), his older ones as two counts, his purchases, his refunds asked and whether he is excluded now. The planning
 * is read once: a human message names its chatter only when one single shift covers it on the account.
 */
export function createBurnedFansReader(db: Database): BurnedFansReader {
  return {
    read: ({ creatorId, userId, fromDay, toDay, timeZone }) =>
      withTenantMember(db, creatorId, userId, async (tx, scope): Promise<BurnCreatorAnswer> => {
        if (scope === 'self') return { kind: 'out_of_scope' };
        await tx.execute(sql.raw(`set local statement_timeout = '${STATEMENT_TIMEOUT}'`));
        const [creator] = rowsOf(
          CreatorSchema,
          (await tx.execute(sql`select display_name, settings from creators where id = ${creatorId}::uuid`))
            .rows,
          'creator',
        );
        if (creator === undefined) return { kind: 'out_of_scope' };
        const parsed = CreatorSettingsSchema.safeParse(creator.settings ?? {});
        const setting = parsed.success ? (parsed.data.burnedFans ?? null) : null;
        const back = (setting?.silenceDays ?? 0) + 1 + LOOK_BACK_DAYS;
        const [period] = rowsOf(
          PeriodSchema,
          (
            await tx.execute(sql`
              select ((${fromDay}::date)::timestamp at time zone ${timeZone}) as from_at,
                     ((${toDay}::date + 1)::timestamp at time zone ${timeZone}) as to_at,
                     ((${fromDay}::date - ${back}::int)::timestamp at time zone ${timeZone}) as cutoff_at`)
          ).rows,
          'period',
        );
        if (period === undefined) return { kind: 'out_of_scope' };
        const base = {
          creatorId,
          name: creator.display_name,
          setting,
          period: { from: period.from_at, to: period.to_at },
        };
        if (setting === null) return { kind: 'read', read: { ...base, fans: [], memberNames: new Map() } };

        // A burn known in the period broke at most her silence days before it (and a day of margin for the zones).
        const since = new Date(period.from_at.getTime() - (setting.silenceDays + 1) * DAY_MS).toISOString();
        const cutoff = period.cutoff_at.toISOString();
        const active = sql`
          select distinct c.fan_id
            from messages m join conversations c on c.id = m.conversation_id
           where m.creator_id = ${creatorId}::uuid and m.platform_created_at >= ${since}::timestamptz`;
        // The platform's automations are nobody's: an opener under his name, her welcome, the renewal reminder.
        const ownMessage = sql`(m.origin is null or (m.direction = 'inbound' and m.origin = 'story_reply'))`;
        const messages = rowsOf(
          MessageSchema,
          (
            await tx.execute(sql`
              select c.fan_id::text as fan_id, m.platform_account_id::text as account_id,
                     m.platform_created_at as at, m.author,
                     case when m.direction = 'inbound' then m.text else '' end as text
                from messages m join conversations c on c.id = m.conversation_id
               where m.creator_id = ${creatorId}::uuid
                 and c.fan_id in (${active})
                 and m.platform_created_at >= ${cutoff}::timestamptz
                 and ${ownMessage}
               order by c.fan_id, m.platform_created_at, m.id`)
          ).rows,
          'message',
        );
        const before = rowsOf(
          BeforeSchema,
          (
            await tx.execute(sql`
              select c.fan_id::text as fan_id, count(*) as messages,
                     count(distinct (m.platform_created_at at time zone ${timeZone})::date) as days
                from messages m join conversations c on c.id = m.conversation_id
               where m.creator_id = ${creatorId}::uuid
                 and c.fan_id in (${active})
                 and m.platform_created_at < ${cutoff}::timestamptz
                 and m.author = 'fan'
                 and ${ownMessage}
               group by c.fan_id`)
          ).rows,
          'history',
        );
        const shifts = rowsOf(
          ShiftSchema,
          (
            await tx.execute(sql`
              select s.platform_account_id::text as account_id, s.member_id::text as member_id,
                     s.starts_at, s.ends_at
                from shifts s
               where s.creator_id = ${creatorId}::uuid and s.cancelled_at is null
                 and s.ends_at > ${cutoff}::timestamptz and s.starts_at < ${period.to_at.toISOString()}::timestamptz`)
          ).rows,
          'shift',
        );
        const fanOf = sql`
          select f.id from fans f
           where f.creator_id = ${creatorId}::uuid
             and f.platform_account_id = s.platform_account_id and f.platform_fan_id = s.platform_fan_id`;
        const purchases = rowsOf(
          MomentSchema,
          (
            await tx.execute(sql`
              select * from (
                select (${fanOf})::text as fan_id, s.occurred_at as at
                  from platform_sales s
                 where s.creator_id = ${creatorId}::uuid and s.event = 'sale' and s.platform_fan_id is not null
              ) p where p.fan_id is not null order by p.at`)
          ).rows,
          'purchase',
        );
        // A refund made comes at its own instant; one only asked, when the register first showed it asked.
        const refunds = rowsOf(
          MomentSchema,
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
          'refund',
        );
        // Excluded as of now (ADR 0186 § 4): sales frozen, his age in doubt or reported, nothing to write, care open.
        const excluded = rowsOf(
          FanIdSchema,
          (
            await tx.execute(sql`
              select f.id::text as fan_id from fans f
               where f.creator_id = ${creatorId}::uuid
                 and (f.flags ?| array['salesFrozen', 'ageDisputed', 'minorReport', 'doNotContact']
                      or exists (select 1 from conversations c
                                  where c.fan_id = f.id and c.care_since is not null))`)
          ).rows,
          'excluded',
        );
        const members = rowsOf(
          MemberSchema,
          (await tx.execute(sql`select id::text as id, display_name from team_members`)).rows,
          'member',
        );

        // The chatter of a human message: the one shift covering it on its account, else nobody named.
        const memberAt = (accountId: string, at: Date): string | null => {
          const time = at.getTime();
          const covering = shifts.filter(
            (one) =>
              one.account_id === accountId && one.starts_at.getTime() <= time && time < one.ends_at.getTime(),
          );
          return covering.length === 1 ? (covering[0]?.member_id ?? null) : null;
        };
        const byFan = new Map<string, BurnMessage[]>();
        for (const row of messages) {
          const list = byFan.get(row.fan_id) ?? [];
          list.push({
            at: row.at,
            side: row.author,
            text: row.text,
            memberId: row.author === 'human' ? memberAt(row.account_id, row.at) : null,
          });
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
        const older = new Map(
          before.map((row) => [row.fan_id, { fanMessages: row.messages, fanDays: row.days }]),
        );
        const fans: BurnFan[] = [...byFan.entries()].map(([fanId, list]) => ({
          messages: list,
          purchases: bought.get(fanId) ?? [],
          refundAsks: asked.get(fanId) ?? [],
          before: older.get(fanId) ?? { fanMessages: 0, fanDays: 0 },
          excluded: out.has(fanId),
        }));
        return {
          kind: 'read',
          read: { ...base, fans, memberNames: new Map(members.map((row) => [row.id, row.display_name])) },
        };
      }),
  };
}
