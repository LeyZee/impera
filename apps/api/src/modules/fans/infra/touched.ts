import { sql } from '@impera/db';

/** A piece of SQL, as `sql` builds it. */
type SQL = ReturnType<typeof sql>;

/**
 * Whether he only ever touched ready-made phrases (`hook`, ADR 0110) and nobody wrote to him since the last of them, the
 * agent not being on it either: the platform's welcome stops at a phrase, so he waits for a person (« ok maquette »,
 * Charles 24/12/2026). A message an automation of the platform sent is no answer. Never a fan nobody may write to: his
 * age in doubt, or « Ne plus lui écrire ». A history kept without its origins reads as words of his own.
 */
export function touchedOnlySql({
  conversationId,
  state,
  flags,
}: {
  readonly conversationId: SQL;
  readonly state: SQL;
  readonly flags: SQL;
}): SQL {
  return sql`coalesce(${state} in ('idle', 'paused', 'human')
    and not (coalesce(${flags}, '{}'::jsonb) ?| array['ageDisputed', 'minorReport'])
    and coalesce(${flags} ->> 'doNotContact', 'false') <> 'true'
    and exists (
      select 1 from messages m
       where m.conversation_id = ${conversationId} and m.direction = 'inbound' and m.origin = 'hook')
    and not exists (
      select 1 from messages m
       where m.conversation_id = ${conversationId} and m.direction = 'inbound' and m.origin is distinct from 'hook')
    and not exists (
      select 1 from messages m
       where m.conversation_id = ${conversationId} and m.direction = 'outbound' and m.origin is null
         and m.platform_created_at >= (
           select max(t.platform_created_at) from messages t
            where t.conversation_id = ${conversationId} and t.direction = 'inbound')), false)`;
}
