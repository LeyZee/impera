import {
  ConnectorConfigSchema,
  ageMutedOf,
  type AgeState,
  ConversationHolderSchema,
  ConversationIdSchema,
  ConversationModeSchema,
  ConversationStateSchema,
  CurrencySchema,
  FAN_NEW_DAYS,
  FanFlagsSchema,
  DESIRE_POINTS_MAX,
  desireBandOf,
  desireNow,
  DraftIdSchema,
  DraftStatusSchema,
  ExternalMediaSchema,
  FanIdSchema,
  GuardCodeSchema,
  LAST_MESSAGE_MAX,
  MediaAssetIdSchema,
  MessageAuthorSchema,
  MessageDirectionSchema,
  MessageIdSchema,
  MessageWithdrawalSchema,
  PlatformSchema,
  type CreatorId,
  type MessageView,
  type MessageWithdrawal,
  type ConversationDesire,
  type ConversationId,
  type ConversationDetail,
  type ConversationSummary,
  type DraftScriptStepView,
  type DraftView,
  type LastMessage,
  type MessageMediaView,
  type ConversationState,
  type UserId,
} from '@impera/contracts';
import {
  and,
  eq,
  inArray,
  schema,
  SNAPSHOT_READ,
  sql,
  withTenant,
  type Database,
  type Transaction,
} from '@impera/db';
import { z } from 'zod';

import { blockedSql, touchedOnlySql } from '../../../fans';
import type {
  Clock,
  ConversationReader,
  DraftScriptStep,
  MediaDescriptions,
  PageRequest,
} from '../../domain/ports';
import type { ToTalkCandidate } from '../../domain/to-talk';

import { presenceOf } from './fan-presence';
import { fanStandings, paidTables, spentOf, tiersAndRate } from './fan-standing';
import { heldBy, holderFor } from './holds';
import { openedLately, writeOpening } from './openings';
import { cursorInstant, decodeCursor, decodeSeqCursor, encodeCursor, toDraft, toStoredEvent } from './rows';
import { lastSendUnsure } from './withdrawn';

const SwitchRowsSchema = z.array(z.object({ active: z.boolean() }));

/** How far back « À qui parler » reads: a whale quiet two months is still worth a word. */
const TO_TALK_LOOKBACK_DAYS = 60;
/** A bound on the rows read, the most recent first: the groups keep five each. */
const TO_TALK_ROWS_MAX = 2000;
const when = z
  .union([z.string(), z.date()])
  .nullable()
  .transform((value) => (value === null ? null : value instanceof Date ? value : new Date(value)));
const ToTalkRowsSchema = z.array(
  z.object({
    conversation_id: z.string(),
    platform_conversation_id: z.string(),
    draft_ready: z.boolean(),
    fan_id: z.string(),
    display_name: z.string(),
    blocked: z.boolean(),
    first_seen_at: when.pipe(z.date()),
    flags: z.unknown(),
    last_inbound_at: when,
    last_outbound_at: when,
    eur_minor: z.coerce.number().int(),
    usd_minor: z.coerce.number().int(),
    last_purchase_at: when,
    held_by: z.string().nullable(),
    in_silence: z.boolean(),
  }),
);

const OPEN_DRAFT_STATUSES = ['pending', 'approved', 'edited'];
/** The states where the agent answers him again after a failed send; once a human holds it or it rests, it is theirs. */
const AGENT_ANSWERING: readonly ConversationState[] = ['pending', 'drafting', 'awaiting_approval', 'sending'];

/** One more row than asked tells whether a next page exists. */
function paged<T>(rows: readonly T[], page: PageRequest, cursorOf: (last: T) => string) {
  const items = rows.slice(0, page.limit);
  const last = items.at(-1);
  return { items, nextCursor: rows.length > page.limit && last !== undefined ? cursorOf(last) : null };
}

/**
 * The purchase floor of the cooling: 20 once he bought in the last seven days, read from `sales` once P6-01 exists;
 * 0 until then, as for the engine.
 */
const DESIRE_FLOOR = 0;

/** The stored score cooled to `now`, and the band of that cooled score (never the stored band). */
function desireAt(score: number | null, at: Date | null, now: Date): ConversationDesire | null {
  if (score === null || at === null) return null;
  const cooled = desireNow({ score, at }, now, DESIRE_FLOOR);
  return { score: cooled, band: desireBandOf(cooled) };
}

/** The latest of his messages, on the platform's clock; `null` before his first. */
const lastInboundOnPlatform = sql`(select max(${schema.messages.platformCreatedAt}) from ${schema.messages}
  where ${schema.messages.conversationId} = ${schema.conversations.id} and ${schema.messages.direction} = 'inbound')`.mapWith(
  // As the column's own decoder does: the driver hands a timestamptz back as text.
  (value: string | Date | null): Date | null =>
    value === null ? null : value instanceof Date ? value : new Date(value),
);

const LastMessageRowsSchema = z.array(
  z.object({
    conversation_id: ConversationIdSchema,
    direction: MessageDirectionSchema,
    text: z.string(),
    platform_media: z.array(ExternalMediaSchema),
  }),
);

/** The latest message of each conversation, its first words only. */
async function lastMessages(
  tx: Transaction,
  ids: readonly ConversationId[],
): Promise<ReadonlyMap<ConversationId, LastMessage>> {
  if (ids.length === 0) return new Map();
  const result = await tx.execute(sql`
    select c.id as conversation_id, m.direction, left(m.text, ${LAST_MESSAGE_MAX}) as text, m.platform_media
      from conversations c
      cross join lateral (
        select direction, text, platform_media from messages
         where conversation_id = c.id and withdrawal is distinct from 'withdrawn'
         order by platform_created_at desc, id desc limit 1) m
     where ${inArray(sql`c.id`, [...ids])}`);
  return new Map(
    LastMessageRowsSchema.parse(result.rows).map((row) => [
      row.conversation_id,
      {
        from: row.direction === 'inbound' ? 'fan' : 'us',
        text: row.text,
        media: row.platform_media[0]?.kind ?? null,
      },
    ]),
  );
}

/** A summary with all of his standing; what a list keeps of it for a chatter is `ConversationReads.list`'s. */
type WholeSummary = ConversationSummary & Pick<ConversationDetail, 'standing'>;

async function summaries(
  tx: Transaction,
  creatorId: CreatorId,
  where: ReturnType<typeof and>,
  limit: number,
  now: Date,
  readerId: UserId,
): Promise<{ summary: WholeSummary; cursorAt: string }[]> {
  const rows = await tx
    .select({
      id: schema.conversations.id,
      fanId: schema.conversations.fanId,
      fanDisplayName: schema.fans.displayName,
      state: schema.conversations.state,
      mode: schema.conversations.mode,
      // When he wrote, on the platform's clock: `conversations.last_inbound_at` is when Impera read it, which a capture
      // reading back his history puts hours late. The column keeps its own use, the order of arrival (message-flow.md).
      lastInboundAt: lastInboundOnPlatform,
      lastOutboundAt: schema.conversations.lastOutboundAt,
      unreadCount: schema.conversations.unreadCount,
      updatedAt: schema.conversations.updatedAt,
      desireScore: schema.conversations.desireScore,
      desireAt: schema.conversations.desireAt,
      careSince: schema.conversations.careSince,
      fanFlags: schema.fans.flags,
      touched: sql<boolean>`${touchedOnlySql({
        conversationId: sql`${schema.conversations.id}`,
        state: sql`${schema.conversations.state}`,
        flags: sql`${schema.fans.flags}`,
      })} and not ${blockedSql(sql`${schema.fans.id}`)}`,
      blocked: sql<boolean>`${blockedSql(sql`${schema.fans.id}`)}`,
      isSendUnsure: sql<boolean>`${schema.conversations.state} = 'error' and ${lastSendUnsure(sql`${schema.conversations.id}`)}`,
      heldBy: sql<string | null>`${holderFor(sql`${readerId}`)}`,
      cursorAt: cursorInstant(schema.conversations.updatedAt),
    })
    .from(schema.conversations)
    .innerJoin(schema.fans, eq(schema.fans.id, schema.conversations.fanId))
    .where(where)
    .orderBy(sql`${schema.conversations.updatedAt} desc, ${schema.conversations.id} desc`)
    .limit(limit);
  const standings = await fanStandings(
    tx,
    creatorId,
    rows.map((row) => FanIdSchema.parse(row.fanId)),
    now,
  );
  // Nothing of a fan whose age is in doubt is repeated outside his conversation.
  const latest = await lastMessages(
    tx,
    rows.filter((row) => ageStateOf(row.fanFlags) === null).map((row) => ConversationIdSchema.parse(row.id)),
  );
  return rows.map((row) => ({
    cursorAt: row.cursorAt,
    summary: {
      id: ConversationIdSchema.parse(row.id),
      fanId: FanIdSchema.parse(row.fanId),
      fanDisplayName: row.fanDisplayName,
      state: ConversationStateSchema.parse(row.state),
      mode: ConversationModeSchema.parse(row.mode),
      lastInboundAt: row.lastInboundAt?.toISOString() ?? null,
      lastOutboundAt: row.lastOutboundAt?.toISOString() ?? null,
      unreadCount: row.unreadCount,
      updatedAt: row.updatedAt.toISOString(),
      desire: desireAt(row.desireScore, row.desireAt, now),
      heldBy: ConversationHolderSchema.nullable().parse(row.heldBy),
      careSince: row.careSince?.toISOString() ?? null,
      ageMuted: ageMutedOf(row.fanFlags),
      ageState: ageStateOf(row.fanFlags),
      standing: standings.get(FanIdSchema.parse(row.fanId)) ?? null,
      lastMessage: latest.get(ConversationIdSchema.parse(row.id)) ?? null,
      touched: row.touched,
      blocked: row.blocked,
      isSendUnsure: row.isSendUnsure,
    },
  }));
}

/**
 * Where his age stands for his line and the reader's badge (Design, 04/12): unreadable flags read as a doubt, as they
 * mute him (fail closed); a strong suspicion or a decided report as disputed; a report made as reported.
 */
function ageStateOf(flags: unknown): AgeState | null {
  const read = FanFlagsSchema.safeParse(flags);
  if (!read.success) return 'doubt';
  const { ageDisputed, minorReport } = read.data;
  if (minorReport?.reportedAt !== undefined) return 'reported';
  if (minorReport !== undefined || ageDisputed?.strong === true) return 'disputed';
  return ageDisputed === undefined ? null : 'doubt';
}

/** What `guard_trace` keeps of a first answer set aside (IA-08): its codes still known, nothing else. */
const RetriedTraceSchema = z.object({ retried: z.array(z.unknown()) });

/** The guards that set aside a first answer to this draft (IA-08); none for a trace without them or unreadable. */
export function retriedOf(guardTrace: unknown): DraftView['retried'] {
  const trace = RetriedTraceSchema.safeParse(guardTrace);
  if (!trace.success) return [];
  return trace.data.retried.flatMap((code) => {
    const known = GuardCodeSchema.safeParse(code);
    return known.success ? [known.data] : [];
  });
}

type DraftRow = typeof schema.drafts.$inferSelect;

/** A script and one of its steps as the platform names them, by the refs a draft keeps. */
interface StepNames {
  readonly scriptName: string;
  readonly stepName: string | null;
}

export const stepKey = (scriptRef: string, stepRef: string): string => JSON.stringify([scriptRef, stepRef]);

/**
 * The names of the steps these drafts send (recette REV-03), from the catalogue read on the conversation's account. A
 * script no longer there is simply not found: the view says the step without its names.
 */
async function stepNamesOf(
  tx: Transaction,
  conversationId: ConversationId,
  drafts: readonly DraftRow[],
): Promise<ReadonlyMap<string, StepNames>> {
  const steps = drafts.flatMap((draft) => {
    const step = toDraft(draft).scriptStep;
    return step === null ? [] : [step];
  });
  if (steps.length === 0) return new Map();
  const rows = await tx
    .select({
      scriptRef: schema.platformScripts.platformScriptRef,
      scriptName: schema.platformScripts.name,
      stepRef: schema.platformScriptSteps.platformStepRef,
      stepName: schema.platformScriptSteps.name,
    })
    .from(schema.platformScripts)
    .leftJoin(
      schema.platformScriptSteps,
      eq(schema.platformScriptSteps.platformScriptId, schema.platformScripts.id),
    )
    .where(
      and(
        sql`${schema.platformScripts.platformAccountId} = (select ${schema.conversations.platformAccountId} from ${schema.conversations} where ${schema.conversations.id} = ${conversationId})`,
        inArray(
          schema.platformScripts.platformScriptRef,
          steps.map((step) => step.scriptRef),
        ),
      ),
    );
  const names = new Map<string, StepNames>();
  for (const step of steps) {
    const script = rows.find((row) => row.scriptRef === step.scriptRef);
    if (script === undefined) continue;
    const named = rows.find((row) => row.scriptRef === step.scriptRef && row.stepRef === step.stepRef);
    names.set(stepKey(step.scriptRef, step.stepRef), {
      scriptName: script.scriptName,
      stepName: named?.stepName ?? null,
    });
  }
  return names;
}

/** The step of her script a draft sends, as the person approving reads it (recette REV-03). */
export function scriptStepView(
  step: DraftScriptStep | null,
  names: ReadonlyMap<string, StepNames>,
): DraftScriptStepView | null {
  if (step === null) return null;
  const named = names.get(stepKey(step.scriptRef, step.stepRef));
  return {
    scriptName: named?.scriptName ?? null,
    stepIndex: step.stepIndex,
    stepName: named?.stepName ?? null,
    priceMinor: step.priceMinor,
    // Reveal sells in euros (ADR 0098 § 5), as the send job prices the step.
    currency: 'EUR',
    hasMedia: step.hasMedia,
  };
}

function draftView(draft: DraftRow, names: ReadonlyMap<string, StepNames>): DraftView {
  return {
    id: DraftIdSchema.parse(draft.id),
    status: DraftStatusSchema.parse(draft.status),
    bubbles: draft.bubbles,
    finalBubbles: draft.finalBubbles,
    createdAt: draft.createdAt.toISOString(),
    retried: retriedOf(draft.guardTrace),
    scriptStep: scriptStepView(toDraft(draft).scriptStep, names),
  };
}

/** When the send of this draft failed for good, and whether nobody can tell if it left. */
async function failedSendOf(tx: Transaction, draft: DraftRow): Promise<ConversationDetail['failedSend']> {
  const [last] = await tx
    .select({
      at: schema.conversationEvents.createdAt,
      isUnsure: sql<boolean>`${lastSendUnsure(sql`${schema.conversationEvents.conversationId}`)}`,
    })
    .from(schema.conversationEvents)
    .where(
      and(
        eq(schema.conversationEvents.conversationId, draft.conversationId),
        eq(schema.conversationEvents.type, 'send_failed'),
        sql`${schema.conversationEvents.payload}->>'draftId' = ${draft.id}`,
      ),
    )
    .orderBy(sql`${schema.conversationEvents.seq} desc`)
    .limit(1);
  return last === undefined ? null : { at: last.at.toISOString(), isUnsure: last.isUnsure };
}

/** Whether the creator has this conversation (RLS: another creator's is not there). */
async function exists(tx: Transaction, id: ConversationId): Promise<boolean> {
  const [row] = await tx
    .select({ id: schema.conversations.id })
    .from(schema.conversations)
    .where(eq(schema.conversations.id, id));
  return row !== undefined;
}

/** Written by ingestion only, through the contract's schema: read back through it too (a column is a boundary). */
const PlatformMediaSchema = z.array(ExternalMediaSchema);

/**
 * A message's media for Suivi (SUIVI-26): kind and lock from the platform's list, the description from the media the
 * `media` module stored for it (`media_ids`, in the platform's order), only when both lists match one to one.
 */
export function mediaOf(
  platformMedia: unknown,
  mediaIds: readonly string[],
  descriptions: ReadonlyMap<string, string>,
): MessageMediaView[] {
  const listed = PlatformMediaSchema.parse(platformMedia);
  const paired = mediaIds.length === listed.length;
  return listed.map((media, index) => {
    const stored = paired ? mediaIds[index] : undefined;
    return {
      kind: media.kind,
      isLocked: media.isLocked,
      description: stored === undefined ? null : (descriptions.get(stored) ?? null),
    };
  });
}

/** The inbox's queries, in tenant transactions like everything else (RLS). */
export function createDrizzleConversationReader(
  db: Database,
  clock: Clock,
  mediaDescriptions: MediaDescriptions,
): ConversationReader {
  /** Who took each of these messages back, and when; nothing is read when none was. */
  const withdrawalsOf = async (
    creatorId: CreatorId,
    rows: readonly (typeof schema.messages.$inferSelect)[],
    readerId: UserId,
  ): Promise<ReadonlyMap<string, MessageWithdrawal>> => {
    const taken = rows.flatMap(({ id, withdrawal, withdrawnAt, withdrawnBy }) =>
      withdrawal === null || withdrawnAt === null || withdrawnBy === null
        ? []
        : [{ id, state: withdrawal, at: withdrawnAt, by: withdrawnBy }],
    );
    if (taken.length === 0) return new Map();
    const people = await withTenant(db, creatorId, (tx) =>
      tx
        .select({ id: schema.user.id, name: schema.user.name })
        .from(schema.user)
        .where(
          inArray(
            schema.user.id,
            taken.map(({ by }) => by),
          ),
        ),
    );
    return new Map(
      taken.map(({ id, state, at, by }) => [
        id,
        MessageWithdrawalSchema.parse({
          state,
          at: at.toISOString(),
          by: { name: people.find((one) => one.id === by)?.name ?? '', isYou: by === readerId },
        }),
      ]),
    );
  };

  /** Stored messages as the reader shows them, newest first, their media described by the `media` module. */
  const views = async (
    creatorId: CreatorId,
    rows: readonly (typeof schema.messages.$inferSelect)[],
    readerId: UserId,
  ): Promise<MessageView[]> => {
    // Outside the read: the `media` module reads its own table, in its own transaction.
    const stored = rows.flatMap((row) => row.mediaIds.map((m) => MediaAssetIdSchema.parse(m)));
    const descriptions =
      stored.length === 0 ? new Map<string, string>() : await mediaDescriptions.of(creatorId, stored);
    const withdrawals = await withdrawalsOf(creatorId, rows, readerId);
    return rows.map((row) => ({
      id: MessageIdSchema.parse(row.id),
      direction: MessageDirectionSchema.parse(row.direction),
      author: MessageAuthorSchema.parse(row.author),
      text: row.text,
      media: mediaOf(row.platformMedia, row.mediaIds, descriptions),
      priceMinor: row.priceMinor,
      currency: row.currency === null ? null : CurrencySchema.parse(row.currency),
      isPaid: row.isPaid,
      draftId: row.draftId === null ? null : DraftIdSchema.parse(row.draftId),
      platformCreatedAt: row.platformCreatedAt.toISOString(),
      touched: row.direction === 'inbound' && row.origin === 'hook',
      withdrawal: withdrawals.get(row.id) ?? null,
    }));
  };

  return {
    // The same latest-switch-per-scope rule as the send gate (unit-of-work `blockedReason`), without the conversation.
    sendingStopped: (creatorId) =>
      withTenant(db, creatorId, async (tx) => {
        const switches = await tx.execute(sql`
          select distinct on (scope, scope_id) (active and (active_until is null or active_until > now())) as active
          from kill_switches
          where scope = 'global' or (scope = 'creator' and scope_id = ${creatorId})
          order by scope, scope_id, set_at desc`);
        return SwitchRowsSchema.parse(switches.rows).some((row) => row.active);
      }),

    expiredSessions: (creatorId) =>
      withTenant(db, creatorId, async (tx) => {
        const rows = await tx
          .selectDistinct({ platform: schema.platformAccounts.platform })
          .from(schema.platformAccounts)
          .where(
            and(
              eq(schema.platformAccounts.creatorId, creatorId),
              eq(schema.platformAccounts.sessionState, 'expired'),
            ),
          );
        return rows.map((row) => PlatformSchema.parse(row.platform));
      }),

    list: (creatorId, page, { userId, heldOnly }) =>
      withTenant(db, creatorId, async (tx) => {
        const after = decodeCursor(page.cursor);
        const rows = await summaries(
          tx,
          creatorId,
          and(
            after === null
              ? undefined
              : sql`(${schema.conversations.updatedAt}, ${schema.conversations.id}) < (${after.at}::timestamptz, ${after.id}::uuid)`,
            heldOnly ? heldBy(sql`${userId}`) : undefined,
          ),
          page.limit + 1,
          clock.now(),
          userId,
        );
        const { items, nextCursor } = paged(rows, page, (last) =>
          encodeCursor(last.cursorAt, last.summary.id),
        );
        return { items: items.map((row) => row.summary), nextCursor };
      }),

    toTalkCandidates: (creatorId, { userId, heldOnly }) =>
      withTenant(db, creatorId, async (tx) => {
        const now = clock.now();
        // What he paid, as « Fans » reads it (ADR 0124): shared with the extension's panel.
        const result = await tx.execute(sql`
          with ${paidTables(creatorId)}
          select conversations.id as conversation_id, conversations.platform_conversation_id,
                 exists (select 1 from drafts d where d.conversation_id = conversations.id
                   and d.status = 'pending') as draft_ready,
                 conversations.fan_id, f.display_name, f.first_seen_at, f.flags,
                 ${blockedSql(sql`f.id`)} as blocked,
                 -- On the platform's clock as the list reads it; Impera's own time before a message is kept.
                 coalesce((select max(m.platform_created_at) from messages m
                   where m.conversation_id = conversations.id and m.direction = 'inbound'),
                   conversations.last_inbound_at) as last_inbound_at,
                 conversations.last_outbound_at,
                 coalesce(p.eur_minor, 0) as eur_minor, coalesce(p.usd_minor, 0) as usd_minor,
                 p.last_purchase_at,
                 ${holderFor(sql`${userId}`)} as held_by,
                 -- Her short silence holds after his latest message (Charles 23/12/2026).
                 exists (select 1 from conversation_events ss
                   where ss.conversation_id = conversations.id and ss.type = 'reply_deferred'
                     and ss.payload ->> 'reason' = 'short_silence'
                     and (ss.payload ->> 'until')::timestamptz > ${now.toISOString()}::timestamptz
                     and ss.created_at >= conversations.last_inbound_at) as in_silence
          from conversations
          join fans f on f.id = conversations.fan_id
          left join paid p on p.account = f.platform_account_id and p.fan = f.platform_fan_id
          where conversations.creator_id = ${creatorId}::uuid
            and (conversations.updated_at > ${now.toISOString()}::timestamptz - make_interval(days => ${TO_TALK_LOOKBACK_DAYS})
                 or f.first_seen_at > ${now.toISOString()}::timestamptz - make_interval(days => ${FAN_NEW_DAYS}))
            ${heldOnly ? sql`and ${heldBy(sql`${userId}`)}` : sql``}
          order by conversations.updated_at desc
          limit ${TO_TALK_ROWS_MAX}`);
        const { tiers, rateMicros } = await tiersAndRate(tx, creatorId);
        const candidates = ToTalkRowsSchema.parse(result.rows).map((row): ToTalkCandidate => {
          const flags = FanFlagsSchema.safeParse(row.flags);
          const f = flags.success ? flags.data : {};
          return {
            conversationId: ConversationIdSchema.parse(row.conversation_id),
            platformConversationId: row.platform_conversation_id,
            draftReady: row.draft_ready,
            fanId: FanIdSchema.parse(row.fan_id),
            fanDisplayName: row.display_name,
            fanSince: row.first_seen_at,
            lastInboundAt: row.last_inbound_at,
            lastOutboundAt: row.last_outbound_at,
            spentMinor: spentOf(row.eur_minor, row.usd_minor, rateMicros),
            lastPurchaseAt: row.last_purchase_at,
            heldByOther: row.held_by === 'other',
            // A flag that no longer reads holds him as a doubt would: never listed by mistake.
            ageDisputed: !flags.success || f.ageDisputed !== undefined,
            doNotContact: f.doNotContact === true,
            blocked: row.blocked,
            noFollowUp: f.salesFrozen !== undefined || f.fragile === true,
            inSilence: row.in_silence,
          };
        });
        return { candidates, tiers };
      }),

    isHeldBy: (creatorId, id, userId) =>
      withTenant(db, creatorId, async (tx) => {
        const [row] = await tx
          .select({ id: schema.conversations.id })
          .from(schema.conversations)
          .where(and(eq(schema.conversations.id, id), heldBy(sql`${userId}`)));
        return row !== undefined;
      }),

    holderOf: (creatorId, id, userId) =>
      withTenant(db, creatorId, async (tx) => {
        const [row] = await tx
          .select({ holder: sql<string | null>`${holderFor(sql`${userId}`)}` })
          .from(schema.conversations)
          .where(eq(schema.conversations.id, id));
        return row === undefined ? null : ConversationHolderSchema.nullable().parse(row.holder);
      }),

    isFanHeldBy: (creatorId, fanId, userId) =>
      withTenant(db, creatorId, async (tx) => {
        const [row] = await tx
          .select({ id: schema.conversations.id })
          .from(schema.conversations)
          .where(and(eq(schema.conversations.fanId, fanId), heldBy(sql`${userId}`)))
          .limit(1);
        return row !== undefined;
      }),

    traceOpening: (creatorId, id, { userId, ip, via }) =>
      withTenant(db, creatorId, async (tx) => {
        if (!(await exists(tx, id))) return false;
        if (!(await openedLately(tx, userId, id)))
          await writeOpening(tx, {
            userId,
            id,
            ip,
            creatorId,
            by: 'chatter',
            ...(via === undefined ? {} : { via }),
          });
        return true;
      }),

    traceFanOpening: (creatorId, fanId, { userId, ip, via }) =>
      withTenant(db, creatorId, async (tx) => {
        const rows = await tx
          .select({ id: schema.conversations.id })
          .from(schema.conversations)
          .where(eq(schema.conversations.fanId, fanId));
        for (const row of rows) {
          const id = ConversationIdSchema.parse(row.id);
          if (!(await openedLately(tx, userId, id)))
            await writeOpening(tx, { userId, id, ip, creatorId, by: 'chatter', via });
        }
      }),

    fanMessageTexts: (creatorId, fanId, messageIds) =>
      withTenant(db, creatorId, async (tx) => {
        if (messageIds.length === 0) return new Map<string, string>();
        const rows = await tx
          .select({ id: schema.messages.id, text: schema.messages.text })
          .from(schema.messages)
          .innerJoin(schema.conversations, eq(schema.conversations.id, schema.messages.conversationId))
          .where(
            and(
              eq(schema.conversations.fanId, fanId),
              eq(schema.messages.direction, 'inbound'),
              eq(schema.messages.author, 'fan'),
              inArray(schema.messages.id, [...messageIds]),
            ),
          );
        return new Map(rows.map((row) => [row.id, row.text]));
      }),

    // State and open drafts in one snapshot: read apart, a draft committed in between showed with the old state.
    get: (creatorId, id, userId) =>
      withTenant(
        db,
        creatorId,
        async (tx) => {
          const [found] = await summaries(
            tx,
            creatorId,
            eq(schema.conversations.id, id),
            1,
            clock.now(),
            userId,
          );
          if (found === undefined) return null;
          const { summary } = found;
          const drafts = await tx
            .select()
            .from(schema.drafts)
            .where(
              and(
                eq(schema.drafts.conversationId, id),
                sql`${schema.drafts.status} in ${OPEN_DRAFT_STATUSES}`,
              ),
            )
            .orderBy(schema.drafts.createdAt);
          // What did not leave: the latest draft whose send failed for good, while nothing left after it. A fan who
          // writes again takes the conversation out of `error` (recette CHAT-12), the failure stays in sight.
          const [failed] = await tx
            .select()
            .from(schema.drafts)
            .where(and(eq(schema.drafts.conversationId, id), eq(schema.drafts.status, 'failed')))
            .orderBy(sql`${schema.drafts.createdAt} desc`)
            .limit(1);
          // Its own bubbles that left before one failed (a partial send) are not « something after it ».
          const lastOut =
            failed === undefined || summary.state === 'error' || !AGENT_ANSWERING.includes(summary.state)
              ? null
              : ((
                  await tx
                    .select({
                      at: sql<
                        number | null
                      >`(extract(epoch from max(${schema.messages.platformCreatedAt})) * 1000)::float8`,
                    })
                    .from(schema.messages)
                    .where(
                      and(
                        eq(schema.messages.conversationId, id),
                        eq(schema.messages.direction, 'outbound'),
                        sql`${schema.messages.draftId} is distinct from ${failed.id}`,
                      ),
                    )
                )[0]?.at ?? null);
          const stillUnsent =
            failed !== undefined &&
            (summary.state === 'error' ||
              (AGENT_ANSWERING.includes(summary.state) &&
                (lastOut === null || failed.createdAt.getTime() > lastOut)));
          const names = await stepNamesOf(tx, id, stillUnsent ? [...drafts, failed] : drafts);
          // Her account's write guard: off, nothing leaves from Impera, a person copies the draft (L03-23).
          const [account] = await tx
            .select({
              config: schema.platformAccounts.connectorConfig,
              keySendsUntil: schema.platformAccounts.keySendsUntil,
              keyReadProvedAt: schema.platformAccounts.keyReadProvedAt,
            })
            .from(schema.platformAccounts)
            .innerJoin(
              schema.conversations,
              eq(schema.conversations.platformAccountId, schema.platformAccounts.id),
            )
            .where(eq(schema.conversations.id, id));
          const guard = ConnectorConfigSchema.safeParse(account?.config ?? {});
          const sendable = guard.success && guard.data.writes;
          return {
            ...summary,
            openDrafts: drafts.map((draft) => draftView(draft, names)),
            failedDraft: stillUnsent ? draftView(failed, names) : null,
            failedSend: stillUnsent ? await failedSendOf(tx, failed) : null,
            sendable,
            canWithdraw:
              sendable &&
              account?.keyReadProvedAt != null &&
              account.keySendsUntil !== null &&
              account.keySendsUntil > clock.now(),
            lastOnlineAt: (await presenceOf(tx, summary.fanId))?.lastOnlineAt?.toISOString() ?? null,
          };
        },
        SNAPSHOT_READ,
      ),

    messages: async (creatorId, id, page, userId) => {
      const read = await withTenant(db, creatorId, async (tx) => {
        if (!(await exists(tx, id))) return null;
        const after = decodeCursor(page.cursor);
        const rows = await tx
          .select({ row: schema.messages, cursorAt: cursorInstant(schema.messages.platformCreatedAt) })
          .from(schema.messages)
          .where(
            and(
              eq(schema.messages.conversationId, id),
              after === null
                ? undefined
                : sql`(${schema.messages.platformCreatedAt}, ${schema.messages.id}) < (${after.at}::timestamptz, ${after.id}::uuid)`,
            ),
          )
          .orderBy(sql`${schema.messages.platformCreatedAt} desc, ${schema.messages.id} desc`)
          .limit(page.limit + 1);
        return paged(rows, page, (last) => encodeCursor(last.cursorAt, last.row.id));
      });
      if (read === null) return null;
      return {
        items: await views(
          creatorId,
          read.items.map(({ row }) => row),
          userId,
        ),
        nextCursor: read.nextCursor,
      };
    },

    messagesAround: async (creatorId, id, at, span, userId) => {
      const rows = await withTenant(db, creatorId, async (tx) => {
        if (!(await exists(tx, id))) return null;
        const [before, after] = await Promise.all([
          tx
            .select()
            .from(schema.messages)
            .where(
              and(eq(schema.messages.conversationId, id), sql`${schema.messages.platformCreatedAt} <= ${at}`),
            )
            .orderBy(sql`${schema.messages.platformCreatedAt} desc, ${schema.messages.id} desc`)
            .limit(span + 1),
          tx
            .select()
            .from(schema.messages)
            .where(
              and(eq(schema.messages.conversationId, id), sql`${schema.messages.platformCreatedAt} > ${at}`),
            )
            .orderBy(sql`${schema.messages.platformCreatedAt} asc, ${schema.messages.id} asc`)
            .limit(span),
        ]);
        return [...after.reverse(), ...before];
      });
      return rows === null ? null : views(creatorId, rows, userId);
    },

    events: (creatorId, id, page) =>
      withTenant(db, creatorId, async (tx) => {
        if (!(await exists(tx, id))) return null;
        const before = decodeSeqCursor(page.cursor);
        const rows = await tx
          .select()
          .from(schema.conversationEvents)
          .where(
            and(
              eq(schema.conversationEvents.conversationId, id),
              before === null ? undefined : sql`${schema.conversationEvents.seq} < ${before}`,
            ),
          )
          .orderBy(sql`${schema.conversationEvents.seq} desc`)
          .limit(page.limit + 1);
        return paged(
          rows.map((row) => {
            const event = toStoredEvent(row);
            return { ...event.body, seq: event.seq, actor: event.actor, createdAt: event.at.toISOString() };
          }),
          page,
          (last) => String(last.seq),
        );
      }),

    desireCurve: (creatorId, id) =>
      withTenant(db, creatorId, async (tx) => {
        if (!(await exists(tx, id))) return null;
        const rows = await tx
          .select()
          .from(schema.conversationEvents)
          .where(
            and(
              eq(schema.conversationEvents.conversationId, id),
              eq(schema.conversationEvents.type, 'desire_scored'),
            ),
          )
          .orderBy(sql`${schema.conversationEvents.seq} desc`)
          .limit(DESIRE_POINTS_MAX);
        // `weightsVersion` stays in the journal: the screen reads the movement and its signals.
        return {
          points: rows.toReversed().flatMap((row) => {
            const event = toStoredEvent(row);
            if (event.body.type !== 'desire_scored') return [];
            const { before, score, signals } = event.body.payload;
            return [{ at: event.at.toISOString(), before, score, signals }];
          }),
        };
      }),
  };
}
