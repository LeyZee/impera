import { ARRIVAL_DELAY_SECONDS_MAX, ConversationIdSchema, FanIdSchema } from '@impera/contracts';
import {
  eq,
  onCreatorList,
  schema,
  sql,
  withTenant,
  withTenantMember,
  type Database,
  type Transaction,
} from '@impera/db';
import { z } from 'zod';

import { ageMutedSql, blockedSql } from '../../../fans';
import type { SubscriberStore } from '../../domain/ports';

const reads = schema.subscriberReads;

/** Read each hour: past this without a whole reading, the list no longer says who is subscribed. */
const STALE_MS = 6 * 3_600_000;
/** As on the arrival page: a read never holds a connection of the small server longer than this. */
const STATEMENT_TIMEOUT = '15s';

const instant = z.union([z.string(), z.date()]).transform((at) => new Date(at));
/**
 * A Mass DM reads as a message somebody wrote: the platform's session does not tell them apart. The same words to this
 * many of them within this many seconds of each other are one, for nobody types that fast.
 */
const MASS_FANS = 5;
const MASS_SECONDS = 30;

const RowsSchema = z.array(
  z.object({
    subscribed_at: instant,
    conversation_id: ConversationIdSchema.nullable(),
    fan_id: FanIdSchema.nullable(),
    display_name: z.string().nullable(),
    whole: z.boolean(),
    wrote: z.boolean(),
    being_welcomed: z.boolean(),
    contacted_at: instant.nullable(),
    holder_id: z.string().nullable(),
    holder_name: z.string().nullable(),
    held_since: instant.nullable(),
  }),
);

/**
 * Those subscribed now whom somebody may write to. `whole`: Impera saw his conversation from its start, for he came after
 * her account was first read; an older one may hold words of his nobody read. His welcome is over once every delay of the
 * chain last read has passed; with no chain read, once the platform's longest delay has.
 */
async function subscribersOf(tx: Transaction, creatorId: string, now: Date) {
  const rows = await tx.execute(sql`
    with chain as (
      select w.platform_account_id, coalesce(sum((step ->> 'delaySeconds')::int), 0) as seconds
        from welcome_reads w left join lateral jsonb_array_elements(w.steps) step on true
       where w.creator_id = ${creatorId}::uuid
       group by w.platform_account_id
    ), said as (
      select m.conversation_id, m.platform_created_at as at,
             count(*) over (
               partition by replace(m.text, f.display_name, '')
               order by m.platform_created_at
               range between make_interval(secs => ${MASS_SECONDS}) preceding
                 and make_interval(secs => ${MASS_SECONDS}) following) as alike
        from platform_subscribers s
        join fans f on f.platform_account_id = s.platform_account_id and f.platform_fan_id = s.platform_fan_id
        join conversations c on c.fan_id = f.id and c.last_inbound_at is null
        join messages m on m.conversation_id = c.id and m.direction = 'outbound' and m.origin is null
       where s.creator_id = ${creatorId}::uuid
    ), contacted as (
      select conversation_id, max(at) as at from said where alike < ${MASS_FANS} group by conversation_id
    )
    select s.subscribed_at, c.id as conversation_id, f.id as fan_id, f.display_name,
           (f.resumed is not true and a.first_poll_at is not null and s.subscribed_at >= a.first_poll_at
             and (f.platform_since is null or f.platform_since >= a.first_poll_at)) as whole,
           c.last_inbound_at is not null as wrote,
           s.subscribed_at + make_interval(secs => coalesce(chain.seconds, ${ARRIVAL_DELAY_SECONDS_MAX}))
             > ${now.toISOString()}::timestamptz as being_welcomed,
           contacted.at as contacted_at,
           h.user_id as holder_id, u.name as holder_name, h.created_at as held_since
      from platform_subscribers s
      join subscriber_reads r on r.platform_account_id = s.platform_account_id and r.read_at = s.read_at
      join platform_accounts a on a.id = s.platform_account_id
      left join chain on chain.platform_account_id = s.platform_account_id
      left join fans f on f.platform_account_id = s.platform_account_id and f.platform_fan_id = s.platform_fan_id
      left join lateral (
        select c.id, c.state, c.last_inbound_at from conversations c where c.fan_id = f.id
         order by c.updated_at desc, c.id desc limit 1) c on true
      left join contacted on contacted.conversation_id = c.id
      left join lateral (
        select e.type, e.created_at, e.payload ->> 'userId' as user_id from conversation_events e
         where c.state = 'human' and e.conversation_id = c.id
           and e.type in ('takeover_started', 'takeover_ended', 'handoff_requested')
         order by e.seq desc limit 1) h on h.type = 'takeover_started'
      left join "user" u on u.id = h.user_id
     where s.creator_id = ${creatorId}::uuid
       and (f.id is null or (
         not ${ageMutedSql(sql`f.flags`)} and not ${blockedSql(sql`f.id`)}
         and coalesce(f.flags ->> 'doNotContact', 'false') <> 'true'))`);
  return RowsSchema.parse(rows.rows).map((row) => ({
    subscribedAt: row.subscribed_at,
    conversation:
      row.conversation_id === null || row.fan_id === null || !row.whole
        ? null
        : {
            id: row.conversation_id,
            fanId: row.fan_id,
            displayName: row.display_name ?? '',
            wrote: row.wrote,
            beingWelcomed: row.being_welcomed,
            contactedAt: row.contacted_at,
            heldBy:
              row.holder_id === null || row.held_since === null
                ? null
                : { userId: row.holder_id, name: row.holder_name, since: row.held_since },
          },
  }));
}

export function createDrizzleSubscriberStore(db: Database): SubscriberStore {
  return {
    keep: (account, subscribers, at) =>
      withTenant(db, account.creatorId, async (tx) => {
        // One line per fan: a page that moved while it was read may name him twice, and an upsert refuses that.
        const list = [...new Map(subscribers.map((one) => [one.platformFanId, one])).values()].map((one) => ({
          fan: one.platformFanId,
          since: one.subscribedAt.toISOString(),
        }));
        await tx.execute(sql`
          insert into platform_subscribers (platform_account_id, creator_id, platform_fan_id, subscribed_at, read_at)
          select ${account.id}::uuid, ${account.creatorId}::uuid, r.fan, r.since, ${at.toISOString()}::timestamptz
            from jsonb_to_recordset(${JSON.stringify(list)}::jsonb) as r(fan text, since timestamptz)
          on conflict (platform_account_id, platform_fan_id) do update
            set subscribed_at = excluded.subscribed_at, read_at = excluded.read_at`);
        await tx
          .insert(reads)
          .values({ platformAccountId: account.id, creatorId: account.creatorId, readAt: at, triedAt: at })
          .onConflictDoUpdate({ target: reads.platformAccountId, set: { readAt: at, triedAt: at } });
      }),

    missed: (account, at) =>
      withTenant(db, account.creatorId, async (tx) => {
        await tx
          .insert(reads)
          .values({ platformAccountId: account.id, creatorId: account.creatorId, readAt: null, triedAt: at })
          .onConflictDoUpdate({ target: reads.platformAccountId, set: { triedAt: at } });
      }),

    read: (creatorId, { userId, onShift }, now) =>
      withTenantMember(db, creatorId, userId, async (tx, scope) => {
        // Her chatter of now, or the agency as the arrival page has it: a manager on leave reads nothing of hers.
        if (
          !onShift &&
          scope !== 'owner' &&
          (scope === 'self' || !(await onCreatorList(tx, userId, creatorId)))
        )
          return null;
        await tx.execute(sql.raw(`set local statement_timeout = '${STATEMENT_TIMEOUT}'`));
        const accounts = await tx.select().from(reads).where(eq(reads.creatorId, creatorId));
        if (accounts.length === 0) return { read: 'never', subscribers: [] };
        if (accounts.some(({ readAt }) => readAt === null || now.getTime() - readAt.getTime() > STALE_MS))
          return { read: 'stale', subscribers: [] };
        return { read: 'ok', subscribers: await subscribersOf(tx, creatorId, now) };
      }),
  };
}
