import {
  ConversationIdSchema,
  ConversationStateSchema,
  CreatorSettingsSchema,
  DraftIdSchema,
  FanFlagsSchema,
  FanIdSchema,
  type BankedObjectionKind,
  type CopilotStepMedia,
  type FanFlags,
} from '@impera/contracts';
import {
  and,
  eq,
  inArray,
  schema,
  shownState,
  sql,
  withTenant,
  type Database,
  type Transaction as DbTransaction,
} from '@impera/db';

import type { CopilotLive } from '../../domain/copilot-assist';
import type { CopilotReader } from '../../domain/ports';

import { presenceOf } from './fan-presence';
import { fanStanding } from './fan-standing';
import { openedLately, writeOpening } from './openings';
import { readCopilotTrace, readDraftTranslation, toStoredEvent } from './rows';
import type { CustomOrderStorePort } from './unit-of-work';

/** A fan's message waits for the agent: queued, or being written. */
const WRITING_STATES = new Set(['pending', 'drafting']);

/** Her switch; a stored setting that does not read leaves the default (the card on). */
function switchesOf(settings: unknown) {
  const parsed = CreatorSettingsSchema.safeParse(settings);
  return (parsed.success ? parsed.data : CreatorSettingsSchema.parse({})).copilot;
}

/** His limits as stored; `null` when they do not read, and the panel cuts the sale (fail closed). */
async function flagsOf(tx: DbTransaction, fanId: string): Promise<FanFlags | null> {
  const [fan] = await tx
    .select({ flags: schema.fans.flags })
    .from(schema.fans)
    .where(eq(schema.fans.id, fanId));
  if (fan === undefined) return null;
  const parsed = FanFlagsSchema.safeParse(fan.flags ?? {});
  return parsed.success ? parsed.data : null;
}

/** What the journal says now (ADR 0141 § 3-4): objections answered, a custom order open, a follow-up due. */
async function journalOf(
  tx: DbTransaction,
  conversationId: string,
  times: { readonly lastInboundAt: Date | null; readonly lastOutboundAt: Date | null; readonly now: Date },
) {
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
          'follow_up_scheduled',
          'follow_up_cancelled',
        ]),
      ),
    )
    .orderBy(schema.conversationEvents.seq);
  let customOrderOpen = false;
  const usedObjections: BankedObjectionKind[] = [];
  let followUp: { readonly runAt: Date; readonly at: Date } | null = null;
  for (const { body, at } of rows.map(toStoredEvent)) {
    if (body.type === 'custom_order_opened') customOrderOpen = true;
    // A human took the conversation: what was open is theirs (as `salesState` reads it).
    if (body.type === 'takeover_started') customOrderOpen = false;
    if (body.type === 'objection_reply_used') usedObjections.push(body.payload.objection);
    if (body.type === 'follow_up_scheduled')
      followUp = body.payload.runAt === undefined ? null : { runAt: new Date(body.payload.runAt), at };
    if (body.type === 'follow_up_cancelled') followUp = null;
  }
  // Due: its time has come, he has not written since, and nothing of hers left after it.
  const followUpDue =
    followUp !== null &&
    followUp.runAt <= times.now &&
    (times.lastInboundAt === null || times.lastInboundAt <= followUp.at) &&
    (times.lastOutboundAt === null || times.lastOutboundAt < followUp.runAt);
  return { customOrderOpen, usedObjections, followUpDue };
}

/** A label of hers as the panel takes it: trimmed, cut to its length, `null` when empty. */
function labelOf(text: string | null): string | null {
  const trimmed = text?.trim() ?? '';
  return trimmed === '' ? null : trimmed.slice(0, 120);
}

/**
 * The media her step sells (carte « À joindre dans Reveal », fil Extension 06/12), from the references the trace kept
 * (Sécurité 10/12/2026, choice A): joined now to her vault, under her tenant, for the folder, the label and the length.
 * One media gives its own; several are a bundle, named by the first one's folder. `undefined` when the trace names none,
 * or a media is no longer in her vault: the card then shows nothing.
 */
async function stepMediaOf(
  tx: DbTransaction,
  platformAccountId: string,
  refs: readonly string[],
): Promise<CopilotStepMedia | undefined> {
  const [first] = refs;
  if (first === undefined) return undefined;
  const rows = await tx
    .select({
      ref: schema.mediaPlatformRefs.platformMediaId,
      kind: schema.mediaPlatformRefs.kind,
      folder: schema.mediaPlatformRefs.folderName,
      description: schema.mediaPlatformRefs.platformDescription,
      durationSeconds: schema.mediaPlatformRefs.durationSeconds,
    })
    .from(schema.mediaPlatformRefs)
    .where(
      and(
        eq(schema.mediaPlatformRefs.platformAccountId, platformAccountId),
        inArray(schema.mediaPlatformRefs.platformMediaId, [...refs]),
      ),
    );
  const byRef = new Map(rows.map((row) => [row.ref, row]));
  if (refs.some((ref) => !byRef.has(ref))) return undefined;
  const vault = byRef.get(first);
  if (vault === undefined) return undefined;
  const folder = labelOf(vault.folder);
  if (refs.length > 1) return { folder, description: null, durationSeconds: null, kind: 'bundle' };
  const video = vault.kind === 'video';
  return {
    folder,
    description: labelOf(vault.description),
    durationSeconds: video ? vault.durationSeconds : null,
    kind: video ? 'video' : 'photo',
  };
}

/** The copilot panel's read (ADR 0086), in one tenant transaction: RLS scopes every statement to the creator. */
export function createDrizzleCopilotReader(
  db: Database,
  now: () => Date = () => new Date(),
  paidCams?: NonNullable<CustomOrderStorePort['paidCamsFor']>,
): CopilotReader {
  return {
    read: (creatorId, { platform, platformConversationId }, trace) =>
      withTenant(db, creatorId, async (tx) => {
        const [conversation] = await tx
          .select({
            id: schema.conversations.id,
            fanId: schema.conversations.fanId,
            platformAccountId: schema.conversations.platformAccountId,
            state: shownState(sql`${schema.conversations.state}`, sql`${schema.conversations.fanId}`),
            careSince: schema.conversations.careSince,
            careClosedAt: schema.conversations.careClosedAt,
            lastInboundAt: schema.conversations.lastInboundAt,
            lastOutboundAt: schema.conversations.lastOutboundAt,
          })
          .from(schema.conversations)
          .innerJoin(
            schema.platformAccounts,
            eq(schema.platformAccounts.id, schema.conversations.platformAccountId),
          )
          .where(
            and(
              eq(schema.conversations.platformConversationId, platformConversationId),
              eq(schema.platformAccounts.platform, platform),
            ),
          )
          .limit(1);
        if (conversation === undefined) return null;
        const id = ConversationIdSchema.parse(conversation.id);
        if (trace !== undefined && !(await openedLately(tx, trace.userId, id)))
          await writeOpening(tx, { ...trace, id, creatorId, by: 'chatter', via: 'copilot' });
        const [creator] = await tx
          .select({ settings: schema.creators.settings })
          .from(schema.creators)
          .where(eq(schema.creators.id, creatorId));
        const [draft] = await tx
          .select({
            id: schema.drafts.id,
            bubbles: schema.drafts.bubbles,
            createdAt: schema.drafts.createdAt,
            placedAt: schema.drafts.placedAt,
            policyTrace: schema.drafts.policyTrace,
          })
          .from(schema.drafts)
          .where(
            and(
              eq(schema.drafts.conversationId, id),
              eq(schema.drafts.status, 'pending'),
              sql`cardinality(${schema.drafts.bubbles}) > 0`,
            ),
          )
          .orderBy(sql`${schema.drafts.createdAt} desc, ${schema.drafts.id} desc`)
          .limit(1);
        // Without a draft waiting, where the sale stood at his latest draft that has a trace (ADR 0141 § 3).
        const [traced] =
          draft === undefined
            ? await tx
                .select({ policyTrace: schema.drafts.policyTrace })
                .from(schema.drafts)
                .where(
                  and(eq(schema.drafts.conversationId, id), sql`${schema.drafts.policyTrace} ? 'copilot'`),
                )
                .orderBy(sql`${schema.drafts.createdAt} desc, ${schema.drafts.id} desc`)
                .limit(1)
            : [draft];
        const state = ConversationStateSchema.parse(conversation.state);
        const at = now();
        const copilotTrace = readCopilotTrace(traced?.policyTrace);
        const next = copilotTrace?.sale?.nextStep ?? null;
        const nextStepMedia =
          next?.mediaRefs === undefined
            ? undefined
            : await stepMediaOf(tx, conversation.platformAccountId, next.mediaRefs);
        const live: CopilotLive = {
          trace: copilotTrace,
          ...(nextStepMedia !== undefined && { nextStepMedia }),
          flags: await flagsOf(tx, conversation.fanId),
          blocked: (await presenceOf(tx, conversation.fanId))?.blocked === true,
          careSince: conversation.careSince,
          careClosedAt: conversation.careClosedAt,
          held: state === 'human',
          ...(await journalOf(tx, id, { ...conversation, now: at })),
        };
        const fanId = FanIdSchema.parse(conversation.fanId);
        return {
          conversationId: id,
          fanId,
          standing: await fanStanding(tx, creatorId, fanId, at),
          // His paid cams, read in her tenant by the orders' module: for the chatter, never for the AI (ADR 0159 § 5).
          cams: (paidCams === undefined ? [] : await paidCams(tx, { creatorId, fanId })).map((cam) => ({
            startsAt: cam.startsAt?.toISOString() ?? null,
            endsAt: cam.endsAt?.toISOString() ?? null,
            camKind: cam.camKind,
            instagram: cam.instagram,
          })),
          writing: WRITING_STATES.has(state),
          switches: switchesOf(creator?.settings),
          draft:
            draft === undefined
              ? null
              : {
                  id: DraftIdSchema.parse(draft.id),
                  bubbles: draft.bubbles,
                  createdAt: draft.createdAt,
                  placedAt: draft.placedAt,
                  translation: readDraftTranslation(draft.policyTrace),
                },
          live,
        };
      }),
  };
}
