import {
  AuditEntryIdSchema,
  BlindTestIdSchema,
  CalibrationRatingIdSchema,
  ConversationIdSchema,
  CreatorIdSchema,
  DraftIdSchema,
  EventIdSchema,
  ExternalMediaSchema,
  FanFlagsSchema,
  JOB_MAX_ATTEMPTS,
  KillSwitchIdSchema,
  JOB_PAYLOADS,
  LIVE_WINDOW,
  MessageAuthorSchema,
  MessageOriginSchema,
  MessageDirectionSchema,
  MessageIdSchema,
  MessageWithdrawalSchema,
  newId,
  type CreatorId,
  type FanId,
  type MeetingReason,
  type MessageId,
  type OpenCustomOrder,
} from '@impera/contracts';
import {
  and,
  eq,
  inArray,
  schema,
  sql,
  withTenant,
  type Database,
  type Transaction as DbTransaction,
} from '@impera/db';
import { z } from 'zod';

import {
  cardReadLatestWindow,
  cardReadWindow,
  cardRereadWindow,
  type CardReadRow,
} from '../../domain/card-read-window';
import { SEND_UNSURE, TEXT_REFUSED } from '../../domain/errors';
import { memoryWindow } from '../../domain/memory-window';
import type { CardReadMessage, KeptCustomOrderTurn, Transaction, UnitOfWork } from '../../domain/ports';
import { bubbleIdempotencyKey } from '../../domain/rules';

import { presenceOf } from './fan-presence';
import { agentRulesFor, fanResumed, fanStanding, staircaseSettingOf } from './fan-standing';
import { agentStopHoldDue, ageHoldCleared, cardReadBarred, heldBy, refusalHolds } from './holds';
import { toConversation, toDraft, toStoredBrief, toStoredEvent, toStoredPolicyTrace } from './rows';
import { bindScriptRuns } from './script-runs';
import { stillThere } from './withdrawn';

/** The key reads each minute (`connector.read_by_key`): older than this, it is no longer up to date. */
const KEY_READ_FRESH_MS = 10 * 60_000;

const OPEN_DRAFT_STATUSES = ['pending', 'approved', 'edited'];

const PlatformMediaSchema = z.array(ExternalMediaSchema);
/** The latest switch of each scope, read through its end: a pause past its end reads as off (ADR 0148 § 1). */
const SwitchStateRowsSchema = z.array(
  z.object({ scope: z.string(), active: z.boolean(), until: z.coerce.date().nullable() }),
);

/** His biggest single paid message (ADR 0098, avenant du 27/11/2026); none, or nothing paid: `null`. */
const biggestOf = (minor: number | null): number | null => (minor === null || minor <= 0 ? null : minor);

/** The repositories of one tenant transaction (`withTenant`: RLS scopes every statement to the creator). */
function bind(tx: DbTransaction, creatorId: string, keySends: boolean): Transaction {
  // Her active persona, read inside the statement that needs it: part of the version Automatique is proved on (ADR 0022).
  const activePersona = sql`(select id from persona_versions where creator_id = ${creatorId} and is_active)`;
  const isReadByKey: Transaction['gate']['isReadByKey'] = async (conversation, now) => {
    const [account] = await tx
      .select({ keyReadAt: schema.platformAccounts.keyReadAt })
      .from(schema.platformAccounts)
      .where(eq(schema.platformAccounts.id, conversation.platformAccountId));
    const readAt = account?.keyReadAt ?? null;
    return readAt !== null && now.getTime() - readAt.getTime() <= KEY_READ_FRESH_MS;
  };
  /** Every message of the conversation with words, in the platform's order, without their texts (ADR 0085 § 7). */
  const cardRows = async (conversationId: string): Promise<CardReadRow<MessageId>[]> => {
    const rows = await tx
      .select({
        id: schema.messages.id,
        author: schema.messages.author,
        createdAt: schema.messages.createdAt,
      })
      .from(schema.messages)
      .where(
        and(
          eq(schema.messages.conversationId, conversationId),
          sql`${schema.messages.text} <> ''`,
          stillThere,
        ),
      )
      .orderBy(sql`${schema.messages.platformCreatedAt} asc, ${schema.messages.id} asc`);
    return rows.map((row) => ({
      id: MessageIdSchema.parse(row.id),
      fromFan: MessageAuthorSchema.parse(row.author) === 'fan',
      ingestedAt: row.createdAt,
    }));
  };
  /** The texts of a read's messages, in the platform's order, those it reads marked new. */
  const cardMessages = async (
    ids: readonly MessageId[],
    newIds: ReadonlySet<MessageId>,
  ): Promise<CardReadMessage[]> => {
    if (ids.length === 0) return [];
    const rows = await tx
      .select({
        id: schema.messages.id,
        author: schema.messages.author,
        text: schema.messages.text,
        at: schema.messages.platformCreatedAt,
      })
      .from(schema.messages)
      .where(inArray(schema.messages.id, [...ids]))
      .orderBy(sql`${schema.messages.platformCreatedAt} asc, ${schema.messages.id} asc`);
    return rows.map((row) => {
      const id = MessageIdSchema.parse(row.id);
      return {
        id,
        from: MessageAuthorSchema.parse(row.author) === 'fan' ? 'fan' : 'creator',
        text: row.text,
        isNew: newIds.has(id),
        at: row.at,
      };
    });
  };
  return {
    conversations: {
      async lockOrCreate(key) {
        await tx
          .insert(schema.conversations)
          .values({ ...key })
          .onConflictDoNothing({
            target: [schema.conversations.platformAccountId, schema.conversations.platformConversationId],
          });
        const [row] = await tx
          .select()
          .from(schema.conversations)
          .where(
            and(
              eq(schema.conversations.platformAccountId, key.platformAccountId),
              eq(schema.conversations.platformConversationId, key.platformConversationId),
            ),
          )
          .for('update');
        if (row === undefined) throw new Error('Conversation upsert returned no row');
        return toConversation(row);
      },
      async lock(id) {
        const [row] = await tx
          .select()
          .from(schema.conversations)
          .where(eq(schema.conversations.id, id))
          .for('update');
        return row === undefined ? null : toConversation(row);
      },
      async saveProjection(id, projection) {
        await tx
          .update(schema.conversations)
          .set({ ...projection, updatedAt: sql`now()` })
          .where(eq(schema.conversations.id, id));
      },
      async idsInMode(mode) {
        const rows = await tx
          .select({ id: schema.conversations.id })
          .from(schema.conversations)
          .where(eq(schema.conversations.mode, mode))
          .orderBy(schema.conversations.id);
        return rows.map((row) => ConversationIdSchema.parse(row.id));
      },
      async idsAfter(after, limit) {
        const rows = await tx
          .select({ id: schema.conversations.id })
          .from(schema.conversations)
          .where(after === null ? undefined : sql`${schema.conversations.id} > ${after}`)
          .orderBy(schema.conversations.id)
          .limit(limit);
        return rows.map((row) => ConversationIdSchema.parse(row.id));
      },
      async idsInState(state, writtenSince) {
        const rows = await tx
          .select({ id: schema.conversations.id })
          .from(schema.conversations)
          .where(
            and(
              eq(schema.conversations.state, state),
              writtenSince === undefined
                ? undefined
                : sql`${schema.conversations.lastInboundAt} >= ${writtenSince.toISOString()}::timestamptz`,
            ),
          )
          .orderBy(sql`${schema.conversations.lastInboundAt} asc nulls last`, schema.conversations.id);
        return rows.map((row) => ConversationIdSchema.parse(row.id));
      },
      async idOfFan(platformAccountId, platformFanId) {
        const [row] = await tx
          .select({ id: schema.conversations.id })
          .from(schema.conversations)
          .innerJoin(schema.fans, eq(schema.fans.id, schema.conversations.fanId))
          .where(
            and(
              eq(schema.fans.platformAccountId, platformAccountId),
              eq(schema.fans.platformFanId, platformFanId),
              eq(schema.conversations.platformAccountId, platformAccountId),
            ),
          )
          .orderBy(sql`${schema.conversations.lastInboundAt} desc nulls last`, schema.conversations.id)
          .limit(1);
        return row === undefined ? null : ConversationIdSchema.parse(row.id);
      },
      async isHeldBy(id, userId) {
        const [row] = await tx
          .select({ id: schema.conversations.id })
          .from(schema.conversations)
          .where(and(eq(schema.conversations.id, id), heldBy(sql`${userId}`)));
        return row !== undefined;
      },
      async isHeldByRefusal(id) {
        const [row] = await tx
          .select({ id: schema.conversations.id })
          .from(schema.conversations)
          .where(and(eq(schema.conversations.id, id), refusalHolds()));
        return row !== undefined;
      },
      async isAgeHoldCleared(id) {
        const [row] = await tx
          .select({ id: schema.conversations.id })
          .from(schema.conversations)
          .where(and(eq(schema.conversations.id, id), ageHoldCleared()));
        return row !== undefined;
      },
      async isAgentStopDue(id, due) {
        const [row] = await tx
          .select({ id: schema.conversations.id })
          .from(schema.conversations)
          .where(and(eq(schema.conversations.id, id), agentStopHoldDue(due)));
        return row !== undefined;
      },
    },

    messages: {
      async insertIfNew(message) {
        const inserted = await tx
          .insert(schema.messages)
          .values({ ...message, platformMedia: [...message.platformMedia], creatorId })
          .onConflictDoNothing({
            target: [schema.messages.platformAccountId, schema.messages.platformMessageId],
          })
          .returning({ id: schema.messages.id });
        if (inserted.length > 0) return true;
        // A script step is recorded at send with no text (the platform writes it): the synced copy fills it once.
        if (message.direction === 'outbound' && (message.text !== '' || message.platformMedia.length > 0))
          await tx
            .update(schema.messages)
            .set({ text: message.text, platformMedia: [...message.platformMedia] })
            .where(
              and(
                eq(schema.messages.platformAccountId, message.platformAccountId),
                eq(schema.messages.platformMessageId, message.platformMessageId),
                eq(schema.messages.direction, 'outbound'),
                eq(schema.messages.text, ''),
                sql`${schema.messages.platformMedia} = '[]'::jsonb`,
              ),
            );
        // A media read without its kind (the agency key gives none): the copy that knows it says it, once.
        if (
          message.platformMedia.length > 0 &&
          message.platformMedia.every((media) => media.kind !== 'unknown')
        )
          await tx
            .update(schema.messages)
            .set({ platformMedia: [...message.platformMedia] })
            .where(
              and(
                eq(schema.messages.platformAccountId, message.platformAccountId),
                eq(schema.messages.platformMessageId, message.platformMessageId),
                sql`${schema.messages.platformMedia} @> '[{"kind":"unknown"}]'::jsonb`,
              ),
            );
        // A message stored before its author's name was kept, or by our own send (ADR 0170 § 7): the synced copy
        // gives the name once. Never changed afterwards, so a re-read stays idempotent.
        if (message.senderLabel !== undefined)
          await tx
            .update(schema.messages)
            .set({ senderLabel: message.senderLabel })
            .where(
              and(
                eq(schema.messages.platformAccountId, message.platformAccountId),
                eq(schema.messages.platformMessageId, message.platformMessageId),
                eq(schema.messages.direction, 'outbound'),
                sql`${schema.messages.senderLabel} is null`,
              ),
            );
        // A paid step he bought since (ADR 0156 § 2): the synced copy says it is paid, so it is, with its media as
        // the platform now shows them. Only from locked to paid, never back: a later copy cannot unbuy it.
        if (message.direction === 'outbound' && message.isPaid)
          await tx
            .update(schema.messages)
            .set({ isPaid: true, platformMedia: [...message.platformMedia] })
            .where(
              and(
                eq(schema.messages.platformAccountId, message.platformAccountId),
                eq(schema.messages.platformMessageId, message.platformMessageId),
                eq(schema.messages.direction, 'outbound'),
                eq(schema.messages.isPaid, false),
              ),
            );
        return false;
      },
      async countForDraft(draftId) {
        const [row] = await tx
          .select({ count: sql<number>`count(*)::int` })
          .from(schema.messages)
          .where(eq(schema.messages.draftId, draftId));
        return row?.count ?? 0;
      },
      async textsForDraft(draftId) {
        const rows = await tx
          .select({ text: schema.messages.text })
          .from(schema.messages)
          .where(eq(schema.messages.draftId, draftId))
          .orderBy(schema.messages.platformCreatedAt, schema.messages.id);
        return rows.map((row) => row.text);
      },
      async find(id) {
        const [row] = await tx.select().from(schema.messages).where(eq(schema.messages.id, id));
        if (row === undefined) return null;
        return {
          id: MessageIdSchema.parse(row.id),
          conversationId: ConversationIdSchema.parse(row.conversationId),
          platformMessageId: row.platformMessageId,
          direction: MessageDirectionSchema.parse(row.direction),
          priceMinor: row.priceMinor,
          isPaid: row.isPaid,
          draftId: row.draftId === null ? null : DraftIdSchema.parse(row.draftId),
          withdrawal: MessageWithdrawalSchema.shape.state.nullable().parse(row.withdrawal),
        };
      },
      async setWithdrawal(id, withdrawal) {
        await tx
          .update(schema.messages)
          .set({
            withdrawal: withdrawal?.state ?? null,
            withdrawnAt: withdrawal?.at ?? null,
            withdrawnBy: withdrawal?.by ?? null,
          })
          .where(eq(schema.messages.id, id));
      },
      async lastOutboundAt(conversationId) {
        // The journal's own dates, those the projection keeps, for the messages still there.
        const [row] = await tx
          .select({ at: sql<string | null>`max(${schema.conversationEvents.createdAt})` })
          .from(schema.conversationEvents)
          .innerJoin(
            schema.messages,
            sql`${schema.messages.id} = (${schema.conversationEvents.payload}->>'messageId')::uuid`,
          )
          .where(
            and(
              eq(schema.conversationEvents.conversationId, conversationId),
              inArray(schema.conversationEvents.type, ['message_sent', 'message_received']),
              eq(schema.messages.direction, 'outbound'),
              stillThere,
            ),
          );
        return row?.at == null ? null : new Date(row.at);
      },
      async history(conversationId, limit) {
        const rows = await tx
          .select()
          .from(schema.messages)
          .where(and(eq(schema.messages.conversationId, conversationId), stillThere))
          .orderBy(sql`${schema.messages.platformCreatedAt} desc, ${schema.messages.id} desc`)
          .limit(limit);
        return rows.reverse().map((row) => ({
          id: MessageIdSchema.parse(row.id),
          direction: MessageDirectionSchema.parse(row.direction),
          author: MessageAuthorSchema.parse(row.author),
          text: row.text,
          at: row.platformCreatedAt,
          priceMinor: row.priceMinor,
          isPaid: row.isPaid,
          platformMessageId: row.platformMessageId,
          // Written by ingestion only, through the contract's schema: read back through it too (a column is a boundary).
          media: PlatformMediaSchema.parse(row.platformMedia).map((media) => ({
            kind: media.kind,
            platformMediaId: media.ref.id,
            isLocked: media.isLocked,
          })),
          origin: row.origin === null ? null : MessageOriginSchema.parse(row.origin),
        }));
      },
      async forAgeWatch(conversationId, limit) {
        const rows = await tx
          .select({
            direction: schema.messages.direction,
            text: schema.messages.text,
            at: schema.messages.platformCreatedAt,
            storedAt: schema.messages.createdAt,
          })
          .from(schema.messages)
          .where(eq(schema.messages.conversationId, conversationId))
          .orderBy(sql`${schema.messages.platformCreatedAt} desc, ${schema.messages.id} desc`)
          .limit(limit);
        return rows.reverse().map((row) => ({
          direction: MessageDirectionSchema.parse(row.direction),
          text: row.text,
          at: row.at,
          storedAt: row.storedAt,
        }));
      },
      async herRecent(limit) {
        const rows = await tx
          .select({ conversationId: schema.messages.conversationId, text: schema.messages.text })
          .from(schema.messages)
          .where(
            and(
              eq(schema.messages.creatorId, creatorId),
              eq(schema.messages.direction, 'outbound'),
              sql`${schema.messages.text} <> ''`,
              stillThere,
              // Her words, not the platform's automations (ADR 0110 § 6): a welcome repeats by design.
              sql`(${schema.messages.origin} is null or ${schema.messages.origin} not in ('welcome', 'expiration_reminder'))`,
            ),
          )
          .orderBy(sql`${schema.messages.platformCreatedAt} desc, ${schema.messages.id} desc`)
          .limit(limit);
        return rows.map((row) => ({
          conversationId: ConversationIdSchema.parse(row.conversationId),
          text: row.text,
        }));
      },
      async fanStats(fanId, now) {
        const [totals] = await tx
          .select({
            spentMinor: sql<number>`coalesce(sum(${schema.messages.priceMinor}) filter (where ${schema.messages.isPaid}), 0)::int`,
            firstMessageAt: sql<string | null>`min(${schema.messages.platformCreatedAt})`,
            biggestMinor: sql<
              number | null
            >`(max(${schema.messages.priceMinor}) filter (where ${schema.messages.isPaid}))::int`,
          })
          .from(schema.messages)
          .innerJoin(schema.conversations, eq(schema.conversations.id, schema.messages.conversationId))
          .where(eq(schema.conversations.fanId, fanId));
        const firstMessageAt = totals?.firstMessageAt ?? null;
        // His tier and last purchase from her sales register (ADR 0132 § 1), the figures « Fans » shows.
        const standing = await fanStanding(tx, CreatorIdSchema.parse(creatorId), fanId, now);
        const rules = await agentRulesFor(tx, CreatorIdSchema.parse(creatorId));
        const staircase = await staircaseSettingOf(tx, CreatorIdSchema.parse(creatorId));
        const first = firstMessageAt === null ? null : new Date(firstMessageAt);
        // His conversation existed before Impera (« fan repris »): his seniority is never his first message here.
        const resumed = await fanResumed(tx, CreatorIdSchema.parse(creatorId), fanId, first);
        return {
          spentMinor: totals?.spentMinor ?? 0,
          firstMessageAt: first,
          ...(resumed !== undefined && { resumed }),
          biggestPurchaseMinor: biggestOf(totals?.biggestMinor ?? null),
          ...(standing !== null && {
            tier: standing.tier,
            lastPurchaseAt: standing.lastPurchaseAt === null ? null : new Date(standing.lastPurchaseAt),
            registerSpentMinor: standing.spentMinor,
          }),
          ...rules,
          ...(staircase !== undefined && { staircase }),
        };
      },
    },

    cardReads: {
      async pace(conversationId) {
        const [row] = await tx
          .select({
            lastReadAt: schema.conversations.cardReadAt,
            through: schema.conversations.cardReadThrough,
          })
          .from(schema.conversations)
          .where(eq(schema.conversations.id, conversationId));
        const through = row?.through ?? null;
        const [count] = await tx
          .select({ unread: sql<number>`count(*)::int` })
          .from(schema.messages)
          .where(
            and(
              eq(schema.messages.conversationId, conversationId),
              eq(schema.messages.author, 'fan'),
              // Compared to the millisecond, as `toRead` compares them once read in JavaScript.
              through === null
                ? undefined
                : sql`date_trunc('milliseconds', ${schema.messages.createdAt}) > ${through.toISOString()}::timestamptz`,
            ),
          );
        return { unread: count?.unread ?? 0, lastReadAt: row?.lastReadAt ?? null };
      },
      async toRead(conversationId, limits, mode) {
        const [conversation] = await tx
          .select({ through: schema.conversations.cardReadThrough })
          .from(schema.conversations)
          .where(eq(schema.conversations.id, conversationId));
        const rows = await cardRows(conversationId);
        const through = conversation?.through ?? null;
        const window =
          mode === 'oldest'
            ? cardReadWindow(rows, through, limits)
            : cardReadLatestWindow(rows, through, limits);
        if (window === null) return null;
        return {
          messages: await cardMessages(window.ids, window.newIds),
          through: window.through,
          left: window.left,
        };
      },
      async reread(conversationId, after, limits) {
        const window = cardRereadWindow(
          await cardRows(conversationId),
          after === null ? null : { id: after },
          limits,
        );
        if (window === null) return null;
        return {
          messages: await cardMessages(window.ids, window.newIds),
          next: window.next?.id ?? null,
        };
      },
      async evening(conversationId, after, window) {
        const kept = memoryWindow(
          await cardRows(conversationId),
          after === null ? null : { id: after },
          window,
        );
        if (kept === null) return null;
        return (await cardMessages(kept.ids, new Set())).map(({ id, from, text, at }) => ({
          id,
          from,
          text,
          at,
        }));
      },
      async markRead(conversationId, through, at) {
        await tx
          .update(schema.conversations)
          .set({
            cardReadAt: at,
            cardReadThrough: sql`greatest(${schema.conversations.cardReadThrough}, ${through.toISOString()}::timestamptz)`,
          })
          .where(eq(schema.conversations.id, conversationId));
      },
      async barred(conversationId) {
        const [row] = await tx
          .select({ barred: sql<boolean>`${cardReadBarred()}` })
          .from(schema.conversations)
          .where(eq(schema.conversations.id, conversationId));
        return row?.barred ?? false;
      },
    },

    drafts: {
      async lock(id) {
        const [row] = await tx.select().from(schema.drafts).where(eq(schema.drafts.id, id)).for('update');
        return row === undefined ? null : toDraft(row);
      },
      async paceSince(conversationId, since) {
        const [row] = await tx
          .select({
            count: sql<number>`count(*)::int`,
            lastAt: sql<Date | null>`max(${schema.drafts.createdAt})`.mapWith(schema.drafts.createdAt),
          })
          .from(schema.drafts)
          .where(
            and(
              eq(schema.drafts.conversationId, conversationId),
              sql`${schema.drafts.createdAt} >= ${since.toISOString()}::timestamptz`,
            ),
          );
        return { count: row?.count ?? 0, lastAt: row?.lastAt ?? null };
      },
      async openFor(conversationId) {
        const rows = await tx
          .select()
          .from(schema.drafts)
          .where(
            and(
              eq(schema.drafts.conversationId, conversationId),
              sql`${schema.drafts.status} in ${OPEN_DRAFT_STATUSES}`,
            ),
          )
          .orderBy(schema.drafts.createdAt)
          .for('update');
        return rows.map(toDraft);
      },
      async existsWithKey(idempotencyKey) {
        const [row] = await tx
          .select({ id: schema.drafts.id })
          .from(schema.drafts)
          .where(eq(schema.drafts.idempotencyKey, idempotencyKey))
          .limit(1);
        return row !== undefined;
      },
      async insert({
        bubbles,
        softViolations,
        retried,
        cleared,
        voice,
        personaVersionId,
        facts,
        scriptStep,
        copilot,
        translation,
        ...draft
      }) {
        await tx.insert(schema.drafts).values({
          ...draft,
          creatorId,
          ...((scriptStep !== undefined || copilot !== undefined || translation !== undefined) && {
            policyTrace: toStoredPolicyTrace({ scriptStep, copilot, translation }),
          }),
          ...(facts !== undefined && facts.length > 0 && { brief: toStoredBrief(facts) }),
          bubbles: [...(bubbles ?? [])],
          guardTrace: {
            softViolations: [...(softViolations ?? [])],
            ...(retried !== undefined && retried.length > 0 && { retried: [...retried] }),
            ...(cleared !== undefined && cleared.length > 0 && { cleared: [...cleared] }),
          },
          ...(voice !== undefined && {
            promptHashes: { ...voice },
            personaVersionId: personaVersionId ?? activePersona,
          }),
        });
      },
      async setStatus(id, status, decision) {
        await tx
          .update(schema.drafts)
          .set({
            status,
            ...(decision === undefined
              ? {}
              : {
                  decidedBy: decision.decidedBy,
                  decidedAt: decision.at,
                  ...(decision.finalBubbles === undefined
                    ? {}
                    : { finalBubbles: [...decision.finalBubbles] }),
                }),
          })
          .where(eq(schema.drafts.id, id));
      },
      async place(id, placedBy, at) {
        const placed = await tx
          .update(schema.drafts)
          .set({ placedBy, placedAt: at })
          .where(and(eq(schema.drafts.id, id), sql`${schema.drafts.placedAt} is null`))
          .returning({ id: schema.drafts.id });
        return placed.length > 0;
      },
      async rateLive(id, verdict, at) {
        // The version is the draft's own (ADR 0019): a draft written by no model has none, and no rating. Its bubbles
        // are hers; the fan's words are never copied here (migration 0149).
        const rows = await tx.execute(sql`
          insert into calibration_ratings
            (id, creator_id, source, draft_id, rated_at, voice_prompt, voice_model, verdict_kind, verdict, bubbles)
          select ${newId(CalibrationRatingIdSchema)}, creator_id, 'live', id, ${at}, prompt_hashes->>'voicePrompt',
            prompt_hashes->>'voiceModel', ${verdict.kind}, ${JSON.stringify(verdict)}::jsonb, to_jsonb(bubbles)
          from drafts
          where id = ${id} and prompt_hashes ? 'voicePrompt' and prompt_hashes ? 'voiceModel'
          on conflict (draft_id) where draft_id is not null do nothing
          returning id`);
        return rows.rows.length > 0;
      },
    },

    events: {
      async append(conversation, body, meta) {
        // The caller holds the conversation's row lock, so `max(seq) + 1` cannot race; the unique index
        // `(conversation_id, seq)` would reject it anyway.
        const [row] = await tx
          .insert(schema.conversationEvents)
          .values({
            id: newId(EventIdSchema),
            creatorId,
            conversationId: conversation.id,
            seq: sql`(select coalesce(max(seq), 0) + 1 from conversation_events where conversation_id = ${conversation.id})`,
            type: body.type,
            payload: body.payload,
            actor: meta.actor,
            correlationId: meta.correlationId,
            createdAt: meta.at,
          })
          .returning({ seq: schema.conversationEvents.seq });
        if (row === undefined) throw new Error('Event insert returned no row');
        return row.seq;
      },
      async publish(eventCreatorId, body, meta) {
        await tx.insert(schema.domainEvents).values({
          id: newId(EventIdSchema),
          creatorId: eventCreatorId,
          type: body.type,
          payload: body.payload,
          actor: meta.actor,
          correlationId: meta.correlationId,
          createdAt: meta.at,
        });
      },
      async alertsSince(conversationId, since) {
        const rows = await tx
          .select()
          .from(schema.conversationEvents)
          .where(
            and(
              eq(schema.conversationEvents.conversationId, conversationId),
              inArray(schema.conversationEvents.type, ['alert_triggered', 'handoff_requested']),
              since === null
                ? undefined
                : sql`${schema.conversationEvents.createdAt} > ${since.toISOString()}`,
            ),
          )
          .orderBy(schema.conversationEvents.seq);
        return rows
          .map(toStoredEvent)
          .flatMap(({ body }) =>
            body.type === 'alert_triggered'
              ? [body.payload.trigger]
              : body.type === 'handoff_requested' && body.payload.trigger !== undefined
                ? [body.payload.trigger]
                : [],
          );
      },
      async unsureSend(conversationId) {
        const [row] = await tx
          .select()
          .from(schema.conversationEvents)
          .where(
            and(
              eq(schema.conversationEvents.conversationId, conversationId),
              inArray(schema.conversationEvents.type, ['send_failed', 'send_settled']),
            ),
          )
          .orderBy(sql`${schema.conversationEvents.seq} desc`)
          .limit(1);
        if (row === undefined) return null;
        const { body, at } = toStoredEvent(row);
        return body.type === 'send_failed' &&
          body.payload.isFinal === true &&
          body.payload.error === SEND_UNSURE
          ? { draftId: body.payload.draftId, at }
          : null;
      },
      async refusedTexts(conversationId) {
        const rows = await tx
          .select()
          .from(schema.conversationEvents)
          .where(
            and(
              eq(schema.conversationEvents.conversationId, conversationId),
              eq(schema.conversationEvents.type, 'send_failed'),
              sql`${schema.conversationEvents.payload}->>'error' = ${TEXT_REFUSED}`,
            ),
          );
        const keys = new Set(
          rows.flatMap(({ payload }) => {
            const key = z.object({ idempotencyKey: z.string() }).safeParse(payload);
            return key.success ? [key.data.idempotencyKey] : [];
          }),
        );
        if (keys.size === 0) return new Set();
        const drafts = await tx
          .select()
          .from(schema.drafts)
          .where(and(eq(schema.drafts.conversationId, conversationId), eq(schema.drafts.status, 'failed')));
        return new Set(
          drafts
            .map(toDraft)
            .flatMap(({ id, bubbles, finalBubbles }) =>
              (finalBubbles ?? bubbles).filter((_bubble, index) => keys.has(bubbleIdempotencyKey(id, index))),
            ),
        );
      },
      async fanSignsSince(conversationId, since) {
        const rows = await tx
          .select()
          .from(schema.conversationEvents)
          .where(
            and(
              eq(schema.conversationEvents.conversationId, conversationId),
              eq(schema.conversationEvents.type, 'fan_signs_seen'),
              sql`${schema.conversationEvents.createdAt} > ${since.toISOString()}`,
            ),
          )
          .orderBy(schema.conversationEvents.seq);
        return rows
          .map(toStoredEvent)
          .flatMap(({ body, at }) =>
            body.type === 'fan_signs_seen' ? body.payload.signs.map((sign) => ({ sign, at })) : [],
          );
      },
      async timeWasterRecorded(conversationId) {
        const [last] = await tx
          .select()
          .from(schema.conversationEvents)
          .where(
            and(
              eq(schema.conversationEvents.conversationId, conversationId),
              eq(schema.conversationEvents.type, 'fan_time_waster_changed'),
            ),
          )
          .orderBy(sql`${schema.conversationEvents.seq} desc`)
          .limit(1);
        if (last === undefined) return null;
        const { body } = toStoredEvent(last);
        return body.type === 'fan_time_waster_changed'
          ? { level: body.payload.to, group: body.payload.group }
          : null;
      },
      async shortSilence(conversationId) {
        const [last] = await tx
          .select()
          .from(schema.conversationEvents)
          .where(
            and(
              eq(schema.conversationEvents.conversationId, conversationId),
              eq(schema.conversationEvents.type, 'reply_deferred'),
              sql`${schema.conversationEvents.payload} ->> 'reason' = 'short_silence'`,
            ),
          )
          .orderBy(sql`${schema.conversationEvents.seq} desc`)
          .limit(1);
        if (last === undefined) return null;
        const { body } = toStoredEvent(last);
        if (body.type !== 'reply_deferred' || body.payload.since === undefined) return null;
        return { since: new Date(body.payload.since), until: new Date(body.payload.until) };
      },
      async scriptsExhaustedSaid(conversationId) {
        const [last] = await tx
          .select({ type: schema.conversationEvents.type })
          .from(schema.conversationEvents)
          .where(
            and(
              eq(schema.conversationEvents.conversationId, conversationId),
              inArray(schema.conversationEvents.type, ['scripts_exhausted', 'script_started']),
            ),
          )
          .orderBy(sql`${schema.conversationEvents.seq} desc`)
          .limit(1);
        return last?.type === 'scripts_exhausted';
      },
      async abandonTeases(conversationId, scriptRunId) {
        const rows = await tx
          .select({ seq: schema.conversationEvents.seq })
          .from(schema.conversationEvents)
          .where(
            and(
              eq(schema.conversationEvents.conversationId, conversationId),
              eq(schema.conversationEvents.type, 'script_abandon_teased'),
              sql`${schema.conversationEvents.payload} ->> 'scriptRunId' = ${scriptRunId}`,
            ),
          );
        return rows.length;
      },
      async salesState(conversationId) {
        const rows = await tx
          .select()
          .from(schema.conversationEvents)
          .where(
            and(
              eq(schema.conversationEvents.conversationId, conversationId),
              inArray(schema.conversationEvents.type, [
                'custom_order_opened',
                'objection_reply_used',
                'takeover_started',
                'sale_trouble',
                'meeting_answered',
              ]),
            ),
          )
          .orderBy(schema.conversationEvents.seq);
        let customOrderOpen = false;
        const given: MeetingReason[] = [];
        let teased = false;
        const usedObjectionReplies: string[] = [];
        let paymentHelpAt: Date | null = null;
        let complaintAt: Date | null = null;
        for (const { body, at } of rows.map(toStoredEvent)) {
          if (body.type === 'custom_order_opened') customOrderOpen = true;
          if (body.type === 'objection_reply_used') usedObjectionReplies.push(body.payload.replyId);
          // Never reset: a reason given before a takeover was still given to him (Charles 21/11).
          if (body.type === 'meeting_answered') {
            if (body.payload.reason === null) teased = true;
            else if (!given.includes(body.payload.reason)) given.push(body.payload.reason);
          }
          // A human took the conversation: what was open is theirs, and a trouble after them is a new one.
          if (body.type === 'takeover_started') {
            customOrderOpen = false;
            paymentHelpAt = null;
            complaintAt = null;
          }
          if (body.type === 'sale_trouble' && body.payload.kind === 'payment_help') paymentHelpAt = at;
          if (body.type === 'sale_trouble' && body.payload.kind === 'purchase_complaint') complaintAt = at;
        }
        return {
          customOrderOpen,
          usedObjectionReplies,
          saleTrouble: { paymentHelpAt, complaintAt },
          meeting: { given, teased },
        };
      },
      async list(conversationId) {
        const rows = await tx
          .select()
          .from(schema.conversationEvents)
          .where(eq(schema.conversationEvents.conversationId, conversationId))
          .orderBy(schema.conversationEvents.seq);
        return rows.map(toStoredEvent);
      },
      async last(conversationId) {
        const [row] = await tx
          .select()
          .from(schema.conversationEvents)
          .where(eq(schema.conversationEvents.conversationId, conversationId))
          .orderBy(sql`${schema.conversationEvents.seq} desc`)
          .limit(1);
        return row === undefined ? null : toStoredEvent(row);
      },
    },

    jobs: {
      async enqueue(job, payload, options) {
        // Validated here too: a job is a boundary (CLAUDE.md rule 6), and a bad payload must fail the command.
        const parsed: unknown = JOB_PAYLOADS[job].parse(payload);
        await tx.execute(
          sql`select public.enqueue_job(
            task => ${job},
            payload => ${JSON.stringify(parsed)}::jsonb,
            queue_name => ${options.queueName ?? null},
            run_at => ${options.runAt?.toISOString() ?? null}::timestamptz,
            max_attempts => ${options.maxAttempts ?? JOB_MAX_ATTEMPTS[job]}::int,
            job_key => ${options.jobKey ?? null},
            job_key_mode => ${options.jobKeyMode ?? 'replace'}
          )`,
        );
      },
    },

    switches: {
      async lockCreator() {
        await tx.execute(
          sql`select pg_advisory_xact_lock(hashtextextended(${`agent_mode:${creatorId}`}, 0))`,
        );
        const rows = await tx.execute<{ found: boolean }>(
          sql`select exists (select 1 from creators where id = ${creatorId}) as found`,
        );
        return rows.rows[0]?.found === true;
      },
      async archived() {
        const [creator] = await tx
          .select({ archivedAt: schema.creators.archivedAt })
          .from(schema.creators)
          .where(eq(schema.creators.id, creatorId));
        return creator !== undefined && creator.archivedAt !== null;
      },
      async isOn() {
        const rows = await tx.execute(sql`
          select distinct on (scope) scope, (active and (active_until is null or active_until > now())) as active,
                 case when active and active_until > now() then active_until end as until
          from kill_switches
          where scope = 'global' or (scope = 'creator' and scope_id = ${creatorId})
          order by scope, set_at desc`);
        const switches = SwitchStateRowsSchema.parse(rows.rows);
        const on = (scope: string) => switches.some((row) => row.scope === scope && row.active);
        const creatorUntil = switches.find((row) => row.scope === 'creator')?.until ?? null;
        return { global: on('global'), creator: on('creator'), creatorUntil };
      },
      async setCreator(entry) {
        await tx.insert(schema.killSwitches).values({
          id: newId(KillSwitchIdSchema),
          scope: 'creator',
          scopeId: creatorId,
          creatorId,
          active: entry.active,
          activeUntil: entry.until ?? null,
          reason: entry.reason,
          setBy: entry.setBy,
          setAt: sql`clock_timestamp()`,
        });
      },
    },

    automatic: {
      async personaActive() {
        const [row] = await tx
          .select({ id: schema.personaVersions.id })
          .from(schema.personaVersions)
          .where(
            and(eq(schema.personaVersions.creatorId, creatorId), eq(schema.personaVersions.isActive, true)),
          );
        return row !== undefined;
      },
      async decided(voice) {
        // Approved as is: neither edited nor rejected, and sent with the bubbles it was written with (ADR 0019).
        const rows = await tx.execute<{ as_is: boolean }>(sql`
          select (status not in ('rejected', 'edited') and final_bubbles is null) as as_is
          from drafts
          where decided_at is not null
            and status in ('approved', 'edited', 'rejected', 'sent', 'failed')
            and prompt_hashes->>'voicePrompt' = ${voice.voicePrompt}
            and prompt_hashes->>'voiceModel' = ${voice.voiceModel}
            and persona_version_id is not distinct from ${activePersona}
          order by decided_at desc, id desc limit ${LIVE_WINDOW}`);
        return rows.rows.map((row) => ({ asIs: row.as_is }));
      },
      async latestBlindTest(voice) {
        const [row] = await tx
          .select({ ratePerMille: schema.blindTests.ratePerMille })
          .from(schema.blindTests)
          .where(
            and(
              eq(schema.blindTests.voicePrompt, voice.voicePrompt),
              eq(schema.blindTests.voiceModel, voice.voiceModel),
              sql`${schema.blindTests.personaVersionId} is not distinct from ${activePersona}`,
            ),
          )
          .orderBy(sql`${schema.blindTests.recordedAt} desc`)
          .limit(1);
        return row?.ratePerMille ?? null;
      },
      async recordBlindTest(entry) {
        const [row] = await tx
          .insert(schema.blindTests)
          .values({
            id: newId(BlindTestIdSchema),
            creatorId,
            voicePrompt: entry.voice.voicePrompt,
            voiceModel: entry.voice.voiceModel,
            personaVersionId: activePersona,
            ratePerMille: entry.ratePerMille,
            recordedBy: entry.recordedBy,
            recordedAt: sql`clock_timestamp()`,
          })
          .returning({ recordedAt: schema.blindTests.recordedAt });
        if (row === undefined) throw new Error('blind test insert returned no row');
        return row.recordedAt;
      },
    },

    audit: {
      async record(entry) {
        await tx.insert(schema.auditLog).values({
          id: newId(AuditEntryIdSchema),
          userId: entry.userId,
          action: entry.action,
          entity: entry.entity ?? 'conversation',
          entityId: entry.entityId,
          details: entry.details ?? {},
        });
      },
    },

    gate: {
      async blockedReason(conversation) {
        // Archived, she speaks no more (ADR 0071 § 2): a rule of the code, before any switch.
        const [creator] = await tx
          .select({ archivedAt: schema.creators.archivedAt })
          .from(schema.creators)
          .where(eq(schema.creators.id, conversation.creatorId));
        if (creator !== undefined && creator.archivedAt !== null) return 'creator_archived';
        // The latest switch of each scope decides; a global one has no creator and stays visible (RLS).
        const switches = await tx.execute<{ active: boolean }>(sql`
          select distinct on (scope, scope_id) (active and (active_until is null or active_until > now())) as active
          from kill_switches
          where scope = 'global'
             or (scope = 'creator' and scope_id = ${conversation.creatorId})
             or (scope = 'conversation' and scope_id = ${conversation.id})
          order by scope, scope_id, set_at desc`);
        if (switches.rows.some((row) => row.active)) return 'kill_switch';
        if ((await presenceOf(tx, conversation.fanId))?.blocked === true) return 'fan_blocked';
        const [account] = await tx
          .select({ sessionState: schema.platformAccounts.sessionState })
          .from(schema.platformAccounts)
          .where(eq(schema.platformAccounts.id, conversation.platformAccountId));
        return account?.sessionState === 'expired' ? 'session_expired' : null;
      },
      async lastVisit(conversation) {
        const presence = await presenceOf(tx, conversation.fanId);
        return presence?.lastOnlineAt == null
          ? null
          : { lastOnlineAt: presence.lastOnlineAt, readAt: presence.readAt };
      },
      isReadByKey,
      async canSendByKey(conversation, now) {
        if (!keySends || !(await isReadByKey(conversation, now))) return false;
        const [account] = await tx
          .select({ until: schema.platformAccounts.keySendsUntil })
          .from(schema.platformAccounts)
          .where(eq(schema.platformAccounts.id, conversation.platformAccountId));
        return account?.until != null && account.until > now;
      },
      async fanFlags(conversation) {
        const [fan] = await tx
          .select({ flags: schema.fans.flags })
          .from(schema.fans)
          .where(eq(schema.fans.id, conversation.fanId));
        if (fan === undefined) return null;
        const parsed = FanFlagsSchema.safeParse(fan.flags ?? {});
        return parsed.success ? parsed.data : null;
      },
    },

    scriptRuns: bindScriptRuns(tx, creatorId),
  };
}

/**
 * The custom-orders module's store (ADR 0159 § A.2, `CustomOrdersModule.orders`), matched by shape: it works in the
 * turn's own transaction, under her tenant.
 */
export interface CustomOrderStorePort {
  openFor(
    tx: DbTransaction,
    who: { readonly creatorId: CreatorId; readonly fanId: FanId },
  ): Promise<OpenCustomOrder | null>;
  record(
    tx: DbTransaction,
    record: {
      readonly creatorId: CreatorId;
      readonly fanId: FanId;
      readonly inboundMessageId: string;
      readonly turn: KeptCustomOrderTurn;
      readonly at: Date;
    },
  ): Promise<void>;
  /**
   * His cams paid and still to give, for the copilot panel; the agent's turn gets their hours alone (`paidCams`).
   * Without it, none.
   */
  readonly paidCamsFor?: (
    tx: DbTransaction,
    who: { readonly creatorId: CreatorId; readonly fanId: FanId },
  ) => Promise<
    readonly {
      readonly startsAt: Date | null;
      readonly endsAt: Date | null;
      readonly camKind: 'talk' | 'dressed' | 'sexual' | null;
      readonly instagram: string | null;
    }[]
  >;
}

/** His custom order in this transaction, bound to her tenant. */
const bindCustomOrders = (
  store: CustomOrderStorePort,
  tx: DbTransaction,
  creatorId: CreatorId,
): NonNullable<Transaction['customOrders']> => ({
  open: (fanId) => store.openFor(tx, { creatorId, fanId }),
  // The kind and the Instagram pseudo stay here: people's, never the AI's.
  paidCams: async (fanId) =>
    ((await store.paidCamsFor?.(tx, { creatorId, fanId })) ?? []).map(({ startsAt, endsAt, camKind }) => ({
      startsAt,
      endsAt,
      voiceOnly: camKind === null,
    })),
  record: (entry) => store.record(tx, { creatorId, ...entry }),
});

export function createDrizzleUnitOfWork(
  db: Database,
  options: { readonly customOrders?: CustomOrderStorePort; readonly keySends?: boolean } = {},
): UnitOfWork {
  const { customOrders, keySends = false } = options;
  return {
    inTenant: (creatorId, work) =>
      withTenant(db, creatorId, (tx) =>
        work(
          customOrders === undefined
            ? bind(tx, creatorId, keySends)
            : {
                ...bind(tx, creatorId, keySends),
                customOrders: bindCustomOrders(customOrders, tx, creatorId),
              },
        ),
      ),
  };
}
