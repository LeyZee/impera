import { schema, sql } from '@impera/db';

import { SEND_UNSURE } from '../../domain/errors';

type SQL = ReturnType<typeof sql>;

/** Not taken back from the platform (ADR 0213 § 25): what the agent reads, and what a line of the list shows. */
export const stillThere: SQL = sql`${schema.messages.withdrawal} is distinct from 'withdrawn'`;

/**
 * Whether the last send of the conversation failed for good and nobody can tell if it left, until someone looked
 * (`send_settled`). Raw SQL: `conversationId` is the column of the row it is asked for.
 */
export const lastSendUnsure = (conversationId: SQL): SQL => sql`coalesce((
  select e.type = 'send_failed' and e.payload->>'error' = ${SEND_UNSURE} and (e.payload->>'isFinal')::boolean
    from conversation_events e
   where e.conversation_id = ${conversationId} and e.type in ('send_failed', 'send_settled')
   order by e.seq desc limit 1), false)`;
