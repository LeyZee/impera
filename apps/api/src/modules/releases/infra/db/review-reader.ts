import {
  CreatorIdSchema,
  ReleaseAudienceSchema,
  ReleaseIdSchema,
  ReleasePartKindSchema,
  ReleasePartStateSchema,
  SessionStateSchema,
  type CreatorId,
} from '@impera/contracts';
import {
  sql,
  withCreatorAccount,
  withTenantJob,
  withTenantMember,
  type Database,
  type Transaction,
} from '@impera/db';
import { z } from 'zod';

import { ReleaseForbidden } from '../../domain/errors';
import { byPartOrder } from '../../domain/parts';
import type { ReleaseReviews } from '../../domain/ports';
import {
  CHARTED,
  herReviewOf,
  reviewOf,
  windowsOf,
  windowsToRead,
  type MessagesReading,
  type Purchase,
  type Reaction,
  type ReviewedRelease,
  type ReviewReading,
  type ReviewWindow,
} from '../../domain/review';

import { settingsIn } from './release-book';

/** A page never holds a connection of the small server longer than this. */
const STATEMENT_TIMEOUT = '15s';
/** The amounts of a review are in one currency: the platform's. */
const CURRENCY = 'EUR';
/** The releases read to find those the chart shows: a trial for everyone among them is left out. */
const READ_RELEASES = CHARTED * 2;

const instant = z.union([z.date(), z.string()]).transform((value) => new Date(value));
const count = z.union([z.number(), z.string()]).transform(Number).pipe(z.number().int());

const ReleaseRowsSchema = z.array(
  z.object({
    id: ReleaseIdSchema,
    title: z.string(),
    day: z.iso.date(),
    audience: ReleaseAudienceSchema,
    kind: ReleasePartKindSchema,
    state: ReleasePartStateSchema,
    at: instant,
    was_online: z.boolean(),
  }),
);
const AccountRowsSchema = z.array(
  z.object({ last_poll_at: instant.nullable(), session_state: SessionStateSchema }),
);
const ReactionRowsSchema = z.array(
  z.object({
    fan: z.string(),
    story_at: instant.nullable(),
    mass_dm_at: instant.nullable(),
    last_before: instant.nullable(),
  }),
);
const SaleRowsSchema = z.array(
  z.object({ fan: z.string(), at: instant, currency: z.string(), net: count, refunded: count }),
);
const SalesReadSchema = z.array(z.object({ read_to: instant.nullable() }));
const GoneSchema = z.array(z.object({ days: count, unknown: count, gone: count.nullable() }));

const time = (at: Date | null) => sql`${at === null ? null : at.toISOString()}::timestamptz`;

/** Her last releases with a story or a Mass DM a person said online, whatever happened to it since. */
async function releasesIn(tx: Transaction, creatorId: CreatorId): Promise<ReviewedRelease[]> {
  const rows = ReleaseRowsSchema.parse(
    (
      await tx.execute(sql`
        with last as (
          select r.id, r.title, r.day, r.audience
            from releases r
           where r.creator_id = ${creatorId}::uuid
             and exists (select 1 from release_parts o
                          where o.release_id = r.id and o.kind in ('story', 'mass_dm')
                            and (o.state = 'online' or o.was_online))
           order by r.day desc, r.id
           limit ${READ_RELEASES})
        select l.id, l.title, to_char(l.day, 'YYYY-MM-DD') as day, l.audience, p.kind, p.state, p.at, p.was_online
          from last l join release_parts p on p.release_id = l.id`)
    ).rows,
  );
  const found = new Map<string, ReviewedRelease & { readonly parts: ReviewedRelease['parts'][number][] }>();
  for (const { id, title, day, audience, was_online: wasOnline, ...part } of rows) {
    const release = found.get(id) ?? { id, title, day, audience, parts: [] };
    release.parts.push({ ...part, wasOnline });
    found.set(id, release);
  }
  return [...found.values()].map((one) => ({ ...one, parts: one.parts.toSorted(byPartOrder) }));
}

/** How far her messages were read; an account never read counts only when she has no other. */
async function messagesIn(tx: Transaction, creatorId: CreatorId): Promise<MessagesReading> {
  const accounts = AccountRowsSchema.parse(
    (
      await tx.execute(sql`
        select last_poll_at, session_state from platform_accounts
         where creator_id = ${creatorId}::uuid and platform = 'reveal'`)
    ).rows,
  );
  const read = accounts.flatMap((one) =>
    one.last_poll_at === null ? [] : [{ at: one.last_poll_at, state: one.session_state }],
  );
  return {
    lastReadAt: read.length === 0 ? null : new Date(Math.min(...read.map((one) => one.at.getTime()))),
    live: read.length > 0 && read.every((one) => one.state === 'valid' || one.state === 'warning'),
  };
}

/**
 * The fans who answered the story or wrote after the Mass DM in these days: an opener Reveal sent under his name is not
 * a message of his (ADR 0110), an answer to the story is never one to the Mass DM.
 */
async function reactionsIn(tx: Transaction, creatorId: CreatorId, window: ReviewWindow): Promise<Reaction[]> {
  const { from, to, storyAt, massDmAt } = window;
  const rows = await tx.execute(sql`
    with heard as (
      select c.fan_id,
             min(m.platform_created_at) filter (
               where m.origin = 'story_reply' and m.platform_created_at >= ${time(storyAt)}) as story_at,
             min(m.platform_created_at) filter (
               where m.origin is null and m.platform_created_at >= ${time(massDmAt)}) as mass_dm_at
        from platform_accounts a
        join messages m on m.platform_account_id = a.id and m.direction = 'inbound'
         and m.platform_created_at >= ${time(from)} and m.platform_created_at < ${time(to)}
        join conversations c on c.id = m.conversation_id
       where a.creator_id = ${creatorId}::uuid and a.platform = 'reveal'
       group by c.fan_id)
    select f.platform_account_id || ':' || f.platform_fan_id as fan, h.story_at, h.mass_dm_at,
           (select max(b.platform_created_at)
              from conversations c join messages b on b.conversation_id = c.id
             where c.fan_id = h.fan_id and b.direction = 'inbound' and b.origin is distinct from 'hook'
               and b.platform_created_at < ${time(from)}) as last_before
      from heard h join fans f on f.id = h.fan_id
     where h.story_at is not null or h.mass_dm_at is not null`);
  return ReactionRowsSchema.parse(rows.rows).map((row) => ({
    fan: row.fan,
    storyAt: row.story_at,
    massDmAt: row.mass_dm_at,
    lastBefore: row.last_before,
  }));
}

/** How far the register of her sales was read; `null` when her account is not linked to it. */
async function salesReadTo(tx: Transaction, creatorId: CreatorId): Promise<Date | null> {
  const [row] = SalesReadSchema.parse(
    (
      await tx.execute(sql`
        select min(c.caught_up_at) as read_to
          from sales_feed_models m join sales_feed_cursors c on c.platform = m.platform
         where m.creator_id = ${creatorId}::uuid and m.platform = 'reveal'`)
    ).rows,
  );
  return row?.read_to ?? null;
}

/** What was bought in these days, subscriptions left out; its refund comes off whenever it was refunded. */
async function purchasesIn(
  tx: Transaction,
  creatorId: CreatorId,
  { from, to }: ReviewWindow,
): Promise<Purchase[] | null> {
  const rows = SaleRowsSchema.parse(
    (
      await tx.execute(sql`
        select s.platform_account_id || ':' || s.platform_fan_id as fan, s.occurred_at as at, s.currency,
               s.net_minor as net, coalesce(r.net_minor, 0) as refunded
          from platform_sales s
          left join platform_sales r
            on r.creator_id = s.creator_id and r.event = 'refund'
           and r.platform = s.platform and r.platform_sale_id = s.platform_sale_id
         where s.creator_id = ${creatorId}::uuid and s.platform = 'reveal' and s.event = 'sale'
           and s.platform_fan_id is not null and s.sale_type not in ('subscription', 'renewal')
           and s.occurred_at >= ${time(from)} and s.occurred_at < ${time(to)}`)
    ).rows,
  );
  if (rows.some((row) => row.currency !== CURRENCY)) return null;
  return rows.map((row) => ({ fan: row.fan, at: row.at, netMinor: row.net, refundedMinor: row.refunded }));
}

/** Who left over the release's days, as the platform counts them; `null` while one of them is not known. */
async function unsubscribedIn(
  tx: Transaction,
  creatorId: CreatorId,
  day: string,
  days: number,
): Promise<number | null> {
  const [row] = GoneSchema.parse(
    (
      await tx.execute(sql`
        select count(distinct day) as days, count(*) filter (where unsubscribes is null) as unknown,
               sum(unsubscribes) as gone
          from platform_daily_stats
         where creator_id = ${creatorId}::uuid and platform = 'reveal'
           and day >= ${day}::date and day < ${day}::date + ${days}::int`)
    ).rows,
  );
  return row === undefined || row.days < days || row.unknown > 0 ? null : row.gone;
}

/** What followed her releases (ADR 0205 § 8): read in one creator, under the reader's own policies. */
export function createReleaseReviews(db: Database): ReleaseReviews {
  const standing = async (tx: Transaction, creatorId: CreatorId, now: Date) => {
    await tx.execute(sql.raw(`set local statement_timeout = '${STATEMENT_TIMEOUT}'`));
    const settings = await settingsIn(tx, creatorId);
    const days = settings?.reviewDays ?? null;
    if (settings === null || days === null) return null;
    const windows = windowsToRead(windowsOf(await releasesIn(tx, creatorId), days), now);
    if (windows.length === 0) return null;
    const messages = await messagesIn(tx, creatorId);
    return { windows, of: { days, quietDays: settings.quietDays, messages } };
  };

  return {
    read: (actor, creatorId, now) =>
      withTenantMember(db, creatorId, actor.userId, async (tx, scope) => {
        if (scope !== 'owner' && scope !== 'agency') throw new ReleaseForbidden();
        const found = await standing(tx, creatorId, now);
        if (found === null) return null;
        const { windows, of } = found;
        const soldTo = await salesReadTo(tx, creatorId);
        const readings: ReviewReading[] = [];
        for (const window of windows)
          readings.push({
            window,
            reactions: await reactionsIn(tx, creatorId, window),
            purchases:
              soldTo === null || soldTo < window.to ? null : await purchasesIn(tx, creatorId, window),
            unsubscribed: await unsubscribedIn(tx, creatorId, window.release.day, of.days),
          });
        const review = reviewOf(readings, of, now);
        if (review === null) return null;
        const [creator] = z
          .array(z.object({ name: z.string() }))
          .parse(
            (await tx.execute(sql`select display_name as name from creators where id = ${creatorId}::uuid`))
              .rows,
          );
        return creator === undefined ? null : { creatorId, creatorName: creator.name, ...review };
      }),

    hers: async (userId, now) => {
      const creatorId = await withCreatorAccount(db, userId, (_tx, id) =>
        Promise.resolve(CreatorIdSchema.parse(id)),
      );
      // Her settings are the agency's: the code reads them for her, and gives back three numbers.
      return withTenantJob(db, creatorId, 'releases', async (tx) => {
        const found = await standing(tx, creatorId, now);
        const window = found?.windows.at(-1);
        if (found === null || window === undefined) return null;
        const reactions = await reactionsIn(tx, creatorId, window);
        return herReviewOf({ window, reactions, purchases: null, unsubscribed: null }, found.of, now);
      });
    },
  };
}
