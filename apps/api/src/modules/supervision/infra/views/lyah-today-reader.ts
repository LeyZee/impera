import { sql, withTenantMember, type Database } from '@impera/db';
import { z } from 'zod';

import type { LyahCreatorFacts, LyahTodayReader } from '../../domain/lyah-today';

const count = z.union([z.number(), z.string()]).transform(Number).pipe(z.number().int().nonnegative());
const FactsSchema = z.array(
  z.object({
    conversations: count,
    sales_eur_minor: count,
    sales_usd_minor: count,
    fans_waiting: count,
    ai_cost_micro_usd: count,
  }),
);
/** A Dashboard read never holds a connection of the small server longer than this. */
const STATEMENT_TIMEOUT = '15s';

/**
 * « Lyah aujourd'hui » (`GET /v1/dashboard/lyah`): one creator at a time, inside her tenant and with the reader's team
 * scope, one statement. Over the window: the conversations where the AI wrote, her paid messages written by the AI and
 * bought (dated by their sending, as the Dashboard's best fans), her AI calls' exact cost; and now, the fans waiting
 * for an answer for more than 30 minutes with nothing under way (the Dashboard's « Sans réponse » net, P3-11).
 */
export function createLyahTodayReader(db: Database): LyahTodayReader {
  return {
    read: ({ creatorId, userId, from, to }) =>
      withTenantMember(db, creatorId, userId, async (tx, scope): Promise<LyahCreatorFacts | undefined> => {
        if (scope === 'self') return undefined;
        await tx.execute(sql.raw(`set local statement_timeout = '${STATEMENT_TIMEOUT}'`));
        const fromAt = from.toISOString();
        const toAt = to.toISOString();
        const parsed = FactsSchema.safeParse(
          (
            await tx.execute(sql`
              select
                (select count(distinct m.conversation_id) from messages m
                  where m.creator_id = ${creatorId}::uuid and m.direction = 'outbound' and m.author = 'ai'
                    and m.platform_created_at >= ${fromAt}::timestamptz
                    and m.platform_created_at < ${toAt}::timestamptz) as conversations,
                (select coalesce(sum(m.price_minor), 0) from messages m
                  where m.creator_id = ${creatorId}::uuid and m.direction = 'outbound' and m.author = 'ai'
                    and m.is_paid and m.price_minor > 0 and m.currency = 'EUR'
                    and m.platform_created_at >= ${fromAt}::timestamptz
                    and m.platform_created_at < ${toAt}::timestamptz) as sales_eur_minor,
                (select coalesce(sum(m.price_minor), 0) from messages m
                  where m.creator_id = ${creatorId}::uuid and m.direction = 'outbound' and m.author = 'ai'
                    and m.is_paid and m.price_minor > 0 and m.currency = 'USD'
                    and m.platform_created_at >= ${fromAt}::timestamptz
                    and m.platform_created_at < ${toAt}::timestamptz) as sales_usd_minor,
                (select count(*) from conversations c
                  where c.creator_id = ${creatorId}::uuid
                    and c.state in ('idle', 'pending', 'drafting')
                    and c.last_inbound_at < ${toAt}::timestamptz - interval '30 minutes'
                    and (c.last_outbound_at is null or c.last_outbound_at < c.last_inbound_at)
                    and not exists (select 1 from drafts d
                                     where d.conversation_id = c.id and d.status = 'pending')) as fans_waiting,
                (select coalesce(sum(l.cost_micro_usd), 0) from llm_calls l
                  where l.creator_id = ${creatorId}::uuid
                    and l.created_at >= ${fromAt}::timestamptz
                    and l.created_at < ${toAt}::timestamptz) as ai_cost_micro_usd`)
          ).rows,
        );
        if (!parsed.success) throw new Error('lyah today: unexpected rows');
        const [row] = parsed.data;
        if (row === undefined) return undefined;
        return {
          conversations: row.conversations,
          salesEurMinor: row.sales_eur_minor,
          salesUsdMinor: row.sales_usd_minor,
          fansWaiting: row.fans_waiting,
          aiCostMicroUsd: row.ai_cost_micro_usd,
        };
      }),
  };
}
