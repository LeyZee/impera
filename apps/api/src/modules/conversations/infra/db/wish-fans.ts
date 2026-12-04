import { FanFlagsSchema, fanTierOf, type CreatorId, type FanTier } from '@impera/contracts';
import { onCreatorList, sql, withTenantMember, type Database } from '@impera/db';
import { z } from 'zod';

import { paidTables, spentOf, tiersAndRate } from './fan-standing';

/**
 * Her paying fans as « Envies des fans » reads them (Charles, 04/12/2026), for her owner or an active manager with her
 * on his list, under her RLS: what each spent and his tier, his card's outfits and fantasies still true, when they
 * were last written, and every script that ran with him. Never his name nor his platform id.
 */
export interface WishFanRow {
  readonly platformAccountId: string;
  readonly tier: FanTier | null;
  readonly spentMinor: number;
  readonly notedAt: Date;
  /** His card's items, as the card keeps them (one value per field, items split by « · »). */
  readonly outfits: readonly string[];
  readonly desires: readonly string[];
  readonly played: readonly string[];
}

const date = z.union([z.string(), z.date()]).transform((v) => (v instanceof Date ? v : new Date(v)));

const RowsSchema = z.array(
  z.object({
    fan_id: z.string(),
    platform_account_id: z.string(),
    eur_minor: z.coerce.number().int(),
    usd_minor: z.coerce.number().int(),
    first_seen_at: date,
    field: z.enum(['outfits', 'desires']),
    value: z.string(),
    observed_at: date,
    played: z.array(z.string()).nullable(),
    flags: z.unknown(),
  }),
);

/**
 * A fan whose age is in doubt, who was blocked and reported as a minor, or to whom nothing is written never counts:
 * his envies never reach the board nor decide a script (Sécurité, 04/12/2026). Flags that no longer read hold him out
 * as a doubt would (failure closed, as `to-talk`).
 */
const KEPT_OUT_FLAGS = ['ageDisputed', 'minorReport', 'doNotContact'] as const;

function keptOut(flags: unknown): boolean {
  const read = FanFlagsSchema.safeParse(flags ?? {});
  if (!read.success) return true;
  return KEPT_OUT_FLAGS.some((flag) => read.data[flag] !== undefined);
}

/** How a list field's items are kept in one value (`fans` card, ADR 0085 § 1). */
const LIST_SEPARATOR = ' · ';

const itemsOf = (value: string): string[] =>
  value
    .split(LIST_SEPARATOR)
    .map((item) => item.trim())
    .filter((item) => item !== '');

/** `null` when the reader is neither her owner nor an active manager with her on his list. */
export function wishFansForTeam(
  db: Database,
  creatorId: CreatorId,
  userId: string,
  now: Date,
): Promise<{ readonly accounts: readonly string[]; readonly fans: readonly WishFanRow[] } | null> {
  return withTenantMember(db, creatorId, userId, async (tx, scope) => {
    if (scope !== 'owner' && scope !== 'agency') return null;
    if (scope === 'agency' && !(await onCreatorList(tx, userId, creatorId))) return null;
    const { tiers, rateMicros } = await tiersAndRate(tx, creatorId);
    const accounts = await tx.execute(
      sql`select id from platform_accounts where creator_id = ${creatorId}::uuid order by id`,
    );
    // Only fans who paid (a row in her register): a fan who never paid never counts, whatever the setting.
    const result = await tx.execute(sql`
      with ${paidTables(creatorId)},
      card as (
        select fan_id, lower(regexp_replace(trim(key), '\\s+', '_', 'g')) as field, value, observed_at
          from fan_facts
         where creator_id = ${creatorId}::uuid and category <> 'operator_note' and superseded_by is null
           and (expires_at is null or expires_at > ${now}) and value <> '')
      select f.id as fan_id, f.platform_account_id, p.eur_minor, p.usd_minor,
             case when f.resumed is true then coalesce(least(f.platform_since, f.first_seen_at), 'epoch'::timestamptz)
                  else f.first_seen_at end as first_seen_at,
             c.field, c.value, c.observed_at, f.flags,
             (select array_agg(distinct r.script_ref) from script_runs r join conversations v on v.id = r.conversation_id
               where r.creator_id = ${creatorId}::uuid and v.fan_id = f.id) as played
        from fans f
        join paid p on p.account = f.platform_account_id and p.fan = f.platform_fan_id
        join card c on c.fan_id = f.id and c.field in ('outfits', 'desires')
       where f.creator_id = ${creatorId}::uuid
         and not (coalesce(f.flags, '{}'::jsonb) ?| ${sql.param([...KEPT_OUT_FLAGS])}::text[])
       order by f.id, c.field`);
    const byFan = new Map<
      string,
      { row: z.infer<typeof RowsSchema>[number]; outfits: string[]; desires: string[]; notedAt: Date }
    >();
    for (const row of RowsSchema.parse(result.rows)) {
      if (keptOut(row.flags)) continue;
      // One row per fan and field; his id groups them and never leaves this reader.
      const fan = row.fan_id;
      const entry = byFan.get(fan) ?? { row, outfits: [], desires: [], notedAt: row.observed_at };
      entry[row.field].push(...itemsOf(row.value));
      if (row.observed_at > entry.notedAt) entry.notedAt = row.observed_at;
      byFan.set(fan, entry);
    }
    return {
      accounts: z
        .array(z.object({ id: z.string() }))
        .parse(accounts.rows)
        .map((account) => account.id),
      fans: [...byFan.values()].map(({ row, outfits, desires, notedAt }) => {
        const spentMinor = spentOf(row.eur_minor, row.usd_minor, rateMicros);
        return {
          platformAccountId: row.platform_account_id,
          tier: fanTierOf({ spentMinor, fanSince: row.first_seen_at }, tiers, now),
          spentMinor,
          notedAt,
          outfits,
          desires,
          played: row.played ?? [],
        };
      }),
    };
  });
}
