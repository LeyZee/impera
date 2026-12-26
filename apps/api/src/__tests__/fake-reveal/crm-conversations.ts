import type { FastifyInstance, FastifyReply } from 'fastify';
import { z } from 'zod';

/**
 * FakeReveal's conversation export (`/v1/export/conversations`), invented (ADR 0010), in the shape seen on the real
 * answers on 2026-12-24: names and kinds of fields only, every value here is made up. Chosen here because the
 * documentation does not say it: `activeSince` keeps the conversations whose last message is that recent, the list
 * comes from the latest to the oldest, 404 for a conversation of another model.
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
}

const Query = z.object({
  modelId: z.string().min(1),
  take: z.coerce.number().int().min(1),
  cursor: z.string().regex(/^\d+$/u).optional(),
});
const ListQuery = Query.extend({ take: Query.shape.take.max(200), activeSince: z.iso.datetime().optional() });
const MessagesQuery = Query.extend({ take: Query.shape.take.max(500), since: z.iso.datetime().optional() });

export function createFakeConversations(
  app: FastifyInstance,
  world: { readonly inScope: (modelId: string) => boolean },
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

  return {
    set: (conversation) => {
      conversations.set(conversation.id, conversation);
    },
    clear: () => {
      conversations.clear();
    },
  };
}
