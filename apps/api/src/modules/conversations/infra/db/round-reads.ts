import {
  ConversationIdSchema,
  CreatorSettingsSchema,
  FanFlagsSchema,
  fanTierOf,
  FanIdSchema,
  MessageIdSchema,
  NudgeKindSchema,
  type CreatorId,
} from '@impera/contracts';
import { sql, type Transaction } from '@impera/db';
import { z } from 'zod';

import { NUDGE_KEY_PREFIX } from '../../domain/nudge';
import type { RoundReads } from '../../domain/ports';
import { ANSWERED_ON_PLATFORM } from '../../domain/rules';

import { paidTables, spentOf, tiersAndRate } from './fan-standing';

const instant = z.union([z.date(), z.string()]).transform((value) => new Date(value));

/**
 * The same words to this many of her conversations the same day, by no draft of hers: a Mass DM. Reveal names none as
 * such (ADR 0110), so it is recognised by what it is.
 */
const MASS_CONVERSATIONS = 5;
/** A shorter text (« coucou ») is said to many by hand. */
const MASS_MIN_CHARS = 20;
/** How long after his message a fan who waits is left to her usual path (her debounce, her writing time). */
const SETTLED_MINUTES = 10;
/** Mass messages are looked for this far back. */
const MASS_DAYS = 90;

/** Her messages to him that no one wrote for him: the platform's automations, and a Mass DM by its text. */
const massTexts = (creatorId: CreatorId, since: ReturnType<typeof sql>) => sql`
  mass as materialized (
    select text, platform_created_at::date as day from messages
     where creator_id = ${creatorId}::uuid and direction = 'outbound' and author = 'human' and draft_id is null
       and length(text) >= ${MASS_MIN_CHARS} and platform_created_at >= ${since}
     group by text, platform_created_at::date
    having count(distinct conversation_id) >= ${MASS_CONVERSATIONS})`;
const isMass = sql`(coalesce(m.origin, '') in ('welcome', 'expiration_reminder') or (m.author = 'human' and m.draft_id is null
  and exists (select 1 from mass where mass.text = m.text and mass.day = m.platform_created_at::date)))`;

const paidColumns = sql`coalesce(p.eur_minor, 0) as eur_minor, coalesce(p.usd_minor, 0) as usd_minor,
  case when f.resumed is true then coalesce(least(f.platform_since, f.first_seen_at), 'epoch'::timestamptz)
       else f.first_seen_at end as fan_since`;
const PaidSchema = z.object({
  eur_minor: z.coerce.number().int(),
  usd_minor: z.coerce.number().int(),
  fan_since: instant,
});

const WaitingRowsSchema = z.array(
  PaidSchema.extend({ id: ConversationIdSchema, at_rest: z.boolean(), waiting_since: instant }),
);
const NudgeRowsSchema = z.array(
  PaidSchema.extend({
    id: ConversationIdSchema,
    fan_id: FanIdSchema,
    flags: z.unknown(),
    care: z.boolean(),
    last_inbound_at: instant,
    stored_inbound_at: instant,
    last_outbound_at: instant.nullable(),
    last_mass_at: instant.nullable(),
    nudged: z.array(instant),
    judged_at: instant.nullable(),
    judged_until: instant.nullable(),
    last_kind: NudgeKindSchema.nullable(),
    unread: z.boolean(),
  }),
);
const LoadRowsSchema = z.array(z.object({ today: z.coerce.number(), awaiting: z.coerce.number() }));

/** What her round reads (ADR 0208), in the caller's transaction under her tenant. No call to the AI anywhere here. */
export function bindRound(tx: Transaction, creatorId: CreatorId): RoundReads {
  const lately = (now: Date) => sql`${now.toISOString()}::timestamptz - make_interval(days => ${MASS_DAYS})`;
  return {
    async setting() {
      const result = await tx.execute(sql`select settings from creators where id = ${creatorId}::uuid`);
      const row = z.array(z.object({ settings: z.unknown() })).parse(result.rows)[0];
      const parsed = CreatorSettingsSchema.safeParse(row?.settings ?? {});
      // Settings that no longer read turn everything off: she writes nothing on a broken rule.
      return parsed.success ? parsed.data.outreach : { waitingRound: null, nudges: null };
    },

    async waiting(now, since) {
      const { tiers, rateMicros } = await tiersAndRate(tx, creatorId);
      // At rest although nobody answered him: only a mass message came after his, and it closed his wait (its event says
      // so) or made her draft fall. Once per message of his (`waiting_fan_found`), never after a person's decision.
      const result = await tx.execute(sql`
        with ${paidTables(creatorId)}, ${massTexts(creatorId, lately(now))}
        select c.id, c.state = 'idle' as at_rest, li.at as waiting_since, ${paidColumns}
          from conversations c
          join fans f on f.id = c.fan_id
          left join paid p on p.account = f.platform_account_id and p.fan = f.platform_fan_id
          join lateral (select max(platform_created_at) as at from messages
                         where conversation_id = c.id and author = 'fan') li on li.at is not null
         where c.creator_id = ${creatorId}::uuid
           and li.at >= ${since.toISOString()}::timestamptz
           and c.last_inbound_at <= ${now.toISOString()}::timestamptz - make_interval(mins => ${SETTLED_MINUTES})
           and ((c.state = 'pending' and not exists (
                   select 1 from conversation_events e
                    where e.conversation_id = c.id and e.type = 'reply_deferred'
                      and e.payload->>'reason' <> 'outside_hours'
                      and e.payload->>'until' > ${now.toISOString()}))
             or (c.state = 'idle'
                 and exists (select 1 from messages m where m.conversation_id = c.id
                              and m.direction = 'outbound' and m.platform_created_at >= li.at)
                 and not exists (select 1 from messages m where m.conversation_id = c.id
                                  and m.direction = 'outbound' and m.platform_created_at >= li.at and not ${isMass})
                 and exists (
                   select 1 from conversation_events e
                    where e.conversation_id = c.id
                      and e.seq > (select max(seq) from conversation_events i where i.conversation_id = c.id
                                    and i.type = 'message_received' and i.payload->>'direction' = 'inbound')
                      and ((e.type = 'message_received' and e.payload->>'answersFan' = 'true')
                        or (e.type = 'draft_expired' and e.payload->>'reason' = ${ANSWERED_ON_PLATFORM})))
                 and not exists (
                   select 1 from conversation_events e
                    where e.conversation_id = c.id
                      and e.type in ('waiting_fan_found', 'reply_skipped', 'draft_rejected', 'takeover_ended')
                      and e.seq > (select max(seq) from conversation_events i where i.conversation_id = c.id
                                    and i.type = 'message_received' and i.payload->>'direction' = 'inbound'))))`);
      return WaitingRowsSchema.parse(result.rows).map((row) => ({
        conversationId: row.id,
        atRest: row.at_rest,
        waitingSince: row.waiting_since,
        tier: fanTierOf(
          { spentMinor: spentOf(row.eur_minor, row.usd_minor, rateMicros), fanSince: row.fan_since },
          tiers,
          now,
        ),
      }));
    },

    async massAfterHim(conversationId) {
      const result = await tx.execute(sql`
        with ${massTexts(creatorId, sql`(select max(platform_created_at)::date from messages where conversation_id = ${conversationId}::uuid and author = 'fan')`)}
        select m.id, ${isMass} as mass from messages m
         where m.conversation_id = ${conversationId}::uuid and m.direction = 'outbound'
           and m.platform_created_at >= (select max(platform_created_at) from messages
                                          where conversation_id = ${conversationId}::uuid and author = 'fan')`);
      const rows = z.array(z.object({ id: MessageIdSchema, mass: z.boolean() })).parse(result.rows);
      return rows.every((row) => row.mass) ? new Set(rows.map((row) => row.id)) : new Set();
    },

    async nudgeable(now, dayStart, only) {
      const { tiers, rateMicros } = await tiersAndRate(tx, creatorId);
      const result = await tx.execute(sql`
        with ${paidTables(creatorId)}, ${massTexts(creatorId, lately(now))}
        select c.id, c.fan_id, f.flags, c.care_since is not null as care, li.at as last_inbound_at,
               c.last_inbound_at as stored_inbound_at, lo.at as last_outbound_at, lm.at as last_mass_at,
               coalesce(n.sent, '[]'::json) as nudged, j.at as judged_at, j.until as judged_until,
               k.kind as last_kind, ${paidColumns},
               exists (select 1 from messages u where u.conversation_id = c.id and u.author = 'fan' and u.text <> ''
                         and date_trunc('milliseconds', u.created_at)
                             > coalesce(c.card_read_through, '-infinity'::timestamptz)) as unread
          from conversations c
          join fans f on f.id = c.fan_id
          left join paid p on p.account = f.platform_account_id and p.fan = f.platform_fan_id
          join lateral (select max(platform_created_at) as at from messages
                         where conversation_id = c.id and author = 'fan') li on li.at is not null
          left join lateral (select m.platform_created_at as at from messages m where m.conversation_id = c.id
                              and m.direction = 'outbound' and not ${isMass}
                              order by m.platform_created_at desc limit 1) lo on true
          left join lateral (select m.platform_created_at as at from messages m where m.conversation_id = c.id
                              and m.direction = 'outbound' and ${isMass}
                              order by m.platform_created_at desc limit 1) lm on true
          left join lateral (select json_agg(s.at order by s.at) as sent from (
                               select min(m.platform_created_at) as at from messages m join drafts d on d.id = m.draft_id
                                where m.conversation_id = c.id and m.direction = 'outbound'
                                  and m.platform_created_at >= least(li.at, ${dayStart.toISOString()}::timestamptz)
                                  and (starts_with(d.idempotency_key, ${NUDGE_KEY_PREFIX})
                                    or starts_with(d.idempotency_key, 'follow_up:'))
                                group by d.id) s) n on true
          left join lateral (select e.created_at as at, (e.payload->>'until')::timestamptz as until
                               from conversation_events e
                              where e.conversation_id = c.id and e.type = 'nudge_judged'
                              order by e.seq desc limit 1) j on true
          left join lateral (select e.payload->>'kind' as kind from conversation_events e
                              where e.conversation_id = c.id and e.type = 'nudge_judged'
                                and e.payload->>'decision' = 'write'
                              order by e.seq desc limit 1) k on true
         where c.creator_id = ${creatorId}::uuid and c.state = 'idle' and c.last_inbound_at is not null
           ${only === undefined ? sql`` : sql`and c.id = ${only}::uuid`}`);
      return NudgeRowsSchema.parse(result.rows).map((row) => {
        const flags = FanFlagsSchema.safeParse(row.flags ?? {});
        return {
          conversationId: row.id,
          fanId: row.fan_id,
          flags: flags.success ? flags.data : null,
          careOpen: row.care,
          tier: fanTierOf(
            { spentMinor: spentOf(row.eur_minor, row.usd_minor, rateMicros), fanSince: row.fan_since },
            tiers,
            now,
          ),
          lastInboundAt: row.last_inbound_at,
          storedInboundAt: row.stored_inbound_at,
          lastOutboundAt: row.last_outbound_at,
          lastMassAt: row.last_mass_at,
          nudgedAt: row.nudged,
          judged:
            row.judged_at === null || row.judged_until === null
              ? null
              : { at: row.judged_at, until: row.judged_until },
          lastKind: row.last_kind,
          cardUnread: row.unread,
        };
      });
    },

    async nudgeLoad(dayStart) {
      const result = await tx.execute(sql`
        select (select count(*) from drafts
                 where creator_id = ${creatorId}::uuid and starts_with(idempotency_key, ${NUDGE_KEY_PREFIX})
                   and created_at >= ${dayStart.toISOString()}::timestamptz
                   and status not in ('rejected', 'expired')) as today,
               (select count(*) from conversations
                 where creator_id = ${creatorId}::uuid and state = 'awaiting_approval') as awaiting`);
      return LoadRowsSchema.parse(result.rows)[0] ?? { today: 0, awaiting: 0 };
    },

    async nudgesSaidSince(since) {
      const result = await tx.execute(sql`
        select array_to_string(coalesce(final_bubbles, bubbles), ' ') as text from drafts
         where creator_id = ${creatorId}::uuid and starts_with(idempotency_key, ${NUDGE_KEY_PREFIX})
           and created_at >= ${since.toISOString()}::timestamptz`);
      return z
        .array(z.object({ text: z.string() }))
        .parse(result.rows)
        .map((row) => row.text);
    },

    async openNudges(createdBefore) {
      const result = await tx.execute(sql`
        select distinct conversation_id as id from drafts
         where creator_id = ${creatorId}::uuid and status = 'pending' and placed_at is null
           and starts_with(idempotency_key, ${NUDGE_KEY_PREFIX})
           and created_at < ${createdBefore.toISOString()}::timestamptz`);
      return z
        .array(z.object({ id: ConversationIdSchema }))
        .parse(result.rows)
        .map((row) => row.id);
    },
  };
}
