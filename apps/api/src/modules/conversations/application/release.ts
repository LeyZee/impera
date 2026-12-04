import { jobKeyFor, queueNameFor, type EventPayload } from '@impera/contracts';

import type { Conversation, EventMeta, Transaction } from '../domain/ports';

import { appendEvent } from './journal';

/** His last message is still unanswered: nothing left the creator's side since he wrote. */
export function fanWaits(conversation: Conversation): boolean {
  const asked = conversation.lastInboundAt;
  if (asked === null) return false;
  const answered = conversation.lastOutboundAt;
  return answered === null || answered.getTime() < asked.getTime();
}

/**
 * Gives the hand back to Lyah (« Rendre la main », a member away, an age cleared). When he still waits for an answer,
 * the conversation waits for hers (`pending`) and she answers him at once, through the usual answer job: her hours,
 * the switches and the guards decide as for any message of his (recette L02-15, Charles 04/12). The job's key makes a
 * replay find the same job.
 */
export async function endTakeover(
  tx: Transaction,
  conversation: Conversation,
  payload: Omit<EventPayload<'takeover_ended'>, 'leavesFanWaiting'>,
  meta: EventMeta,
): Promise<Conversation> {
  const waiting = fanWaits(conversation);
  const released = await appendEvent(
    tx,
    conversation,
    { type: 'takeover_ended', payload: { ...payload, ...(waiting && { leavesFanWaiting: true }) } },
    meta,
  );
  if (waiting) {
    await tx.jobs.enqueue(
      'conversation.respond',
      {
        creatorId: conversation.creatorId,
        conversationId: conversation.id,
        correlationId: meta.correlationId,
      },
      {
        queueName: queueNameFor(conversation.id),
        jobKey: jobKeyFor('conversation.respond', conversation.id),
        runAt: meta.at,
      },
    );
  }
  return released;
}
