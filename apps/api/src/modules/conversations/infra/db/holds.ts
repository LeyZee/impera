import { schema, sql } from '@impera/db';

const { conversationEvents, conversations, fans } = schema;

type SQL = ReturnType<typeof sql>;

/**
 * Whether the user `userId` holds the row of `conversations` in scope (EQ-13): it is routed to him, or it is in `human`
 * and his `takeover_started` is the last word on who holds it, no `takeover_ended` nor `handoff_requested` since. One
 * condition for the tenant's check under the lock and for the admin's read across creators.
 */
export function heldBy(userId: SQL): SQL {
  return sql`(${conversations.routedToUserId} = ${userId} or (${conversations.state} = 'human' and coalesce((
    select e.type = 'takeover_started' and e.payload->>'userId' = ${userId}
    from ${conversationEvents} e
    where e.conversation_id = ${conversations.id}
      and e.type in ('takeover_started', 'takeover_ended', 'handoff_requested')
    order by e.seq desc
    limit 1
  ), false)))`;
}

/**
 * Who holds the row of `conversations` in scope, for the user `userId` (EQ-13): `'you'` where `heldBy(userId)` is true,
 * `'other'` where another person holds it the same way (routed to them, or their takeover is the last word), `null`
 * where nobody does: the agent, or a handoff no person took. The last word on the hand is read once per row.
 */
export function holderFor(userId: SQL): SQL {
  return sql`(select case
      when h.routed = ${userId}::text or h.taker = ${userId}::text then 'you'
      when h.routed is not null or h.taker is not null then 'other'
    end
    from (select ${conversations.routedToUserId}::text as routed, (case when ${conversations.state} = 'human' then (
      select case when e.type = 'takeover_started' then e.payload->>'userId' end
      from ${conversationEvents} e
      where e.conversation_id = ${conversations.id}
        and e.type in ('takeover_started', 'takeover_ended', 'handoff_requested')
      order by e.seq desc
      limit 1
    ) end) as taker) h)`;
}

/**
 * Whether the row of `conversations` in scope is held by a handoff for his age (ADR 0178 § 2) that a person cleared
 * since: a `handoff_requested` of cause `minor` is the last word on the hand (no takeover nor release since: a person
 * who took him after it keeps him), his age was confirmed strictly after that handoff (an older confirmation decided
 * nothing about it), and the handoff did not come from limits that could not be saved (`limits_not_saved`: his flags
 * may still say an old confirmation). A doubt or a report is checked apart. One condition for the admin's read across
 * creators and the tenant's check under the lock (revue Sécurité du 04/12).
 */
export function ageHoldCleared(): SQL {
  return sql`coalesce((
    select e.type = 'handoff_requested'
      and e.payload->>'cause' = 'minor'
      and not coalesce(e.payload->'detail' ? 'limits_not_saved', false)
      and exists (
        select 1 from ${fans} f
        where f.id = ${conversations.fanId}
          and f.flags ? 'ageConfirmedAt'
          and (f.flags->>'ageConfirmedAt')::timestamptz > e.created_at
      )
    from ${conversationEvents} e
    where e.conversation_id = ${conversations.id}
      and e.type in ('takeover_started', 'takeover_ended', 'handoff_requested')
    order by e.seq desc
    limit 1
  ), false)`;
}

/**
 * Whether the reading of his card leaves the row of `conversations` in scope out (revue Sécurité du 06/12, before the
 * full reading is turned on): a doubt on his age (`ageDisputed`), « Bloquer et signaler » decided (`minorReport`),
 * nothing to be written to him (`doNotContact`), or a handoff for his age (`handoff_requested` of cause `minor`) still
 * the last word on the hand. Nothing of a fan who may be a minor is read into a card. One condition for the admin's
 * weekly scan and the tenant's check before each read.
 */
export function cardReadBarred(): SQL {
  return sql`(exists (
    select 1 from ${fans} f
    where f.id = ${conversations.fanId}
      and (f.flags ? 'ageDisputed' or f.flags ? 'minorReport' or f.flags ? 'doNotContact')
  ) or coalesce((
    select e.type = 'handoff_requested' and e.payload->>'cause' = 'minor'
    from ${conversationEvents} e
    where e.conversation_id = ${conversations.id}
      and e.type in ('takeover_started', 'takeover_ended', 'handoff_requested')
    order by e.seq desc
    limit 1
  ), false))`;
}
