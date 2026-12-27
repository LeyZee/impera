import type { ConversationSnapshot, ExternalMedia, ExternalRef } from '@impera/contracts';
import { z } from 'zod';

import type { KeyConversationReader, KeyMessage, KeyReadContext } from '../../domain/key-reading';
import type { SalesFeedResult } from '../../domain/sales-feed';
import { automationPattern, originOf, type Automations } from '../reveal/mapping';
import { CLOCK_SKEW_MS, fingerprintOf } from '../reveal/sends';

import { createRevealCrmClient, type RevealCrmOptions, type RevealRoute } from './client';

/**
 * Reveal's conversation export (`/v1/export/conversations`, ADR 0050), its shape seen on the real answers on 24/12/2026
 * (names and kinds of fields only).
 */

const CONVERSATIONS = '/v1/export/conversations';
const CONVERSATIONS_TAKE = '200';
const MESSAGES_TAKE = '500';
/** A bound on one reading, far above a day of an account: past it the answer is not what Impera knows. */
const PAGES_MAX = 20;

const PageInfoSchema = z.object({ hasNextPage: z.boolean(), endCursor: z.string().nullable() });

/** Where the fan stands: odd or gone, it says nothing, and never stops the reading of his words. */
const presenceFields = {
  isBlockedByModel: z.boolean().optional().catch(undefined),
  memberLastSeenAt: z.iso.datetime({ offset: true }).nullish().catch(undefined),
};

const ConversationSchema = z.object({
  id: z.string().min(1),
  modelId: z.string().min(1),
  memberId: z.string().min(1),
  memberUserName: z.string(),
  memberFirstname: z.string().nullable(),
  modelIsUnread: z.boolean(),
  note: z.string().nullish(),
  createdAt: z.iso.datetime({ offset: true }),
  /** `null` while nobody wrote: nothing to read there. */
  lastMessageAt: z.iso.datetime({ offset: true }).nullish(),
  ...presenceFields,
});

/** What the reading of the fans needs, and no more: an old conversation without a message has no last date. */
const FanSchema = z.object({
  modelId: z.string().min(1),
  memberId: z.string().min(1),
  note: z.string().nullish(),
  ...presenceFields,
});

const MessageSchema = z.object({
  id: z.string().min(1),
  /** Read as empty when missing: one odd message must not stop the reading of every fan. */
  content: z
    .string()
    .nullish()
    .transform((content) => content ?? ''),
  createdAt: z.iso.datetime({ offset: true }),
  /** Never seen filled: anything in it means deleted. */
  deletedAt: z.unknown(),
  author: z.object({
    kind: z.string(),
    memberId: z.string().min(1).nullable(),
  }),
  mediaIds: z.array(z.string().min(1)),
  bundle: z
    .object({
      price: z.number().int().nonnegative(),
      /** `null` on every one seen while unsold: only a plain `true` unlocks. */
      isPaid: z.unknown(),
      mediaIds: z.array(z.string().min(1)),
    })
    .nullable(),
  /** The script step it was sent from, the campaign it belongs to; absent, the message says neither. */
  scriptId: z.string().nullish(),
  massDMId: z.string().nullish(),
});
type WireMessage = z.output<typeof MessageSchema>;

/** The creator's side: herself, or someone of the agency (the bot included, told apart by its own sends). */
const HER_SIDE: ReadonlySet<string> = new Set(['model', 'agencyMember']);

const ref = (id: string): ExternalRef => ({ platform: 'reveal', id });

/** The export names every conversation's note, `null` for none; a field gone says nothing, and nothing is emptied. */
const noteOf = ({ note }: { readonly note?: string | null | undefined }): { readonly note?: string } =>
  note === undefined ? {} : { note: note ?? '' };

const presenceOf = (read: {
  readonly isBlockedByModel?: boolean | undefined;
  readonly memberLastSeenAt?: string | null | undefined;
}): Pick<ConversationSnapshot, 'fanPresence'> =>
  read.isBlockedByModel === undefined
    ? {}
    : {
        fanPresence: {
          blocked: read.isBlockedByModel,
          lastOnlineAt: read.memberLastSeenAt == null ? null : new Date(read.memberLastSeenAt).toISOString(),
        },
      };

/** Who wrote it; `null` when the export does not know: the session's copy will say it, it is never guessed. */
function sideOf(author: WireMessage['author']): 'fan' | 'hers' | null {
  if (author.kind === 'member') return author.memberId === null ? null : 'fan';
  return HER_SIDE.has(author.kind) ? 'hers' : null;
}

export function createRevealConversations(
  options: RevealCrmOptions & { readonly modelId: string; readonly context: KeyReadContext },
): KeyConversationReader {
  const { get } = createRevealCrmClient(options);
  const { modelId, context } = options;

  async function pages<S extends z.ZodType>(
    route: RevealRoute,
    query: Record<string, string>,
    item: S,
  ): Promise<SalesFeedResult<z.output<S>[]>> {
    const schema = z.object({ data: z.array(item), pageInfo: PageInfoSchema });
    const all: z.output<S>[] = [];
    let cursor: string | undefined;
    for (let page = 0; page < PAGES_MAX; page += 1) {
      const answer = await get(route, { modelId, ...query, cursor }, schema);
      if (!answer.ok) return answer;
      all.push(...answer.value.data);
      const { hasNextPage, endCursor } = answer.value.pageInfo;
      if (!hasNextPage) return { ok: true, value: all };
      if (endCursor === null || endCursor === cursor) break;
      cursor = endCursor;
    }
    // A list cut short is never taken for the whole one: the messages missing would be missed for good.
    return {
      ok: false,
      failure: { kind: 'unexpected_answer', detail: `${CONVERSATIONS}: pages without end` },
    };
  }

  async function automations(): Promise<Automations> {
    const { openers, welcomes } = await context.automations();
    const patterns = (texts: readonly string[]): RegExp[] =>
      texts.map(automationPattern).filter((pattern) => pattern !== null);
    // Her reminder before the end of a subscription is known by the session only.
    return { hooks: patterns(openers), welcomes: patterns(welcomes), expirationReminder: null };
  }

  return {
    async listConversations(since) {
      const read = await pages(
        CONVERSATIONS,
        { take: CONVERSATIONS_TAKE, activeSince: since.toISOString() },
        ConversationSchema,
      );
      if (!read.ok) return read;
      return {
        ok: true,
        value: read.value
          .filter((conversation) => conversation.modelId === modelId)
          .flatMap(({ lastMessageAt, ...conversation }): ConversationSnapshot[] =>
            lastMessageAt == null
              ? []
              : [
                  {
                    ref: ref(conversation.id),
                    fanRef: ref(conversation.memberId),
                    fanDisplayName: conversation.memberFirstname ?? conversation.memberUserName,
                    unreadCount: conversation.modelIsUnread ? 1 : 0,
                    lastMessageAt: new Date(lastMessageAt).toISOString(),
                    startedAt: new Date(conversation.createdAt).toISOString(),
                    ...noteOf(conversation),
                    ...presenceOf(conversation),
                  },
                ],
          ),
      };
    },

    async fansPage(after) {
      const read = await get(
        CONVERSATIONS,
        { modelId, take: CONVERSATIONS_TAKE, cursor: after ?? undefined },
        z.object({ data: z.array(FanSchema), pageInfo: PageInfoSchema }),
      );
      if (!read.ok) return read;
      const { data, pageInfo } = read.value;
      return {
        ok: true,
        value: {
          fans: data
            .filter((conversation) => conversation.modelId === modelId)
            .map((conversation) => ({
              fanRef: ref(conversation.memberId),
              ...noteOf(conversation),
              ...presenceOf(conversation),
            })),
          next: pageInfo.hasNextPage && pageInfo.endCursor !== after ? pageInfo.endCursor : null,
        },
      };
    },

    async findSend({ platformConversationId, fingerprint, scriptRef, startedAt }) {
      const read = await pages(
        { template: `${CONVERSATIONS}/:id/messages`, id: platformConversationId },
        { take: MESSAGES_TAKE, since: new Date(startedAt.getTime() - CLOCK_SKEW_MS).toISOString() },
        MessageSchema,
      );
      if (!read.ok) return read;
      const candidates = read.value.filter((message) => {
        if (sideOf(message.author) !== 'hers' || (message.massDMId ?? null) !== null) return false;
        // The export names the step a message came from: another step's, or a step where words were sent, is not it.
        if (message.scriptId != null && message.scriptId !== scriptRef) return false;
        if (Date.parse(message.createdAt) < startedAt.getTime() - CLOCK_SKEW_MS) return false;
        const mediaIds = [...new Set([...message.mediaIds, ...(message.bundle?.mediaIds ?? [])])];
        const content = { text: message.content, scriptRef, mediaIds };
        return (
          fingerprintOf(content) === fingerprint ||
          (scriptRef !== null && fingerprintOf({ ...content, attributed: true }) === fingerprint)
        );
      });
      const claimed = await context.ownIds(
        platformConversationId,
        candidates.map((message) => message.id),
      );
      // The oldest first: of two identical texts, the earlier is the one this attempt made.
      const [found] = candidates
        .filter((message) => !claimed.has(message.id))
        .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
      return {
        ok: true,
        value: found === undefined ? null : { ref: ref(found.id), sentAt: new Date(found.createdAt) },
      };
    },

    async isByHand(platformConversationId, { messageId, sentAt }) {
      const read = await pages(
        { template: `${CONVERSATIONS}/:id/messages`, id: platformConversationId },
        { take: MESSAGES_TAKE, since: new Date(sentAt.getTime() - CLOCK_SKEW_MS).toISOString() },
        MessageSchema,
      );
      if (!read.ok) return read;
      const message = read.value.find(({ id }) => id === messageId);
      if (message === undefined || sideOf(message.author) !== 'hers') return { ok: true, value: null };
      if ((message.massDMId ?? null) !== null) return { ok: true, value: false };
      return { ok: true, value: !(await context.ownIds(platformConversationId, [messageId])).has(messageId) };
    },

    async offers(platformConversationId) {
      const read = await pages(
        { template: `${CONVERSATIONS}/:id/messages`, id: platformConversationId },
        { take: MESSAGES_TAKE },
        MessageSchema,
      );
      if (!read.ok) return read;
      return {
        ok: true,
        value: read.value
          .filter((message) => message.scriptId != null || message.bundle !== null)
          .map((message) => ({
            messageId: message.id,
            stepRef: message.scriptId ?? null,
            priceMinor: message.bundle?.price ?? 0,
            isPaid: message.bundle?.isPaid === true,
            mediaIds: message.bundle?.mediaIds ?? [],
            sentAt: new Date(message.createdAt),
          })),
      };
    },

    async readMessages(conversation, since) {
      const read = await pages(
        { template: `${CONVERSATIONS}/:id/messages`, id: conversation.id },
        { take: MESSAGES_TAKE, since: since.toISOString() },
        MessageSchema,
      );
      if (!read.ok) return read;
      const kept = read.value.flatMap((message) => {
        const side = (message.deletedAt ?? null) === null ? sideOf(message.author) : null;
        return side === null ? [] : [{ message, side }];
      });
      const hers = kept.filter(({ side }) => side === 'hers');
      const own = await context.ownIds(
        conversation.id,
        hers.map(({ message }) => message.id),
      );
      const kinds = await context.kindsOf([
        ...new Set(hers.flatMap(({ message }) => [...message.mediaIds, ...(message.bundle?.mediaIds ?? [])])),
      ]);
      const known = await automations();
      return {
        ok: true,
        value: kept.map(({ message, side }): KeyMessage => {
          const { bundle } = message;
          const isPaid = bundle?.isPaid === true;
          const media = (id: string, isLocked: boolean): ExternalMedia => ({
            ref: ref(id),
            kind: kinds.get(id) ?? 'unknown',
            isLocked,
          });
          const sold = bundle?.mediaIds ?? [];
          const author = side === 'fan' ? 'fan' : own.has(message.id) ? 'ai' : 'human';
          const origin = originOf({ message, storyReply: null }, author, known);
          return {
            ref: ref(message.id),
            conversationRef: conversation,
            direction: side === 'fan' ? 'inbound' : 'outbound',
            text: message.content,
            media: [
              ...message.mediaIds.filter((id) => !sold.includes(id)).map((id) => media(id, false)),
              ...sold.map((id) => media(id, !isPaid)),
            ],
            priceMinor: bundle?.price ?? null,
            currency: bundle === null ? null : 'EUR',
            isPaid,
            author,
            ...(origin === undefined ? {} : { origin }),
            createdAt: new Date(message.createdAt).toISOString(),
            platformFanId: side === 'fan' ? message.author.memberId : null,
          };
        }),
      };
    },
  };
}
