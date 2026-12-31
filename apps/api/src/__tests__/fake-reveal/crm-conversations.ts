import type { FastifyInstance, FastifyReply } from 'fastify';
import { z } from 'zod';

/**
 * FakeReveal's conversation export (`/v1/export/conversations`), invented (ADR 0010), in the shape seen on the real
 * answers on 2026-12-24: names and kinds of fields only, every value here is made up. Chosen here because the
 * documentation does not say it: `activeSince` keeps the conversations whose last message is that recent, the list
 * comes from the latest to the oldest, 404 for a conversation of another model.
 *
 * And the message sent with the key (`POST /v1/conversations/:id/messages`, its documentation of 26/12/2026): the
 * `Idempotency-Key` that gives the first message back, the refusal of links. The body of its answer is not documented:
 * `{ message: { id } }` here, or nothing (`sending.answer`).
 */
export interface FakeExportMessage {
  readonly id: string;
  readonly from: 'member' | 'model' | 'agencyMember' | 'unknown';
  readonly content: string;
  readonly createdAt: string;
  readonly deletedAt?: string;
  readonly mediaIds?: readonly string[];
  readonly bundle?: {
    readonly price: number;
    readonly isPaid: boolean | null;
    readonly mediaIds: readonly string[];
  };
  readonly scriptId?: string;
  readonly massDMId?: string;
  /** The picture of the story he answers, which the messages give and the export does not. */
  readonly storyThumbnail?: string;
}

interface FakeExportConversation {
  readonly id: string;
  readonly modelId: string;
  readonly memberId: string;
  readonly messages: readonly FakeExportMessage[];
  /** « Note client »; none when absent. */
  readonly note?: string;
  /** `isBlockedByModel`; not blocked when absent. */
  readonly blocked?: boolean;
  /** `memberLastSeenAt`; the last message's time when absent. */
  readonly lastSeenAt?: string | null;
}

export interface FakeConversations {
  /** The conversation of this id as it stands now (a second call replaces it). */
  set(conversation: FakeExportConversation): void;
  clear(): void;
  /** The messages of a conversation still there, oldest first. */
  ids(conversation: string): string[];
  /** He bought the media of this message. */
  buy(conversation: string, message: string): void;
  /** What comes next of the messages sent: see each field. */
  readonly sending: {
    /** The body of an answer to a message taken. */
    answer: 'message' | 'empty';
    /** So many messages taken whose answer never reaches us. */
    lose: number;
    /** So many requests refused as still in progress. */
    busy: number;
    /** The export does not list yet what was sent. */
    unlisted: boolean;
  };
  /** Each request to send, taken or not. */
  readonly sent: { readonly idempotencyKey: string; readonly body: unknown }[];
  /** The conversations where « en train d'écrire » was shown, one per call. */
  readonly typing: string[];
}

/** A bundle is of the vault's media, at 0 or 3 € at least; the text may be left empty beside one. */
const MessageBody = z
  .strictObject({
    message: z.strictObject({ content: z.string().max(10_000) }),
    bundle: z
      .strictObject({
        type: z.literal('media'),
        price: z
          .number()
          .int()
          .refine((price) => price === 0 || price >= 300),
        mediaIds: z.array(z.string().min(1)).min(1),
        teasingMediaIds: z.array(z.string().min(1)),
      })
      .optional(),
  })
  .refine(({ message, bundle }) => message.content !== '' || bundle !== undefined);

const Query = z.object({
  modelId: z.string().min(1),
  take: z.coerce.number().int().min(1),
  cursor: z.string().regex(/^\d+$/u).optional(),
});
const ListQuery = Query.extend({ take: Query.shape.take.max(200), activeSince: z.iso.datetime().optional() });
const MessagesQuery = Query.extend({ take: Query.shape.take.max(500), since: z.iso.datetime().optional() });

export function createFakeConversations(
  app: FastifyInstance,
  world: { readonly inScope: (modelId: string) => boolean; readonly now: () => Date },
): FakeConversations {
  const conversations = new Map<string, FakeExportConversation>();
  const lastOf = (one: FakeExportConversation): string => one.messages.at(-1)?.createdAt ?? '';
  const refuse = (reply: FastifyReply, code: number, error: string) => reply.code(code).send({ error });

  const page = <T>(items: readonly T[], query: { take: number; cursor?: string | undefined }) => {
    const from = Number(query.cursor ?? '0');
    const to = from + query.take;
    return {
      data: items.slice(from, to),
      pageInfo: { hasNextPage: to < items.length, endCursor: items.length === 0 ? null : String(to) },
    };
  };

  app.get('/v1/export/conversations', (request, reply) => {
    const query = ListQuery.safeParse(request.query);
    if (!query.success) return refuse(reply, 400, 'invalid_query');
    const { modelId, activeSince } = query.data;
    if (!world.inScope(modelId)) return refuse(reply, 403, 'forbidden');
    const items = [...conversations.values()]
      .filter((one) => one.modelId === modelId && (activeSince === undefined || lastOf(one) >= activeSince))
      .sort((a, b) => lastOf(b).localeCompare(lastOf(a)))
      .map((one) => ({
        id: one.id,
        modelId: one.modelId,
        memberId: one.memberId,
        memberUserName: `pseudo_${one.memberId}`,
        memberFirstname: null,
        memberNickname: null,
        memberIsUnread: false,
        memberLastReadAt: null,
        memberLastSeenAt: one.lastSeenAt === undefined ? lastOf(one) : one.lastSeenAt,
        modelIsUnread: true,
        isBlockedByModel: one.blocked ?? false,
        assignedInbox: 0,
        note: one.note ?? null,
        createdAt: one.messages[0]?.createdAt ?? null,
        lastMessageAt: lastOf(one),
      }));
    return page(items, query.data);
  });

  app.get<{ Params: { id: string } }>('/v1/export/conversations/:id/messages', (request, reply) => {
    const query = MessagesQuery.safeParse(request.query);
    if (!query.success) return refuse(reply, 400, 'invalid_query');
    const one = conversations.get(request.params.id);
    if (one?.modelId !== query.data.modelId) return refuse(reply, 404, 'not_found');
    const { since } = query.data;
    const items = one.messages
      .filter((message) => !sending.unlisted || !message.id.startsWith('sent_'))
      .filter((message) => since === undefined || message.createdAt >= since)
      .map((message) => ({
        id: message.id,
        type: 'default',
        content: message.content,
        createdAt: message.createdAt,
        deletedAt: message.deletedAt ?? null,
        author: {
          kind: message.from,
          memberId: message.from === 'member' ? one.memberId : null,
          modelId: message.from === 'model' ? one.modelId : null,
          agencyMemberId: message.from === 'agencyMember' ? 'agency_member_test_01' : null,
        },
        mediaIds: message.mediaIds ?? [],
        bundle:
          message.bundle === undefined
            ? null
            : {
                id: `bundle_${message.id}`,
                discountedPrice: null,
                purchasedAt: null,
                refundedAt: null,
                saleId: null,
                saleStatus: null,
                ...message.bundle,
              },
        massDMId: message.massDMId ?? null,
        replyToId: null,
        scriptId: message.scriptId ?? null,
      }));
    return page(items, query.data);
  });

  const sending: FakeConversations['sending'] = { answer: 'message', lose: 0, busy: 0, unlisted: false };
  const sent: { idempotencyKey: string; body: unknown }[] = [];
  /** The message each `Idempotency-Key` made: the whole agency key's, not a conversation's. */
  const made = new Map<string, string>();
  const refusal = (reply: FastifyReply, status: number, code: string) =>
    reply.code(status).send({ code, message: 'refusé' });

  app.post<{ Params: { id: string } }>('/v1/conversations/:id/messages', (request, reply) => {
    const idempotencyKey = z.uuid().safeParse(request.headers['idempotency-key']);
    const body = MessageBody.safeParse(request.body);
    const one = conversations.get(request.params.id);
    if (one === undefined || !world.inScope(one.modelId))
      return refusal(reply, 403, 'generic/not-authorized');
    if (!body.success || !idempotencyKey.success) return refusal(reply, 400, 'generic/invalid-body');
    sent.push({ idempotencyKey: idempotencyKey.data, body: body.data });
    if (sending.busy > 0) {
      sending.busy -= 1;
      return refusal(reply, 400, 'idempotency/key-in-progress');
    }
    const { content } = body.data.message;
    if (/https?:/u.test(content)) return refusal(reply, 400, 'content/forbidden-external');
    let id = made.get(idempotencyKey.data);
    if (id === undefined) {
      id = `sent_${String(made.size + 1)}`;
      made.set(idempotencyKey.data, id);
      const message: FakeExportMessage = {
        id,
        from: 'agencyMember',
        content,
        createdAt: world.now().toISOString(),
        // The step it came from is not kept: the message has no field to say it.
        ...(body.data.bundle !== undefined && {
          bundle: { price: body.data.bundle.price, isPaid: null, mediaIds: body.data.bundle.mediaIds },
        }),
      };
      conversations.set(one.id, { ...one, messages: [...one.messages, message] });
    }
    if (sending.lose > 0) {
      sending.lose -= 1;
      return reply.code(502).send();
    }
    return reply.code(201).send(sending.answer === 'empty' ? {} : { message: { id } });
  });

  // « Pas un message du fan, ni un PPV déjà payé »; the code of each refusal is not documented.
  app.delete<{ Params: { id: string; messageId: string } }>(
    '/v1/conversations/:id/messages/:messageId',
    (request, reply) => {
      const one = conversations.get(request.params.id);
      if (one === undefined || !world.inScope(one.modelId))
        return refusal(reply, 403, 'generic/not-authorized');
      const message = one.messages.find(({ id }) => id === request.params.messageId);
      if (message === undefined) return refusal(reply, 404, 'generic/not-found');
      if (message.from === 'member' || message.bundle?.isPaid === true)
        return refusal(reply, 400, 'generic/invalid-body');
      conversations.set(one.id, { ...one, messages: one.messages.filter((other) => other !== message) });
      if (sending.lose > 0) {
        sending.lose -= 1;
        return reply.code(502).send();
      }
      return reply.code(204).send();
    },
  );

  // The bot's list, newest first: what holds a message is not documented, only `storyReply` and its fields.
  app.get<{ Params: { id: string } }>('/v1/conversations/:id/messages', (request, reply) => {
    const query = Query.omit({ modelId: true }).safeParse(request.query);
    const one = conversations.get(request.params.id);
    if (one === undefined || !world.inScope(one.modelId))
      return refusal(reply, 403, 'generic/not-authorized');
    if (!query.success) return refusal(reply, 400, 'generic/invalid-query');
    const items = one.messages.toReversed().map((message) => ({
      id: message.id,
      content: message.content,
      createdAt: message.createdAt,
      storyReply:
        message.storyThumbnail === undefined
          ? null
          : {
              storyId: `story_of_${message.id}`,
              thumbnailUrl: message.storyThumbnail,
              mediaType: 'image',
              isExpired: false,
            },
    }));
    return page(items, query.data);
  });

  const typing: string[] = [];
  app.post<{ Params: { id: string } }>('/v1/conversations/:id/typing', (request, reply) => {
    const one = conversations.get(request.params.id);
    if (one === undefined || !world.inScope(one.modelId))
      return refusal(reply, 403, 'generic/not-authorized');
    typing.push(one.id);
    return reply.code(204).send();
  });

  return {
    sending,
    sent,
    typing,
    set: (conversation) => {
      conversations.set(conversation.id, conversation);
    },
    ids: (id) => (conversations.get(id)?.messages ?? []).map((message) => message.id),
    buy: (id, messageId) => {
      const one = conversations.get(id);
      if (one === undefined) return;
      const messages = one.messages.map((message) =>
        message.id === messageId
          ? { ...message, bundle: { price: 700, mediaIds: ['media_1'], ...message.bundle, isPaid: true } }
          : message,
      );
      conversations.set(id, { ...one, messages });
    },
    clear: () => {
      conversations.clear();
      made.clear();
      sent.length = 0;
      typing.length = 0;
      Object.assign(sending, { answer: 'message', lose: 0, busy: 0, unlisted: false });
    },
  };
}
