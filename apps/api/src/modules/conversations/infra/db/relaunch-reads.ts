import { sql, type Transaction } from '@impera/db';
import { z } from 'zod';

/** A paid message she sent him and he has not bought, as the AI's relaunch reads it (ADR 0101 § 27). */
export interface UnpaidPpvRead {
  readonly messageId: string;
  readonly sentAt: Date;
  readonly priceMinor: number;
  /** `true` a script's, `false` none's, `null` when it cannot be told (no media read): the code reads it as `true`. */
  readonly inScript: boolean | null;
  readonly relaunched: boolean;
}

const instant = z.union([z.date(), z.string()]).transform((value) => new Date(value));
const RowSchema = z.object({
  id: z.uuid(),
  sent_at: instant,
  price_minor: z.coerce.number().int().positive(),
  media_count: z.coerce.number().int().nonnegative(),
  in_catalogue: z.boolean(),
  in_run: z.boolean(),
  relaunched: z.boolean(),
});

/**
 * @public
 * The paid messages of a conversation sent since `since` that he has not bought, an automation's left out (a Mass DM,
 * a welcome), the latest first, read in the caller's transaction under the creator's tenant, for the AI's relaunch
 * (ADR 0101 § 27). Whether each belongs to a script is read three ways, and any of them makes it a script's:
 * - a media it carries is a media of a step of one of her scripts (`platform_script_step_media`), whoever sent it;
 * - a step of one of his script runs was sent at the same price within `stepSlackMinutes` of it;
 * - it carries no media Impera read: it cannot be told (`null`), which the decision reads as a script's.
 * The decision itself is `ppvRelaunchDecision` (agent's domain): this read never says whether to relaunch.
 */
export async function unpaidPpvsForRelaunch(
  tx: Transaction,
  conversationId: string,
  since: Date,
  stepSlackMinutes: number,
): Promise<UnpaidPpvRead[]> {
  const result = await tx.execute(sql`
    select m.id, m.platform_created_at as sent_at, m.price_minor,
           jsonb_array_length(m.platform_media) as media_count,
           exists (
             select 1 from jsonb_array_elements(m.platform_media) e
               join platform_script_step_media s
                 on s.creator_id = m.creator_id and s.platform_media_ref = e->'ref'->>'id'
           ) as in_catalogue,
           exists (
             select 1 from script_runs r, jsonb_array_elements(r.steps) st
              where r.conversation_id = m.conversation_id
                and (st->>'priceMinor')::int = m.price_minor
                and abs(extract(epoch from ((st->>'sentAt')::timestamptz - m.platform_created_at)))
                    <= ${stepSlackMinutes}::int * 60
           ) as in_run,
           exists (
             select 1 from messages r join drafts d on d.id = r.draft_id
              where d.relaunches_message_id = m.id and r.direction = 'outbound' and r.author = 'ai'
           ) as relaunched
      from messages m
     where m.conversation_id = ${conversationId}::uuid
       and m.direction = 'outbound' and m.origin is null
       and m.price_minor is not null and m.price_minor > 0 and not m.is_paid
       and m.withdrawal is distinct from 'withdrawn'
       and m.platform_created_at >= ${since.toISOString()}::timestamptz
     order by m.platform_created_at desc`);
  return result.rows.map((row) => {
    const one = RowSchema.parse(row);
    return {
      messageId: one.id,
      sentAt: one.sent_at,
      priceMinor: one.price_minor,
      inScript: one.in_catalogue || one.in_run ? true : one.media_count === 0 ? null : false,
      relaunched: one.relaunched,
    };
  });
}
