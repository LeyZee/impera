import { CutVerdictIdSchema, newId, type LyahCutKind } from '@impera/contracts';
import { schema, sql, withTenantMember, type Database } from '@impera/db';
import { z } from 'zod';

import type { CutVerdictStore } from '../../domain/lyah-cuts';

type SQL = ReturnType<typeof sql>;

const FoundSchema = z.array(z.object({ found: z.boolean() }));

/**
 * Whether `id` is a cut of `kind` of this creator: the same sources as the reader, any date. Her id is named in the
 * filter as well as by her RLS (revue Sécurité du 10/12: `domain_events` holds rows without a creator too).
 */
function cutExists(creatorId: string, kind: LyahCutKind, id: string): SQL {
  switch (kind) {
    case 'handoff':
      return sql`exists (select 1 from conversation_events e where e.id = ${id}::uuid and e.creator_id = ${creatorId}::uuid
        and e.type = 'handoff_requested' and e.actor not like 'human:%')`;
    case 'care':
      return sql`exists (select 1 from conversation_events e where e.id = ${id}::uuid and e.creator_id = ${creatorId}::uuid and e.type = 'care_opened')`;
    case 'flag':
      return sql`exists (select 1 from domain_events d where d.id = ${id}::uuid and d.creator_id = ${creatorId}::uuid
        and d.type = 'fan_flag_set' and d.actor not like 'human:%')`;
    case 'retry':
      return sql`exists (select 1 from drafts r where r.id = ${id}::uuid and r.creator_id = ${creatorId}::uuid
        and jsonb_typeof(r.guard_trace->'retried') = 'array' and jsonb_array_length(r.guard_trace->'retried') > 0)`;
  }
}

/**
 * The owner's verdicts on Lyah's cuts (ADR 0193 § 2), added in the creator's tenant with his team scope: the base lets
 * the owner alone read and add them, in his own name (`owner_only`); the check of the cut runs in the same transaction,
 * under her RLS, so a verdict never names a row of another creator nor a row that is not a cut.
 */
export function createCutVerdictStore(db: Database): CutVerdictStore {
  return {
    record: ({ creatorId, userId, kind, id, verdict }) =>
      withTenantMember(db, creatorId, userId, async (tx) => {
        const [row] = FoundSchema.parse(
          (await tx.execute(sql`select ${cutExists(creatorId, kind, id)} as found`)).rows,
        );
        if (row?.found !== true) return 'not_found';
        await tx.insert(schema.cutVerdicts).values({
          id: newId(CutVerdictIdSchema),
          creatorId,
          cutKind: kind,
          sourceId: id,
          verdict,
          decidedBy: userId,
        });
        return 'recorded';
      }),
  };
}
