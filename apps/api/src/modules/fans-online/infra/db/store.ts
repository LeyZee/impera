import { schema, sql, withTenant, withTenantMember, type Database } from '@impera/db';
import { z } from 'zod';

import type { FansOnlineStore } from '../../domain/ports';
import { WINDOW_DAYS } from '../../domain/week';

const counts = schema.fansOnlineCounts;

/** A page never holds a connection of the small server longer than this. */
const STATEMENT_TIMEOUT = '15s';

const instant = z.union([z.string(), z.date()]).transform((v) => (v instanceof Date ? v : new Date(v)));
const whole = z.union([z.number(), z.string()]).transform(Number).pipe(z.number().int().nonnegative());
const HeadSchema = z.array(
  z.object({
    timezone: z.string(),
    today: z.iso.date(),
    hour_now: whole,
    since: z.iso.date().nullable(),
    last_at: instant.nullable(),
    refused: z.boolean(),
  }),
);
const QuarterRowsSchema = z.array(z.object({ at: instant, day: z.iso.date(), hour: whole, online: whole }));
const MassDmRowsSchema = z.array(z.object({ at: instant }));

export function createDrizzleFansOnlineStore(
  db: Database,
  clock: () => Date = () => new Date(),
): FansOnlineStore {
  return {
    keepOnlineCount: ({ creatorId, platformAccountId }, quarter, online) =>
      withTenant(db, creatorId, async (tx) => {
        await tx
          .insert(counts)
          .values({ creatorId, platformAccountId, at: quarter, online })
          .onConflictDoNothing();
      }),

    read: (creatorId, userId) =>
      withTenantMember(db, creatorId, userId, async (tx, scope) => {
        if (scope === 'self') return null;
        await tx.execute(sql.raw(`set local statement_timeout = '${STATEMENT_TIMEOUT}'`));
        const now = sql`${clock().toISOString()}::timestamptz`;
        const [head] = HeadSchema.parse(
          (
            await tx.execute(sql`
              select c.timezone,
                     to_char(${now} at time zone c.timezone, 'YYYY-MM-DD') as today,
                     extract(hour from ${now} at time zone c.timezone)::int as hour_now,
                     to_char(n.first_at at time zone c.timezone, 'YYYY-MM-DD') as since,
                     n.last_at,
                     coalesce(n.refused_at > coalesce(n.last_at, '-infinity'), false) as refused
                from creators c
                cross join (
                  select min(o.at) filter (where o.online is not null) as first_at,
                         max(o.at) filter (where o.online is not null) as last_at,
                         max(o.at) filter (where o.online is null) as refused_at
                    from fans_online_counts o where o.creator_id = ${creatorId}::uuid) n
               where c.id = ${creatorId}::uuid`)
          ).rows,
        );
        if (head === undefined) return null;
        const { timezone: timeZone, today, hour_now: hourNow, since, last_at: lastAt, refused } = head;
        const base = { timeZone, today, hourNow, since, refused };
        if (lastAt === null) return { ...base, quarters: [], massDms: [] };
        const last = sql`${lastAt.toISOString()}::timestamptz`;
        // Whole days of hers, the last one counted included, and the day before it that is not over.
        const from = sql`((${last} at time zone ${timeZone})::date - ${WINDOW_DAYS}::int)::timestamp at time zone ${timeZone}`;
        const quarters = QuarterRowsSchema.parse(
          (
            await tx.execute(sql`
              select o.at, to_char(o.at at time zone ${timeZone}, 'YYYY-MM-DD') as day,
                     extract(hour from o.at at time zone ${timeZone})::int as hour, sum(o.online)::int as online
                from fans_online_counts o
               where o.creator_id = ${creatorId}::uuid and o.online is not null and o.at >= ${from}
               group by o.at order by o.at`)
          ).rows,
        );
        // Those Impera knows of: one written by hand in the platform, outside a release, is not told here.
        const massDms = MassDmRowsSchema.parse(
          (
            await tx.execute(sql`
              select p.at from release_parts p
               where p.creator_id = ${creatorId}::uuid and p.kind = 'mass_dm'
                 and (p.state = 'online' or p.was_online) and p.at >= ${from} - interval '1 day'`)
          ).rows,
        );
        return { ...base, quarters, massDms: massDms.map((row) => row.at) };
      }),
  };
}
