import {
  ConversationIdSchema,
  CreatorIdSchema,
  FanIdSchema,
  LyahCutKindSchema,
  LyahCutVerdictSchema,
} from '@impera/contracts';
import { sql, withTenantMember, type Database } from '@impera/db';
import { z } from 'zod';

import type { LyahCutRow, LyahCutsReader } from '../../domain/lyah-cuts';

type SQL = ReturnType<typeof sql>;

/** A read of the monitor never holds a connection of the small server longer than this. */
const STATEMENT_TIMEOUT = '15s';
/** Per creator and period: past this, the period is a storm, and the list is the most recent ones. */
const ROWS_MAX = 2000;

const codes = z.array(z.string());
const RowsSchema = z.array(
  z.object({
    kind: LyahCutKindSchema,
    id: z.uuid(),
    creator_id: CreatorIdSchema,
    conversation_id: ConversationIdSchema.nullable(),
    fan_id: FanIdSchema.nullable(),
    at: z.union([z.date(), z.string()]).transform((value) => new Date(value)),
    codes: z.union([codes, z.null()]).transform((value) => value ?? []),
    fan_text: z.string().nullable(),
    verdict: LyahCutVerdictSchema.nullable(),
  }),
);

/**
 * The cuts of one creator over `[from, to)` (ADR 0193 § 2), one statement inside her tenant with the reader's team
 * scope, the owner's read (the route checks the role). Four sources, each a cut of the code itself, never a person's
 * gesture:
 * - `handoff`: `handoff_requested` written by the system or the AI (a person who hands over writes `human:<id>`);
 * - `care`: `care_opened`, its signs as codes;
 * - `flag`: `fan_flag_set` of an author that is not a person (the fans' journal, `domain_events`), the flag as code;
 * - `retry`: a draft whose first answer a blocking guard set aside (`guard_trace.retried`).
 * His last message before the cut is read for the owner to judge, never written anywhere; the verdict is the last one.
 */
export function cutsQuery(creatorId: string, from: Date, to: Date): SQL {
  const fromAt = from.toISOString();
  const toAt = to.toISOString();
  return sql`
    with cuts as (
      select 'handoff' as kind, e.id, e.conversation_id, c.fan_id, e.created_at as at,
             array[e.payload->>'cause'] || coalesce(
               array(select jsonb_array_elements_text(
                 case jsonb_typeof(e.payload->'detail') when 'array' then e.payload->'detail' else '[]'::jsonb end
               )), '{}') as codes
        from conversation_events e
        join conversations c on c.id = e.conversation_id
       where e.creator_id = ${creatorId}::uuid and e.type = 'handoff_requested' and e.actor not like 'human:%'
         and e.created_at >= ${fromAt}::timestamptz and e.created_at < ${toAt}::timestamptz
      union all
      select 'care', e.id, e.conversation_id, c.fan_id, e.created_at,
             array(select jsonb_array_elements_text(
               case jsonb_typeof(e.payload->'signs') when 'array' then e.payload->'signs' else '[]'::jsonb end
             ))
        from conversation_events e
        join conversations c on c.id = e.conversation_id
       where e.creator_id = ${creatorId}::uuid and e.type = 'care_opened'
         and e.created_at >= ${fromAt}::timestamptz and e.created_at < ${toAt}::timestamptz
      union all
      select 'flag', d.id,
             (select c.id from conversations c
               where c.creator_id = d.creator_id and c.fan_id::text = d.payload->>'fanId'
               order by c.last_inbound_at desc nulls last limit 1),
             f.id, d.created_at, array[d.payload->>'flag']
        from domain_events d
        left join fans f on f.id::text = d.payload->>'fanId'
       where d.creator_id = ${creatorId}::uuid and d.type = 'fan_flag_set' and d.actor not like 'human:%'
         and d.created_at >= ${fromAt}::timestamptz and d.created_at < ${toAt}::timestamptz
      union all
      select 'retry', r.id, r.conversation_id, c.fan_id, r.created_at,
             array(select jsonb_array_elements_text(r.guard_trace->'retried'))
        from drafts r
        join conversations c on c.id = r.conversation_id
       where r.creator_id = ${creatorId}::uuid
         and jsonb_typeof(r.guard_trace->'retried') = 'array'
         and jsonb_array_length(r.guard_trace->'retried') > 0
         and r.created_at >= ${fromAt}::timestamptz and r.created_at < ${toAt}::timestamptz
    ), listed as (
      select * from cuts order by at desc limit ${ROWS_MAX}
    )
    select l.kind, l.id, ${creatorId}::uuid as creator_id, l.conversation_id, l.fan_id, l.at, l.codes,
           (select left(m.text, 500) from messages m
             where m.conversation_id = l.conversation_id and m.direction = 'inbound'
               and m.platform_created_at <= l.at
             order by m.platform_created_at desc limit 1) as fan_text,
           (select v.verdict from cut_verdicts v
             where v.creator_id = ${creatorId}::uuid and v.cut_kind = l.kind and v.source_id = l.id
             order by v.created_at desc, v.id desc limit 1) as verdict
      from listed l`;
}

export function createLyahCutsReader(db: Database): LyahCutsReader {
  return {
    read: ({ creatorId, userId, from, to }) =>
      withTenantMember(
        db,
        creatorId,
        userId,
        async (tx, scope): Promise<readonly LyahCutRow[] | undefined> => {
          if (scope === 'self') return undefined;
          await tx.execute(sql.raw(`set local statement_timeout = '${STATEMENT_TIMEOUT}'`));
          const parsed = RowsSchema.safeParse((await tx.execute(cutsQuery(creatorId, from, to))).rows);
          if (!parsed.success) throw new Error('lyah cuts: unexpected rows');
          return parsed.data.map((row) => ({
            kind: row.kind,
            id: row.id,
            creatorId: row.creator_id,
            conversationId: row.conversation_id,
            fanId: row.fan_id,
            at: row.at,
            codes: row.codes,
            fanText: row.fan_text,
            verdict: row.verdict,
          }));
        },
      ),
  };
}
