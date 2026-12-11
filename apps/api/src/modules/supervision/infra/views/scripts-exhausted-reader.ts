import { sql, withTenantMember, type Database } from '@impera/db';
import { z } from 'zod';

const count = z.union([z.number(), z.string()]).transform(Number).pipe(z.number().int().nonnegative());
const RowsSchema = z.array(z.object({ conversations: count }));
/** A read never holds a connection of the small server longer than this. */
const STATEMENT_TIMEOUT = '15s';

/**
 * Her conversations where Lyah has no script left to open (ADR 0150 § 9) at the time read: the last of their
 * `scripts_exhausted` and `script_started` events is the first, the rule the agent keeps to say it once. The owner's
 * alone (`withTenantMember`, scope `owner`): `undefined` for anyone else, a manager included.
 */
export function createScriptsExhaustedReader(db: Database): {
  read(creatorId: string, userId: string): Promise<number | undefined>;
} {
  return {
    read: (creatorId, userId) =>
      withTenantMember(db, creatorId, userId, async (tx, scope) => {
        if (scope !== 'owner') return undefined;
        await tx.execute(sql.raw(`set local statement_timeout = '${STATEMENT_TIMEOUT}'`));
        const rows = RowsSchema.parse(
          (
            await tx.execute(sql`
              select count(*) filter (where last.type = 'scripts_exhausted') as conversations
                from (select distinct on (e.conversation_id) e.type
                        from conversation_events e
                       where e.creator_id = ${creatorId}::uuid
                         and e.type in ('scripts_exhausted', 'script_started')
                       order by e.conversation_id, e.seq desc) last`)
          ).rows,
        );
        return rows[0]?.conversations ?? 0;
      }),
  };
}
