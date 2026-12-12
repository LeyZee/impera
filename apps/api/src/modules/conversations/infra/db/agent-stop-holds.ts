import { ConversationIdSchema, CreatorIdSchema } from '@impera/contracts';
import { and, inArray, schema, sql, withAdmin, type Database } from '@impera/db';
import { z } from 'zod';

import type { AgentStopHolds } from '../../domain/ports';
import { statesAllowing } from '../../domain/state-machine';

import { agentStopHoldDue } from './holds';

const { conversations, creators, schedulingSettings } = schema;

const AgentStopHoldSchema = z.object({
  creatorId: CreatorIdSchema,
  conversationId: ConversationIdSchema,
});

/**
 * « Lyah reprend seule après » (ADR 0195 § 2), on the admin connection: the job runs for no creator. The agency's delay
 * (`scheduling_settings.agent_resume_delay_minutes`, `null` while unset), and the conversations of creators not
 * archived that the system stopped and nobody took, due back to Lyah (`agentStopHoldDue`), in a state `release` allows.
 * Read only; each release is then written in its creator's transaction, where the same condition is read again under
 * the lock.
 */
export function createDrizzleAgentStopHolds(adminDb: Database): AgentStopHolds {
  return {
    due: (now, budgetDayStart, limit) =>
      withAdmin(adminDb, async (tx) => {
        const [settings] = await tx
          .select({ minutes: schedulingSettings.agentResumeDelayMinutes })
          .from(schedulingSettings);
        const delayMinutes = settings?.minutes ?? null;
        if (delayMinutes === null) return null;
        const due = { delayMinutes, budgetDayStart, now };
        const rows = await tx
          .select({ creatorId: conversations.creatorId, conversationId: conversations.id })
          .from(conversations)
          .innerJoin(creators, sql`${creators.id} = ${conversations.creatorId}`)
          .where(
            and(
              inArray(conversations.state, [...statesAllowing('release')]),
              sql`${creators.archivedAt} is null`,
              agentStopHoldDue(due),
            ),
          )
          .orderBy(conversations.creatorId, conversations.id)
          .limit(limit);
        return { due, holds: rows.map((row) => AgentStopHoldSchema.parse(row)) };
      }),
  };
}
