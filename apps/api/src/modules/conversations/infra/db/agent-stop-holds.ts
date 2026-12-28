import { ConversationIdSchema, CreatorIdSchema } from '@impera/contracts';
import { and, inArray, schema, sql, withAdmin, type Database } from '@impera/db';
import { z } from 'zod';

import type { AgentStopHolds } from '../../domain/ports';
import { statesAllowing } from '../../domain/state-machine';

import { agentStopHoldDue, personaHoldDue } from './holds';

const { conversations, creators, schedulingSettings } = schema;

const AgentStopHoldSchema = z.object({
  creatorId: CreatorIdSchema,
  conversationId: ConversationIdSchema,
});

/**
 * « Lyah reprend seule après » (ADR 0195 § 2), on the admin connection: the job runs for no creator. The agency's delay
 * (`scheduling_settings.agent_resume_delay_minutes`, `null` while unset), and the conversations of creators not
 * archived that the system stopped and nobody took, due back to Lyah (`agentStopHoldDue`), in a state `release` allows.
 * With them, those a missing persona left to a person and whose fan is entrusted (`personaHoldDue`, ADR 0209 § 5).
 * Read only; each release is then written in its creator's transaction, where the same condition is read again under
 * the lock.
 */
export function createDrizzleAgentStopHolds(adminDb: Database): AgentStopHolds {
  return {
    due: (now, budgetDayStart, limit) =>
      withAdmin(adminDb, async (tx) => {
        const held = (condition: ReturnType<typeof agentStopHoldDue>) =>
          tx
            .select({ creatorId: conversations.creatorId, conversationId: conversations.id })
            .from(conversations)
            .innerJoin(creators, sql`${creators.id} = ${conversations.creatorId}`)
            .where(
              and(
                inArray(conversations.state, [...statesAllowing('release')]),
                sql`${creators.archivedAt} is null`,
                condition,
              ),
            )
            .limit(limit);
        const personaRows = await held(personaHoldDue()).orderBy(
          sql`${conversations.lastInboundAt} desc nulls last`,
          conversations.id,
        );
        const personaHolds = personaRows.map((row) => AgentStopHoldSchema.parse(row));
        const [settings] = await tx
          .select({ minutes: schedulingSettings.agentResumeDelayMinutes })
          .from(schedulingSettings);
        const delayMinutes = settings?.minutes ?? null;
        if (delayMinutes === null) return { stops: null, personaHolds };
        const due = { delayMinutes, budgetDayStart, now };
        const rows = await held(agentStopHoldDue(due)).orderBy(conversations.creatorId, conversations.id);
        return { stops: { due, holds: rows.map((row) => AgentStopHoldSchema.parse(row)) }, personaHolds };
      }),
  };
}
