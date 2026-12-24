import {
  ageMutedOf,
  ConversationModeSchema,
  ConversationStateSchema,
  HandoffCauseSchema,
} from '@impera/contracts';
import { agentHas, sql, withTenantMember, type Database, type Transaction } from '@impera/db';
import { z } from 'zod';

import type { LyahOverviewFacts, LyahOverviewReader } from '../../domain/lyah-overview';

import { lyahFactsOf } from './lyah-today-reader';
import { registerSales } from './register-sales';

const count = z.union([z.number(), z.string()]).transform(Number).pipe(z.number().int().nonnegative());
const timestamp = z.union([z.date(), z.string()]).transform((value) => new Date(value));
/** A Dashboard read never holds a connection of the small server longer than this. */
const STATEMENT_TIMEOUT = '15s';
/** The hour a night starts, as the card's domain (`lyahNight`): kept equal by the integration test. */
const NIGHT_SHIFT = "interval '18 hours'";
const HOUR_MS = 3_600_000;

async function rows<T>(tx: Transaction, schema: z.ZodType<T>, query: ReturnType<typeof sql>): Promise<T[]> {
  const parsed = z.array(schema).safeParse((await tx.execute(query)).rows);
  if (!parsed.success) throw new Error('lyah overview: unexpected rows');
  return parsed.data;
}

/**
 * Lyah › Aperçu (`GET /v1/lyah/overview`): one creator at a time, inside her tenant and with the reader's team scope.
 * The period's facts are the card's own query; then her nights (the register's sales of her account, AI cost, the cap's
 * handoffs), why she handed over, the AI against the people per conversation, and the AI calls of the last 24 hours.
 */
export function createLyahOverviewReader(db: Database): LyahOverviewReader {
  return {
    read: ({ creatorId, userId, from, to, nightsFrom, timeZone, hoursFrom }) =>
      withTenantMember(db, creatorId, userId, async (tx, scope): Promise<LyahOverviewFacts | undefined> => {
        if (scope === 'self') return undefined;
        await tx.execute(sql.raw(`set local statement_timeout = '${STATEMENT_TIMEOUT}'`));
        const period = await lyahFactsOf(tx, creatorId, from, to);
        if (period === undefined) return undefined;
        const fromAt = from.toISOString();
        const toAt = to.toISOString();
        const nightsAt = nightsFrom.toISOString();
        const night = (column: string) =>
          sql.raw(
            `((date_trunc('day', (${column} at time zone '${timeZone.replaceAll("'", "''")}') - ${NIGHT_SHIFT}) + ${NIGHT_SHIFT}) at time zone '${timeZone.replaceAll("'", "''")}')`,
          );

        const [creator] = await rows(
          tx,
          z.object({ name: z.string().min(1) }),
          sql`select display_name as name from creators where id = ${creatorId}::uuid`,
        );
        const sales = await rows(
          tx,
          z.object({ night: timestamp, eur: count, usd: count }),
          sql`select ${night('s.occurred_at')} as night,
                     coalesce(sum(s.minor) filter (where s.currency = 'EUR'), 0) as eur,
                     coalesce(sum(s.minor) filter (where s.currency = 'USD'), 0) as usd
                from (${registerSales(creatorId, nightsAt, toAt)}) s
               where s.side = 'ai'
               group by 1`,
        );
        // The night in progress starts within the last 25 hours, clock change included: the domain keeps its own hours.
        const soldHours = await rows(
          tx,
          z.object({ hour: timestamp, eur: count, usd: count }),
          sql`select date_trunc('hour', s.occurred_at) as hour,
                     coalesce(sum(s.minor) filter (where s.currency = 'EUR'), 0) as eur,
                     coalesce(sum(s.minor) filter (where s.currency = 'USD'), 0) as usd
                from (${registerSales(creatorId, new Date(to.getTime() - 25 * HOUR_MS).toISOString(), toAt)}) s
               where s.side = 'ai'
               group by 1`,
        );
        const costs = await rows(
          tx,
          z.object({ night: timestamp, micro: count }),
          sql`select ${night('l.created_at')} as night, coalesce(sum(l.cost_micro_usd), 0) as micro
                from llm_calls l
               where l.creator_id = ${creatorId}::uuid
                 and l.created_at >= ${nightsAt}::timestamptz and l.created_at < ${toAt}::timestamptz
               group by 1`,
        );
        const caps = await rows(
          tx,
          z.object({ night: timestamp }),
          sql`select distinct ${night('e.created_at')} as night
                from conversation_events e
               where e.creator_id = ${creatorId}::uuid and e.type = 'handoff_requested'
                 and e.payload->>'cause' = 'budget'
                 and e.created_at >= ${nightsAt}::timestamptz and e.created_at < ${toAt}::timestamptz`,
        );
        const handoffs = await rows(
          tx,
          z.object({ cause: HandoffCauseSchema, count }),
          sql`select e.payload->>'cause' as cause, count(*) as count
                from conversation_events e
               where e.creator_id = ${creatorId}::uuid and e.type = 'handoff_requested'
                 and e.created_at >= ${fromAt}::timestamptz and e.created_at < ${toAt}::timestamptz
               group by 1`,
        );
        const sides = await rows(
          tx,
          z.object({ author: z.enum(['ai', 'human']), conversations: count }),
          sql`select m.author, count(distinct m.conversation_id) as conversations
                from messages m
               where m.creator_id = ${creatorId}::uuid and m.direction = 'outbound' and m.author in ('ai', 'human')
                 and m.platform_created_at >= ${fromAt}::timestamptz and m.platform_created_at < ${toAt}::timestamptz
               group by m.author`,
        );
        const sold = await rows(
          tx,
          z.object({ side: z.enum(['ai', 'human']), eur: count, usd: count }),
          sql`select s.side, coalesce(sum(s.minor) filter (where s.currency = 'EUR'), 0) as eur,
                     coalesce(sum(s.minor) filter (where s.currency = 'USD'), 0) as usd
                from (${registerSales(creatorId, fromAt, toAt)}) s
               group by s.side`,
        );
        const hours = await rows(
          tx,
          z.object({ hour: timestamp, calls: count, failed: count, fallback: count }),
          sql`select date_trunc('hour', l.created_at) as hour, count(*) as calls,
                     count(*) filter (where l.status <> 'ok') as failed,
                     count(*) filter (where l.is_fallback) as fallback
                from llm_calls l
               where l.creator_id = ${creatorId}::uuid
                 and l.created_at >= ${hoursFrom.toISOString()}::timestamptz and l.created_at < ${toAt}::timestamptz
               group by 1`,
        );
        // Who answers the fans who wrote over the period: held by a person as `holderFor` reads it (routed to them, or
        // their takeover the last word on the hand), his flags read once per kind of row by `ageMutedOf`.
        const talks = await rows(
          tx,
          z.object({
            state: ConversationStateSchema,
            mode: ConversationModeSchema,
            held: z.boolean(),
            entrusted: z.boolean(),
            flags: z.unknown(),
            count,
          }),
          sql`select c.state, c.mode,
                     (c.routed_to_user_id is not null or (c.state = 'human' and coalesce((
                        select e.type = 'takeover_started' from conversation_events e
                         where e.conversation_id = c.id
                           and e.type in ('takeover_started', 'takeover_ended', 'handoff_requested')
                         order by e.seq desc limit 1), false))) as held,
                     ${agentHas(sql`f`)} as entrusted, f.flags, count(*) as count
                from conversations c join fans f on f.id = c.fan_id
               where c.creator_id = ${creatorId}::uuid
                 and c.last_inbound_at >= ${fromAt}::timestamptz and c.last_inbound_at < ${toAt}::timestamptz
               group by 1, 2, 3, 4, 5`,
        );

        const nights = new Map<
          number,
          { salesEurMinor: number; salesUsdMinor: number; aiCostMicroUsd: number; capHit: boolean }
        >();
        const nightOf = (at: Date) => {
          const known = nights.get(at.getTime());
          if (known !== undefined) return known;
          const fresh = { salesEurMinor: 0, salesUsdMinor: 0, aiCostMicroUsd: 0, capHit: false };
          nights.set(at.getTime(), fresh);
          return fresh;
        };
        for (const row of sales)
          Object.assign(nightOf(row.night), { salesEurMinor: row.eur, salesUsdMinor: row.usd });
        for (const row of costs) nightOf(row.night).aiCostMicroUsd = row.micro;
        for (const row of caps) nightOf(row.night).capHit = true;

        const side = (author: 'ai' | 'human') => {
          const sales = sold.find((one) => one.side === author);
          return {
            conversations: sides.find((one) => one.author === author)?.conversations ?? 0,
            salesEurMinor: sales?.eur ?? 0,
            salesUsdMinor: sales?.usd ?? 0,
          };
        };
        return {
          name: creator?.name ?? '—',
          period,
          nights: [...nights].map(([at, facts]) => ({ from: new Date(at), ...facts })),
          soldHours: soldHours.map((row) => ({
            from: row.hour,
            salesEurMinor: row.eur,
            salesUsdMinor: row.usd,
          })),
          handoffs,
          team: { ai: side('ai'), human: side('human') },
          hours: hours.map((row) => ({
            from: row.hour,
            calls: row.calls,
            failed: row.failed,
            fallback: row.fallback,
          })),
          talks: talks.map((row) => ({
            state: row.state,
            mode: row.mode,
            held: row.held,
            entrusted: row.entrusted,
            ageMuted: ageMutedOf(row.flags),
            count: row.count,
          })),
        };
      }),
  };
}
