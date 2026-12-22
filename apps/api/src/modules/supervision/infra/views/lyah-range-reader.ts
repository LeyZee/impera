import { sql, withTenantMember, type Database } from '@impera/db';
import { z } from 'zod';

import type { LyahRangeFacts, LyahRangeReader, LyahRangeSideFacts } from '../../domain/lyah-range';

import { registerSales } from './register-sales';

const count = z.union([z.number(), z.string()]).transform(Number).pipe(z.number().int().nonnegative());
/** A read never holds a connection of the small server longer than this. */
const STATEMENT_TIMEOUT = '15s';

const SidesSchema = z.array(z.object({ author: z.enum(['ai', 'human']), conversations: count }));
const SoldSchema = z.array(z.object({ side: z.enum(['ai', 'human']), sales: count, eur: count, usd: count }));
const CostSchema = z.array(z.object({ micro: count }));

/**
 * Lyah face à l'équipe over a range (ADR 0194 § 2, item 6): one creator at a time, inside her tenant and with the
 * reader's team scope. By the AI or a person: the conversations written to, the sales the register gives their
 * account and their amounts by currency, refunds off (as Lyah › Aperçu); and her AI calls' exact cost.
 */
export function createLyahRangeReader(db: Database): LyahRangeReader {
  return {
    read: ({ creatorId, userId, from, to }) =>
      withTenantMember(db, creatorId, userId, async (tx, scope): Promise<LyahRangeFacts | undefined> => {
        // The owner's weekly review alone (ADR 0194 § 1, Sécurité): a manager reads Lyah on the screens that exist.
        if (scope !== 'owner') return undefined;
        await tx.execute(sql.raw(`set local statement_timeout = '${STATEMENT_TIMEOUT}'`));
        const fromAt = from.toISOString();
        const toAt = to.toISOString();
        const sides = SidesSchema.safeParse(
          (
            await tx.execute(sql`
              select m.author, count(distinct m.conversation_id) as conversations
                from messages m
               where m.creator_id = ${creatorId}::uuid and m.direction = 'outbound' and m.author in ('ai', 'human')
                 and m.platform_created_at >= ${fromAt}::timestamptz and m.platform_created_at < ${toAt}::timestamptz
               group by m.author`)
          ).rows,
        );
        const sold = SoldSchema.safeParse(
          (
            await tx.execute(sql`
              select s.side, count(*) as sales,
                     coalesce(sum(s.minor) filter (where s.currency = 'EUR'), 0) as eur,
                     coalesce(sum(s.minor) filter (where s.currency = 'USD'), 0) as usd
                from (${registerSales(creatorId, fromAt, toAt)}) s
               group by s.side`)
          ).rows,
        );
        const cost = CostSchema.safeParse(
          (
            await tx.execute(sql`
              select coalesce(sum(l.cost_micro_usd), 0) as micro from llm_calls l
               where l.creator_id = ${creatorId}::uuid
                 and l.created_at >= ${fromAt}::timestamptz and l.created_at < ${toAt}::timestamptz`)
          ).rows,
        );
        if (!sides.success || !sold.success || !cost.success) throw new Error('lyah range: unexpected rows');
        const side = (author: 'ai' | 'human'): LyahRangeSideFacts => {
          const row = sold.data.find((one) => one.side === author);
          return {
            conversations: sides.data.find((one) => one.author === author)?.conversations ?? 0,
            sales: row?.sales ?? 0,
            salesEurMinor: row?.eur ?? 0,
            salesUsdMinor: row?.usd ?? 0,
          };
        };
        return { ai: side('ai'), human: side('human'), aiCostMicroUsd: cost.data[0]?.micro ?? 0 };
      }),
  };
}
