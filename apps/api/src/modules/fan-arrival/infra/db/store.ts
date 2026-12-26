import { ArrivalMediaSchema, ArrivalSlotSchema, CreatorProfileSchema } from '@impera/contracts';
import {
  and,
  eq,
  inArray,
  schema,
  sql,
  withCreatorAccount,
  withTenant,
  withTenantMember,
  type Database,
  type Transaction,
} from '@impera/db';
import { z } from 'zod';

import type { ArrivalStore } from '../../domain/ports';
import type { Arrival } from '../../domain/rate';
import type { TextVersion } from '../../domain/trial';

const texts = schema.arrivalTexts;
const reads = schema.arrivalReads;
const chains = schema.welcomeReads;
const ChainTextsSchema = z
  .array(z.object({ text: z.string() }).transform((step) => step.text))
  // Words of hers beside his name: a message of `%NAME%` alone would read any short one as her welcome.
  .transform((all) => all.filter((text) => /[\p{L}\p{N}]/u.test(text.replaceAll('%NAME%', ''))));

/** A page never holds a connection of the small server longer than this. */
const STATEMENT_TIMEOUT = '15s';
/** Enough past versions to know a message sent before her last change, bounded: a pattern each, tried on each message. */
const WELCOME_TEXTS_MAX = 20;

const instant = z.union([z.string(), z.date()]).transform((v) => (v instanceof Date ? v : new Date(v)));
const count = z.union([z.number(), z.string()]).transform(Number).pipe(z.number().int().nonnegative());
const HeadSchema = z.array(z.object({ timezone: z.string(), first_read_at: instant.nullable() }));
const SeenSchema = z.array(
  z.object({ arrival: CreatorProfileSchema.shape.arrival.unwrap(), read_at: instant }),
);
const ArrivalRowsSchema = z.array(
  z.object({
    day: z.iso.date(),
    arrived_at: instant,
    wrote_at: instant.nullable(),
    touched_at: instant.nullable(),
    answered_at: instant.nullable(),
    welcomes_before: count,
  }),
);
const OfficialSchema = z.array(z.object({ day: z.iso.date(), subscribers: count }));

export const versionOf = (row: typeof texts.$inferSelect): TextVersion => ({
  id: row.id,
  slot: ArrivalSlotSchema.parse(row.slot),
  texts: row.texts,
  media: ArrivalMediaSchema.parse(row.media),
  mediaSeconds: row.mediaSeconds,
  mediaRefs: row.mediaRefs,
  delaySeconds: row.delaySeconds,
  pasted: row.pasted,
  at: row.createdAt,
});

/**
 * Who arrived since `since`: the first message Impera holds of his conversation dates him. A fan followed before Impera
 * (« fan repris »), or who bought before that message, did not arrive then. `first_seen_at` is written when Impera reads
 * him, never before his first message: it only spares the older fans' messages.
 */
async function arrivalsOf(
  tx: Transaction,
  creatorId: string,
  since: Date,
  timeZone: string,
): Promise<readonly Arrival[]> {
  const from = sql`${since.toISOString()}::timestamptz`;
  const rows = await tx.execute(sql`
    with firsts as (
      select c.id, c.fan_id,
             min(m.platform_created_at) as arrived_at,
             min(m.platform_created_at) filter (
               where m.direction = 'inbound' and m.origin is distinct from 'hook') as wrote_at,
             min(m.platform_created_at) filter (
               where m.direction = 'inbound' and m.origin = 'hook') as touched_at
        from fans f
        join conversations c on c.fan_id = f.id
        join messages m on m.conversation_id = c.id
       where f.creator_id = ${creatorId}::uuid and f.first_seen_at >= ${from} and f.resumed is not true
       group by c.id, c.fan_id
      having min(m.platform_created_at) >= ${from}
    )
    select to_char(x.arrived_at at time zone ${timeZone}, 'YYYY-MM-DD') as day,
           x.arrived_at, x.wrote_at, x.touched_at,
           (select min(m.platform_created_at) from messages m
             where m.conversation_id = x.id and m.direction = 'outbound' and m.origin is null
               and m.platform_created_at >= x.touched_at) as answered_at,
           (select count(*) from messages m
             where m.conversation_id = x.id and m.origin = 'welcome'
               and m.platform_created_at <= x.wrote_at) as welcomes_before
      from firsts x
      join fans f on f.id = x.fan_id
     where not exists (
       select 1 from platform_sales s
        where s.creator_id = f.creator_id and s.platform_account_id = f.platform_account_id
          and s.platform_fan_id = f.platform_fan_id and s.occurred_at < x.arrived_at)`);
  return ArrivalRowsSchema.parse(rows.rows).map((row) => ({
    day: row.day,
    arrivedAt: row.arrived_at,
    wroteAt: row.wrote_at,
    touchedAt: row.touched_at,
    answeredAt: row.answered_at,
    welcomesBefore: row.welcomes_before,
  }));
}

export function createDrizzleArrivalStore(db: Database): ArrivalStore {
  return {
    hers: (userId) =>
      withCreatorAccount(db, userId, async (tx, creatorId) => {
        const versions = await tx
          .select()
          .from(texts)
          .where(eq(texts.creatorId, creatorId))
          .orderBy(texts.createdAt, texts.id);
        const read = await tx.select({ id: reads.textId }).from(reads).where(eq(reads.creatorId, creatorId));
        return { versions: versions.map(versionOf), read: new Set(read.map((one) => one.id)) };
      }),

    reread: (userId, ids) =>
      withCreatorAccount(db, userId, async (tx, creatorId) => {
        const hers = await tx
          .select({ id: texts.id })
          .from(texts)
          .where(and(eq(texts.creatorId, creatorId), inArray(texts.id, [...ids])));
        if (hers.length === 0) return;
        await tx
          .insert(reads)
          .values(hers.map(({ id }) => ({ creatorId, textId: id, readBy: userId })))
          .onConflictDoNothing();
      }),

    read: (creatorId, userId, since) =>
      withTenantMember(db, creatorId, userId, async (tx, scope) => {
        if (scope === 'self') return null;
        await tx.execute(sql.raw(`set local statement_timeout = '${STATEMENT_TIMEOUT}'`));
        const [head] = HeadSchema.parse(
          (
            await tx.execute(sql`
              select c.timezone, (select min(a.first_poll_at) from platform_accounts a
                                   where a.creator_id = c.id and a.platform = 'reveal') as first_read_at
                from creators c where c.id = ${creatorId}::uuid`)
          ).rows,
        );
        if (head === undefined) return null;
        const readFrom =
          head.first_read_at !== null && head.first_read_at > since ? head.first_read_at : since;
        const versions = await tx
          .select()
          .from(texts)
          .where(eq(texts.creatorId, creatorId))
          .orderBy(texts.createdAt, texts.id);
        // Two accounts of hers: the one read last speaks.
        const [seen] = SeenSchema.parse(
          (
            await tx.execute(sql`
              select a.arrival_seen as arrival, a.arrival_seen_at as read_at from platform_accounts a
               where a.creator_id = ${creatorId}::uuid and a.arrival_seen_at is not null
                 and a.arrival_seen is not null
               order by a.arrival_seen_at desc limit 1`)
          ).rows,
        );
        // Two accounts of hers on one day add up.
        const official = OfficialSchema.parse(
          (
            await tx.execute(sql`
              select to_char(s.day, 'YYYY-MM-DD') as day, sum(s.new_subscribers) as subscribers
                from platform_daily_stats s
               where s.creator_id = ${creatorId}::uuid and s.day >= ${since.toISOString().slice(0, 10)}::date
               group by s.day`)
          ).rows,
        );
        return {
          timeZone: head.timezone,
          firstReadAt: head.first_read_at,
          versions: versions.map(versionOf),
          seen: seen === undefined ? null : { ...seen.arrival, at: seen.read_at },
          arrivals: await arrivalsOf(tx, creatorId, readFrom, head.timezone),
          officialByDay: new Map(official.map((row) => [row.day, row.subscribers])),
        };
      }),

    add: (creatorId, userId, body) =>
      withTenantMember(db, creatorId, userId, async (tx, scope) => {
        if (scope === 'self') return false;
        await tx
          .insert(texts)
          .values({
            id: body.id,
            creatorId,
            slot: body.slot,
            texts: body.texts,
            media: body.media,
            mediaSeconds: body.mediaSeconds,
            mediaRefs: body.mediaRefs,
            delaySeconds: body.delaySeconds,
            pasted: body.pasted,
            createdBy: userId,
          })
          .onConflictDoNothing();
        return true;
      }),

    welcomeTexts: (creatorId) =>
      withTenant(db, creatorId, async (tx) => {
        const rows = await tx
          .select({ texts: texts.texts })
          .from(texts)
          .where(
            and(
              eq(texts.creatorId, creatorId),
              eq(texts.pasted, true),
              inArray(texts.slot, ['welcome_1', 'welcome_2', 'welcome_3']),
            ),
          )
          .orderBy(sql`${texts.createdAt} desc`)
          .limit(WELCOME_TEXTS_MAX);
        // What the platform itself said it sends, the messages nobody told Impera about included (ADR 0214).
        const read = await tx
          .select({ steps: chains.steps })
          .from(chains)
          .where(eq(chains.creatorId, creatorId));
        const there = read.flatMap((row) => ChainTextsSchema.parse(row.steps));
        return [...new Set([...there, ...rows.flatMap((row) => row.texts)])];
      }),
  };
}
