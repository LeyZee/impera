import { sql, withTenantMember, type Database, type Transaction } from '@impera/db';
import { z } from 'zod';

import { blockedSql } from '../../../fans';
import type { LyahCreatorFacts, LyahTodayReader } from '../../domain/lyah-today';

import { registerSales } from './register-sales';

const count = z.union([z.number(), z.string()]).transform(Number).pipe(z.number().int().nonnegative());
const FactsSchema = z.array(
  z.object({
    conversations: count,
    sales_eur_minor: count,
    sales_usd_minor: count,
    sales: count,
    fans_waiting: count,
    ai_cost_micro_usd: count,
  }),
);
/** A Dashboard read never holds a connection of the small server longer than this. */
const STATEMENT_TIMEOUT = '15s';

/**
 * « Lyah aujourd'hui » (`GET /v1/dashboard/lyah`): one creator at a time, inside her tenant and with the reader's team
 * scope, one statement. Over the window: the conversations where the AI wrote, what the register says her account sold
 * (`registerSales`, refunds off), her AI calls' exact cost; and now, the fans waiting
 * for an answer for more than 30 minutes with nothing under way (the Dashboard's « Sans réponse » net, P3-11).
 */
export function createLyahTodayReader(db: Database): LyahTodayReader {
  return {
    read: ({ creatorId, userId, from, to }) =>
      withTenantMember(db, creatorId, userId, async (tx, scope): Promise<LyahCreatorFacts | undefined> => {
        if (scope === 'self') return undefined;
        await tx.execute(sql.raw(`set local statement_timeout = '${STATEMENT_TIMEOUT}'`));
        return lyahFactsOf(tx, creatorId, from, to);
      }),
  };
}

/** One creator's facts over a window, inside her tenant transaction (shared with Lyah › Aperçu). */
export async function lyahFactsOf(
  tx: Transaction,
  creatorId: string,
  from: Date,
  to: Date,
): Promise<LyahCreatorFacts | undefined> {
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
      (select coalesce(sum(s.minor), 0) from (${registerSales(creatorId, fromAt, toAt)}) s
        where s.side = 'ai' and s.currency = 'EUR') as sales_eur_minor,
      (select coalesce(sum(s.minor), 0) from (${registerSales(creatorId, fromAt, toAt)}) s
        where s.side = 'ai' and s.currency = 'USD') as sales_usd_minor,
      (select count(*) from (${registerSales(creatorId, fromAt, toAt)}) s
        where s.side = 'ai' and s.minor > 0) as sales,
      (select count(*) from conversations c
        where c.creator_id = ${creatorId}::uuid
          and c.state in ('idle', 'pending', 'drafting')
          and c.last_inbound_at < ${toAt}::timestamptz - interval '30 minutes'
          and (c.last_outbound_at is null or c.last_outbound_at < c.last_inbound_at)
          and not ${blockedSql(sql`c.fan_id`)}
          and not exists (select 1 from drafts d
                   where d.conversation_id = c.id and d.status = 'pending')
          -- Her short silence holds after his latest message (Charles 23/12/2026): quiet on purpose, not waiting.
          and not exists (select 1 from conversation_events ss
                   where ss.conversation_id = c.id and ss.type = 'reply_deferred'
                     and ss.payload ->> 'reason' = 'short_silence'
                     and (ss.payload ->> 'until')::timestamptz > ${toAt}::timestamptz
                     and ss.created_at >= c.last_inbound_at)) as fans_waiting,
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
    sales: row.sales,
    fansWaiting: row.fans_waiting,
    aiCostMicroUsd: row.ai_cost_micro_usd,
  };
}
