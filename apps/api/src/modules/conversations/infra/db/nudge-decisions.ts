import {
  ConversationIdSchema,
  DraftStatusSchema,
  NUDGE_DECISIONS,
  NUDGE_DECISIONS_LISTED,
} from '@impera/contracts';
import { sql, withTenant, type Database } from '@impera/db';
import { z } from 'zod';

import { NUDGE_KEY_PREFIX } from '../../domain/nudge';
import type { NudgeDecisionsReader } from '../../domain/ports';

const instant = z.coerce.date().transform((date) => date.toISOString());
const DecisionRowsSchema = z.array(
  z.object({
    conversation_id: ConversationIdSchema,
    display_name: z.string().nullable(),
    decision: z.enum(NUDGE_DECISIONS),
    decided_at: instant,
    until: instant,
    reason: z.string().nullable(),
    code: z.string().nullable(),
    draft_status: DraftStatusSchema.nullable(),
    total: z.coerce.number().int(),
  }),
);
const WaitingRowsSchema = z.array(
  z.object({ count: z.coerce.number().int(), conversation_id: ConversationIdSchema.nullable() }),
);

/** Her last decision of each fan since `dayStart` and what waits for a person, read in her tenant (ADR 0208). */
export function createDrizzleNudgeDecisions(db: Database): NudgeDecisionsReader {
  return (creatorId, dayStart) =>
    withTenant(db, creatorId, async (tx) => {
      const since = sql`${dayStart.toISOString()}::timestamptz`;
      const isNudge = sql`starts_with(d.idempotency_key, ${NUDGE_KEY_PREFIX})`;
      const decided = await tx.execute(sql`
        with last as (
          select distinct on (e.conversation_id) e.conversation_id, e.created_at as decided_at, e.payload
            from conversation_events e
           where e.creator_id = ${creatorId}::uuid and e.type = 'nudge_judged' and e.created_at >= ${since}
           order by e.conversation_id, e.seq desc)
        select last.conversation_id, f.display_name, last.payload->>'decision' as decision, last.decided_at,
               (last.payload->>'until')::timestamptz as until, last.payload->>'reason' as reason,
               last.payload->>'code' as code, w.status as draft_status, count(*) over () as total
          from last
          join conversations c on c.id = last.conversation_id
          join fans f on f.id = c.fan_id
          left join lateral (select d.status from drafts d
                              where d.conversation_id = c.id and ${isNudge}
                                and last.payload->>'decision' = 'write'
                              order by d.created_at desc limit 1) w on true
         order by coalesce(w.status = 'pending', false) desc, last.decided_at desc, last.conversation_id
         limit ${NUDGE_DECISIONS_LISTED}`);
      const waiting = await tx.execute(sql`
        select count(*) as count, (array_agg(d.conversation_id order by d.created_at, d.id))[1] as conversation_id
          from drafts d
         where d.creator_id = ${creatorId}::uuid and d.status = 'pending' and d.placed_at is null and ${isNudge}`);
      const rows = DecisionRowsSchema.parse(decided.rows);
      const [first] = WaitingRowsSchema.parse(waiting.rows);
      return {
        toApprove: { count: first?.count ?? 0, conversationId: first?.conversation_id ?? null },
        total: rows[0]?.total ?? 0,
        items: rows.map((row) => ({
          conversationId: row.conversation_id,
          fanDisplayName: row.display_name,
          decision: row.decision,
          decidedAt: row.decided_at,
          until: row.until,
          reason: row.reason,
          code: row.code,
          draftStatus: row.draft_status,
        })),
      };
    });
}
