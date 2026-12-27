import { sql, withTenant, type Database } from '@impera/db';

import type { FanPresenceStore } from '../domain/fan';

type SQL = ReturnType<typeof sql>;

/** Unchanged, his row is written again only this long after, so that a poll every few seconds writes nothing. */
const REFRESH_MINUTES = 30;

export function createDrizzlePresenceStore(db: Database): FanPresenceStore {
  return {
    keep: (account, fans, { seenSince, at }) =>
      withTenant(db, account.creatorId, async (tx) => {
        if (fans.length === 0) return;
        // One line per fan: a page that moved while it was read may name him twice, and an upsert refuses that.
        const values = JSON.stringify(
          [...new Map(fans.map((one) => [one.platformFanId, one])).values()].map((one) => ({
            fan: one.platformFanId,
            blocked: one.blocked,
            online: one.lastOnlineAt?.toISOString() ?? null,
          })),
        );
        await tx.execute(sql`
          insert into fan_platform_presence (fan_id, creator_id, blocked, last_online_at, read_at)
          select f.id, f.creator_id, r.blocked, r.online, ${at.toISOString()}::timestamptz
          from jsonb_to_recordset(${values}::jsonb) as r(fan text, blocked boolean, online timestamptz)
          join fans f on f.platform_fan_id = r.fan
          where f.creator_id = ${account.creatorId}::uuid
            and f.platform_account_id = ${account.platformAccountId}::uuid
            and f.last_seen_at >= ${seenSince.toISOString()}::timestamptz
          on conflict (fan_id) do update
            set blocked = excluded.blocked,
                last_online_at = greatest(fan_platform_presence.last_online_at, excluded.last_online_at),
                read_at = excluded.read_at
          where fan_platform_presence.blocked <> excluded.blocked
             or excluded.last_online_at > coalesce(fan_platform_presence.last_online_at, '-infinity')
             or fan_platform_presence.read_at < excluded.read_at - make_interval(mins => ${REFRESH_MINUTES})`);
      }),
  };
}

/** Whether her side blocked him on the platform: nothing reaches him, so he waits for nobody. */
export function blockedSql(fanId: SQL): SQL {
  return sql`exists (select 1 from fan_platform_presence fp where fp.fan_id = ${fanId} and fp.blocked)`;
}
