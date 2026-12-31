import { z } from 'zod';

import type { KeyMessageReader, KeyMessageSender } from '../../domain/key-sending';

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

/** `GET /v1/scripts/:id`, alone or under `data`: its documentation names the fields, not what holds them. */
const StepSchema = z
  .object({
    content: z.string().nullish(),
    price: z.number().int().nonnegative(),
    discountedPrice: z.number().nullish(),
    discountPercent: z.number().nullish(),
    mediaIds: z.array(z.string().min(1)),
    teasingMediaIds: z.array(z.string().min(1)).nullish(),
    gif: z.unknown(),
  })
  .transform((step) => ({
    text: step.content ?? '',
    priceMinor: step.price,
    mediaIds: step.mediaIds,
    teasingMediaIds: step.teasingMediaIds ?? [],
    isDiscounted: step.discountedPrice != null || step.discountPercent != null,
    hasGif: step.gif != null,
  }));
const StepAnswerSchema = z.union([z.object({ data: StepSchema }).transform(({ data }) => data), StepSchema]);

/**
 * `GET /v1/conversations/:id/messages`, newest first: its documentation names `storyReply` and its fields, not what
 * holds a message, so each is read alone or under `message`. A message that says it otherwise answers no story here.
 */
const StoryReplySchema = z.object({ thumbnailUrl: z.url({ protocol: /^https$/u }) });
const ListedSchema = z.object({
  data: z.array(
    z.object({
      id: z.string().optional().catch(undefined),
      message: z.object({ id: z.string(), storyReply: z.unknown() }).optional().catch(undefined),
      storyReply: z.unknown(),
    }),
  ),
});
const LISTED_TAKE = '50';

function messageIdOf(body: string): string | null {
  try {
    return SentSchema.safeParse(JSON.parse(body)).data ?? null;
  } catch {
    return null;
  }
}

/** `POST /v1/conversations/:id/messages` with the sending key (ADR 0213 § 7). */
export function createRevealMessages(options: RevealCrmOptions): KeyMessageSender {
  const { call } = createRevealCrmClient(options);
  const messagesOf = (conversationId: string, what: 'messages' | 'typing'): string =>
    `/v1/conversations/${encodeURIComponent(conversationId)}/${what}`;
  return {
    async send(platformConversationId, { text, bundle }, idempotencyKey) {
      const answer = await call(
        'POST',
        messagesOf(platformConversationId, 'messages'),
        {},
        {
          message: { content: text },
          ...(bundle !== null && {
            bundle: {
              type: 'media',
              price: bundle.priceMinor,
              mediaIds: bundle.mediaIds,
              teasingMediaIds: bundle.teasingMediaIds,
            },
          }),
        },
        { 'Idempotency-Key': idempotencyKey },
      );
      if (answer.ok) return { kind: 'taken', messageId: messageIdOf(answer.value.body) };
      if (answer.body?.includes(IN_PROGRESS) === true) return { kind: 'in_progress' };
      if (answer.body?.includes(FORBIDDEN_TEXT) === true) return { kind: 'text_refused' };
      return { kind: 'failed', failure: answer.failure };
    },

    async withdraw(platformConversationId, messageId) {
      const answer = await call(
        'DELETE',
        `${messagesOf(platformConversationId, 'messages')}/${encodeURIComponent(messageId)}`,
        {},
      );
      return answer.ok ? { ok: true, value: null } : { ok: false, failure: answer.failure };
    },

    async showTyping(platformConversationId) {
      const answer = await call('POST', messagesOf(platformConversationId, 'typing'), {});
      return answer.ok ? { ok: true, value: null } : { ok: false, failure: answer.failure };
    },
  };
}

/** What sending reads first, with the reading key. */
export function createRevealMessageReads(options: RevealCrmOptions): KeyMessageReader {
  const { get } = createRevealCrmClient(options);
  return {
    async readStep(platformModelId, stepRef) {
      const read = await get(
        { template: '/v1/scripts/:id', id: stepRef },
        { modelId: platformModelId },
        StepAnswerSchema,
      );
      if (read.ok) return read;
      const { failure } = read;
      return failure.kind === 'unexpected_answer' && failure.detail === 'HTTP 404'
        ? { ok: true, value: null }
        : read;
    },

    async storyPicture(platformConversationId, messageId) {
      const read = await get(
        { template: '/v1/conversations/:id/messages', id: platformConversationId },
        { take: LISTED_TAKE },
        ListedSchema,
      );
      if (!read.ok) return read;
      const listed = read.value.data.find((one) => (one.message?.id ?? one.id) === messageId);
      const story = StoryReplySchema.safeParse(listed?.storyReply ?? listed?.message?.storyReply);
      return { ok: true, value: story.data?.thumbnailUrl ?? null };
    },
  };
}
