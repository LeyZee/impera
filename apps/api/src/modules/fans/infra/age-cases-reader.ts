import { FanFlagsSchema, FanIdSchema, type AgeCase, type CreatorId, type UserId } from '@impera/contracts';
import { sql, withTenantMember, type Database } from '@impera/db';
import { z } from 'zod';

/** At most this many cases at once: the first reading of an imported history may raise a few, never this many. */
const CASES_MAX = 100;

const RowSchema = z.object({
  id: FanIdSchema,
  display_name: z.string(),
  handle: z.string(),
  flags: z.unknown(),
  requested_by_name: z.string().nullable(),
});

/**
 * The fans of one creator whose age waits on a person (ADR 0178 § 2): his age in doubt and nothing decided, or
 * « Bloquer et signaler » decided and a step still to tick. Read under her tenant as the reader: the owner and an
 * active manager only, `null` for anyone else (a chatter never sees the cases nor their signs, scene 7). His pseudo
 * and her account's handle on the platform, never his words.
 */
export type AgeCasesReader = (creatorId: CreatorId, userId: UserId) => Promise<AgeCase[] | null>;

export function createAgeCasesReader(db: Database): AgeCasesReader {
  return (creatorId, userId) =>
    withTenantMember(db, creatorId, userId, async (tx, scope) => {
      if (scope !== 'owner' && scope !== 'agency') return null;
      const rows = await tx.execute(sql`
        select f.id, f.display_name, pa.handle, f.flags, u.name as requested_by_name
        from fans f
        join platform_accounts pa on pa.id = f.platform_account_id
        left join "user" u on u.id = f.flags->'ageLiftRequest'->>'by'
        where f.creator_id = ${creatorId}
          and f.flags ? 'ageDisputed'
          and (
            not (f.flags ? 'minorReport')
            or not (f.flags->'minorReport' ? 'blockedAt')
            or not (f.flags->'minorReport' ? 'reportedAt')
          )
        order by f.last_seen_at desc
        limit ${CASES_MAX}`);
      return rows.rows.flatMap((raw): AgeCase[] => {
        const row = RowSchema.safeParse(raw);
        const flags = row.success ? FanFlagsSchema.safeParse(row.data.flags) : null;
        // A row that does not read is left out, never a guess: the fan's own sheet still says « Ne lui écris pas ».
        if (!row.success || flags?.success !== true) return [];
        return [
          {
            fanId: row.data.id,
            pseudo: row.data.display_name,
            accountHandle: row.data.handle,
            flags: flags.data,
            ...(row.data.requested_by_name !== null && { requestedByName: row.data.requested_by_name }),
          },
        ];
      });
    });
}
