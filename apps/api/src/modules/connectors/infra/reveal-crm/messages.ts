import { z } from 'zod';

import type { KeyMessageSender } from '../../domain/key-sending';

import { createRevealCrmClient, type RevealCrmOptions } from './client';

/** Reveal's refusals (« code stable », its documentation of 26/12/2026), wherever its answer puts them. */
const IN_PROGRESS = 'idempotency/key-in-progress';
const FORBIDDEN_TEXT = 'content/forbidden-external';

/**
 * The documentation gives no answer to a message sent: its id is read at the places Reveal's other answers put one, and
 * is a hint the caller checks, never the proof the message left (the 2xx is).
 */
const IdSchema = z.object({ id: z.string().min(1) });
const SentSchema = z.union([
  z.object({ data: z.object({ message: IdSchema }) }).transform(({ data }) => data.message.id),
  z.object({ message: IdSchema }).transform(({ message }) => message.id),
  z.object({ data: IdSchema }).transform(({ data }) => data.id),
  IdSchema.transform(({ id }) => id),
]);

function messageIdOf(body: string): string | null {
  try {
    return SentSchema.safeParse(JSON.parse(body)).data ?? null;
  } catch {
    return null;
  }
}

/** `POST /v1/conversations/:id/messages` with the agency key (ADR 0213 § 7). */
export function createRevealMessages(options: RevealCrmOptions): KeyMessageSender {
  const { call } = createRevealCrmClient(options);
  return {
    async sendText(platformConversationId, text, idempotencyKey) {
      const answer = await call(
        'POST',
        `/v1/conversations/${encodeURIComponent(platformConversationId)}/messages`,
        {},
        { message: { content: text } },
        { 'Idempotency-Key': idempotencyKey },
      );
      if (answer.ok) return { kind: 'taken', messageId: messageIdOf(answer.value.body) };
      if (answer.body?.includes(IN_PROGRESS) === true) return { kind: 'in_progress' };
      if (answer.body?.includes(FORBIDDEN_TEXT) === true) return { kind: 'text_refused' };
      return { kind: 'failed', failure: answer.failure };
    },
  };
}
