import { AGENT_STOP_CAUSES, MEDIA_UNSEEN_DETAIL, NEVER_RESUMED_GUARD_CODES } from '@impera/contracts';
import { agentHas, schema, sql } from '@impera/db';

import type { AgentStopDue } from '../../domain/ports';
import { AGENT_RESUME_REASON } from '../../domain/rules';

const { conversationEvents, conversations, fans, personaVersions } = schema;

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
 * Whether a draft refused while he waited (`draft_rejected` with `leavesFanWaiting`) is the last word on the hand of the
 * row of `conversations` in scope: nobody took it, gave it back nor asked for a human since.
 */
export function refusalHolds(): SQL {
  return sql`coalesce((
    select e.type = 'draft_rejected'
    from ${conversationEvents} e
    where e.conversation_id = ${conversations.id}
      and (e.type in ('takeover_started', 'takeover_ended', 'handoff_requested')
        or (e.type = 'draft_rejected' and e.payload->>'leavesFanWaiting' = 'true'))
    order by e.seq desc
    limit 1
  ), false)`;
}

/**
 * Whether Lyah could not answer the row of `conversations` in scope for want of sight or of a model (ADR 0195, avenant
 * du 25/12/2026): a media of his she could not see, no model that answered, or the day's cap is the last word on the
 * hand; nobody took it nor gave it back since. Never for a guard, whatever it held on, nor for a fan in doubt on his
 * age, reported, or not to be written to.
 */
export function outageHolds(): SQL {
  return sql`(coalesce((
    select e.type = 'handoff_requested'
      and (e.payload->>'cause' in ('llm_unavailable', 'budget')
        or (e.payload->>'cause' = 'other' and coalesce(e.payload->'detail' ? ${MEDIA_UNSEEN_DETAIL}, false)))
      and not coalesce(e.payload->'detail' ? 'age_doubt', false)
    from ${conversationEvents} e
    where e.conversation_id = ${conversations.id}
      and e.type in ('takeover_started', 'takeover_ended', 'handoff_requested')
    order by e.seq desc
    limit 1
  ), false)
  and not exists (
    select 1 from ${fans} f
    where f.id = ${conversations.fanId}
      and (f.flags ? 'ageDisputed' or f.flags ? 'minorReport' or f.flags ? 'doNotContact')
  ))`;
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

/** Lyah was never handed back on her own since the last message of the row of `conversations` in scope. */
function neverResumedSinceHisMessage(): SQL {
  return sql`not exists (
    select 1 from ${conversationEvents} r
    where r.conversation_id = ${conversations.id}
      and r.type = 'takeover_ended'
      and r.payload->>'reason' = ${AGENT_RESUME_REASON}
      and r.seq > coalesce((
        select max(m.seq) from ${conversationEvents} m
        where m.conversation_id = ${conversations.id} and m.type = 'message_received'
      ), 0)
  )`;
}

/** Nothing about the fan of the row of `conversations` in scope forbids to write to him, the weak doubt included. */
function mayBeWrittenTo(): SQL {
  return sql`not exists (
    select 1 from ${fans} f
    where f.id = ${conversations.fanId}
      and (f.flags ? 'ageDisputed' or f.flags ? 'minorReport' or f.flags ? 'doNotContact')
  )`;
}

/**
 * Whether the row of `conversations` in scope waits for a person only because its creator had no active persona, and is
 * Lyah's again (ADR 0209 § 5, Charles 25/12/2026): that handoff is the last word on the hand, she has an active persona
 * now, the fan is entrusted, and her answers are drafts a person approves (`copilot`). Never while he is in care, nor
 * for a fan `mayBeWrittenTo` refuses, nor twice for the same message of his. One condition for the admin's read across
 * creators and the tenant's check under the lock.
 */
export function personaHoldDue(): SQL {
  return sql`(${conversations.mode} = 'copilot'
  and ${conversations.careSince} is null
  and coalesce((
    select e.type = 'handoff_requested' and e.payload->>'cause' = 'persona_inactive'
    from ${conversationEvents} e
    where e.conversation_id = ${conversations.id}
      and e.type in ('takeover_started', 'takeover_ended', 'handoff_requested')
    order by e.seq desc
    limit 1
  ), false)
  and exists (
    select 1 from ${personaVersions} p where p.creator_id = ${conversations.creatorId} and p.is_active
  )
  and exists (
    select 1 from ${fans} entrusted_fan
    where entrusted_fan.id = ${conversations.fanId} and ${agentHas(sql`entrusted_fan`)}
  )
  and ${neverResumedSinceHisMessage()}
  and ${mayBeWrittenTo()})`;
}

/**
 * Whether the row of `conversations` in scope was stopped by the system and is due back to Lyah (ADR 0195 § 2): a
 * `handoff_requested` of a cause of `AGENT_STOP_CAUSES` is the last word on the hand (nobody took it nor gave it back
 * since), at least the agency's delay ago, and for the cap, on a budget's day that is over. Never twice for the same
 * message of his: once Lyah was handed back on her own after his last message, a stop again waits for a person. Never
 * for a fan in doubt on his age (the weak signal included), reported, or not to be written to, nor after a guard of
 * `NEVER_RESUMED_GUARD_CODES` (minors, distress) in the handoff's detail. One condition for the
 * admin's read across creators and the tenant's check under the lock.
 */
export function agentStopHoldDue(due: AgentStopDue): SQL {
  const causes = sql.join(
    AGENT_STOP_CAUSES.map((cause) => sql`${cause}`),
    sql`, `,
  );
  const neverResumed = sql.join(
    NEVER_RESUMED_GUARD_CODES.map((code) => sql`${code}`),
    sql`, `,
  );
  const before = new Date(due.now.getTime() - due.delayMinutes * 60_000);
  return sql`(coalesce((
    select e.type = 'handoff_requested'
      and e.payload->>'cause' in (${causes})
      and e.created_at <= ${before}
      and (e.payload->>'cause' <> 'budget' or e.created_at < ${due.budgetDayStart})
      and not exists (
        select 1 from jsonb_array_elements_text(coalesce(e.payload->'detail', '[]'::jsonb)) d(code)
        where d.code in (${neverResumed})
      )
    from ${conversationEvents} e
    where e.conversation_id = ${conversations.id}
      and e.type in ('takeover_started', 'takeover_ended', 'handoff_requested')
    order by e.seq desc
    limit 1
  ), false)
  and ${neverResumedSinceHisMessage()}
  and ${mayBeWrittenTo()})`;
}
