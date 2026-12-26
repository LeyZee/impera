import {
  AGENT_PAUSE_MAX_MS,
  FAN_MEMORY,
  BLIND_TEST_TARGET,
  ConversationIdSchema,
  DomainError,
  cardReadRunAt,
  checkAgeJobKey,
  jobKeyFor,
  MessageIdSchema,
  newId,
  pauseEndJobKey,
  queueNameFor,
  settlePlacedJobKey,
  resumeRunAt,
  type AgentMode,
  type AutomaticGate,
  type BlindTestResult,
  type LiveRateReading,
  type ConversationId,
  type ConversationMode,
  type ConversationState,
  type CreatorId,
  type DraftId,
  type ExternalMessage,
  type PlatformAccountId,
  type UserId,
  type Verdict,
} from '@impera/contracts';

import { safetySigns } from '../../agent';
import { cardReadPlan, type CardReadPlan } from '../domain/card-read-window';
import { clearedAtApproval } from '../domain/cleared-guards';
import {
  AgeInDoubtConflict,
  AgentBrakeOnlyConflict,
  AgentPauseConflict,
  AgentPauseInvalid,
  AutomaticLocked,
  CreatorNotFound,
  DraftGuarded,
  PersonaInactive,
  ScriptStepCut,
  SendBlocked,
} from '../domain/errors';
import { CORRECTED_QUIET_MS, placedDraftFor, placedVerdict } from '../domain/placed-draft';
import type {
  BubbleGuard,
  Clock,
  Conversation,
  Draft,
  DraftVoice,
  EventMeta,
  FanDirectory,
  Transaction,
  UnitOfWork,
} from '../domain/ports';
import { rebuildProjection, type ConversationProjection } from '../domain/projection';
import {
  FAN_MEDIA_MAX,
  ageMuted,
  answersHisLastMessage,
  boundFanText,
  fanAwaitsAnswer,
  respondAt,
  stepCutBy,
} from '../domain/rules';
import { senderLabelOf } from '../domain/sender-label';
import { MAX_SEND_ATTEMPTS, nextState } from '../domain/state-machine';

import { closeAutomaticIfLocked, readAutomaticGate, readAutomaticLock } from './automatic';
import { appendEvent, lockConversation, lockDraftFor, setDraftStatus } from './journal';
import { endTakeover } from './release';
import { sendBlockedBy } from './send-gate';
import { settleIfRead } from './settle-send';

/**
 * Automatique switched on by a person (ADR 0046 § 8): its line of `audit_log`, then the security alert the urgent
 * groups hear, in the transaction of the switch. `scope` says whether all her conversations went, or one.
 */
async function automaticSwitchedOn(
  tx: Transaction,
  input: { readonly creatorId: CreatorId; readonly userId: UserId },
  scope: 'creator' | 'conversation',
  entityId: string,
  meta: EventMeta,
): Promise<void> {
  await tx.audit.record({
    userId: input.userId,
    action: 'automatic.on',
    entity: scope,
    entityId,
    details: { correlationId: meta.correlationId },
  });
  await tx.events.publish(
    input.creatorId,
    { type: 'security_alert', payload: { reason: 'automatic_enabled', userId: input.userId, scope } },
    meta,
  );
}

interface IngestMessage {
  readonly creatorId: CreatorId;
  readonly platformAccountId: PlatformAccountId;
  /** The platform's ids for the conversation and its fan, opaque to the core. */
  readonly platformConversationId: string;
  readonly platformFanId: string;
  readonly fanDisplayName: string;
  readonly message: ExternalMessage;
  /**
   * Caught up rather than just received (the account's first poll, or an old message read late, P2-02): stored and
   * counted, but neither his card read nor an answer is queued for it. His next fresh message starts both.
   */
  readonly catchUp?: boolean;
  readonly correlationId: string;
}

interface IngestResult {
  readonly conversationId: ConversationId;
  /** `false` when the platform message was already known: nothing was written. */
  readonly isNew: boolean;
  /**
   * Someone may have written to him in place of the agent, who answers him alone (Automatique): once the platform says
   * it was a person, never a message sent to everyone, `stepBack` holds the conversation (ADR 0213 § 17).
   */
  readonly mayStepBack?: true;
}

/** Who acts and in which conversation, for every dashboard command. */
interface ConversationCommand {
  readonly creatorId: CreatorId;
  readonly conversationId: ConversationId;
  readonly userId: UserId;
  readonly correlationId: string;
}

export interface ConversationCommands {
  ingestMessage(input: IngestMessage): Promise<IngestResult>;
  /**
   * A person wrote to him on the platform while the agent answers him alone (Automatique): she steps back until « Rendre
   * la main » (ADR 0213 § 17). Nothing where a human holds him already, in Copilote, or during a care episode.
   */
  stepBack(input: Omit<ConversationCommand, 'userId'>): Promise<{ readonly changed: boolean }>;
  /**
   * A conversation the platform no longer lets read whole (grande recette 04/12, L09-07): its open drafts dropped and
   * held for a human, so the agent never answers what it could not read. One a human already holds stays his; called
   * again at each poll, it adds nothing.
   */
  handOffUnreadable(
    input: Omit<IngestMessage, 'message' | 'catchUp' | 'fanDisplayName'> & {
      /** `null` when not even his name reads: a fan already known keeps his, a new one shows his platform id. */
      readonly fanDisplayName: string | null;
    },
  ): Promise<void>;
  approveDraft(input: ConversationCommand & { draftId: DraftId; bubbles?: readonly string[] }): Promise<void>;
  /**
   * `live`: the rejection came from the copilot panel (ADR 0086 § 4), and its `live` calibration rating is written in
   * the same transaction (§ 5).
   */
  rejectDraft(
    input: ConversationCommand & { draftId: DraftId; reason?: string; live?: Verdict & { kind: 'rejected' } },
  ): Promise<void>;
  expireDraft(
    input: Omit<ConversationCommand, 'userId'> & { draftId: DraftId; reason: string },
  ): Promise<void>;
  /**
   * The window of a draft placed from the copilot panel closed (ADR 0086 § 5): what left of it decides its verdict;
   * nothing, it expires. A draft already decided is left as it is.
   */
  settlePlacedDraft(input: Omit<ConversationCommand, 'userId'> & { draftId: DraftId }): Promise<void>;
  takeover(input: ConversationCommand & { reason?: string }): Promise<void>;
  /**
   * The conversation waits for whoever is on shift, held by nobody (ADR 0026 § 5, a connected agent's brake): her open
   * drafts dropped, `reason` a sentence of ours a chatter reads. `false` when a person already holds it. Returns the
   * state before, under the lock.
   */
  handOff(
    input: ConversationCommand & { reason: string; detail: string },
  ): Promise<{ readonly changed: boolean; readonly before: ConversationState }>;
  /**
   * `note`: what the chatter wants her to remember about the fan, kept as an `operator_note` fact (P3-02). « Annuler »
   * of a cut is a release: a fan who still waits is answered by her at once (`endTakeover`, L02-15 and L08-C04).
   */
  release(input: ConversationCommand & { note?: string }): Promise<void>;
  /** Returns the mode before, under the lock. */
  setMode(input: ConversationCommand & { mode: ConversationMode }): Promise<{ before: ConversationMode }>;
  /** « Il va mieux » (ADR 0088 § 7): the care mode closes; his frozen sales and « Rien d'explicite » stay set. */
  closeCare(input: ConversationCommand & { reason?: string }): Promise<void>;
  /**
   * The Dashboard's control (Arrêt, Copilote, Automatique) for all her conversations. Returns the mode now in
   * force: Arrêt while the global switch stays on, whatever she asked. Automatique only behind its lock (ADR 0019).
   * `reason` names a stop that does not come from the Dashboard (her archiving, ADR 0071 § 2). `until` makes Arrêt
   * a pause that lifts itself then (ADR 0148 § 1): the fans who wrote meanwhile are answered at its end. `brakeOnly`
   * (a connected agent, ADR 0026 § 5) refuses what would speed her up, read under the lock: any Automatique, and
   * Copilote while she is stopped; its Arrêt is told to the owners (`security_alert`).
   * `before`: what she was set to, under the same lock.
   */
  setAgentMode(
    input: Omit<ConversationCommand, 'conversationId'> & {
      mode: AgentMode;
      reason?: string;
      until?: Date;
      brakeOnly?: true;
    },
  ): Promise<{ mode: AgentMode; globalStop: boolean; pausedUntil: string | null; before: AgentMode }>;
  /**
   * Whether Automatique may open for her now, what is missing (ADR 0019), and the live rate it was decided on:
   * what the Dashboard shows.
   */
  automaticLock(
    creatorId: CreatorId,
  ): Promise<{ readonly gate: AutomaticGate; readonly reading: LiveRateReading }>;
  /** The owner records the blind test of the voice version the server writes with now. */
  recordBlindTest(input: {
    creatorId: CreatorId;
    userId: UserId;
    rate: number;
    correlationId: string;
  }): Promise<BlindTestResult>;
  /** Recomputes the projection columns from the journal (ADR 0007) and saves them. */
  rebuildProjection(creatorId: CreatorId, conversationId: ConversationId): Promise<ConversationProjection>;
}

export interface CommandDeps {
  readonly uow: UnitOfWork;
  readonly clock: Clock;
  readonly fans: FanDirectory;
  /** The voice version the server writes with now (prompt and model): what Automatique is proved on. */
  readonly voice: DraftVoice;
  /** The hard guards, read again on every approval: nothing leaves without them. */
  readonly guard: BubbleGuard;
  /** What the full reading of the fan cards turns on (`FAN_CARD_FULL_READ`); absent, it is off. */
  readonly cardRead?: CardReadPlan;
  /** Her memory of each fan (`FAN_MEMORY`, ADR 0198): on, each message of his puts the evening's memory later. */
  readonly fanMemory?: boolean;
}

const NEW_FAN_MESSAGE = 'Nouveau message du fan';
/** Messages read late come in a batch: the whole conversation is read once, this long after the last of them. */
const LATE_READ_SETTLE_MS = 60_000;
const TAKEN_OVER = 'Conversation reprise par un humain';
const ANSWERED_ON_PLATFORM = 'Déjà répondu sur la plateforme';
const WRITTEN_BY_THE_TEAM = 'Quelqu’un de l’équipe lui a écrit sur la plateforme';
/** Why a conversation the platform no longer lets read waits for a human (L09-07), as a chatter reads it. */
const UNREADABLE_ON_PLATFORM =
  'Reveal a changé la forme de cette conversation : Impera ne peut plus la lire. Réponds-lui directement dans Reveal.';
const NOTHING_SENT = 'Placé dans Reveal, rien envoyé dans les 15 minutes';
/** The states in which his last message still waits for the agent's answer (ADR 0110 § 2). */
const AWAITING_AGENT: readonly ConversationState[] = ['pending', 'drafting', 'awaiting_approval'];
/** How far back the guards read what she already sent (P3-13): the conversation's last twenty messages. */
const GUARD_HISTORY_MESSAGES = 20;

/**
 * A draft placed from the copilot panel, decided by what left of it (ADR 0086 § 5): sent as it was, validated;
 * otherwise corrected, with the text really sent. Its `live` rating is written in the same transaction, and nothing
 * leaves after it: the chatter already sent it.
 */
async function settleSentByHand(
  tx: Transaction,
  conversation: Conversation,
  draft: Draft,
  sent: readonly string[],
  meta: EventMeta,
): Promise<Conversation> {
  const verdict = placedVerdict(draft.bubbles, sent);
  const isEdited = verdict.kind !== 'validated';
  const status = isEdited ? 'edited' : 'approved';
  const current = await appendEvent(
    tx,
    conversation,
    {
      type: isEdited ? 'draft_edited' : 'draft_approved',
      payload: {
        draftId: draft.id,
        status,
        ...(draft.placedBy !== null && { decidedBy: draft.placedBy }),
        ...(isEdited && { editedBubbles: [...sent] }),
        sentOnPlatform: true,
      },
    },
    meta,
  );
  await setDraftStatus(tx, draft, status, {
    decidedBy: draft.placedBy === null ? null : `human:${draft.placedBy}`,
    at: meta.at,
    ...(isEdited && { finalBubbles: sent }),
  });
  await setDraftStatus(tx, { ...draft, status }, 'sent');
  await tx.drafts.rateLive(draft.id, verdict, meta.at);
  // A human sent what the brief read about him: it becomes facts, as after an approval (P3-02).
  if (draft.facts.length > 0)
    await tx.jobs.enqueue(
      'conversation.record_facts',
      {
        creatorId: conversation.creatorId,
        conversationId: conversation.id,
        correlationId: meta.correlationId,
        source: { kind: 'draft', draftId: draft.id },
      },
      {},
    );
  return current;
}

/**
 * Closes every draft still open: they answer a conversation that has moved on. A placed draft of which something
 * already left is decided by it (ADR 0086 § 5); any other expires.
 */
export async function expireOpenDrafts(
  tx: Transaction,
  conversation: Conversation,
  reason: string,
  meta: EventMeta,
  keep: DraftId | null = null,
): Promise<Conversation> {
  let current = conversation;
  for (const draft of await tx.drafts.openFor(conversation.id)) {
    if (draft.id === keep) continue;
    const sent = draft.placedAt === null ? [] : await tx.messages.textsForDraft(draft.id);
    if (sent.length > 0) {
      current = await settleSentByHand(tx, current, draft, sent, meta);
      continue;
    }
    current = await appendEvent(
      tx,
      current,
      { type: 'draft_expired', payload: { draftId: draft.id, status: 'expired', reason } },
      meta,
    );
    await setDraftStatus(tx, draft, 'expired', { decidedBy: null, at: meta.at });
  }
  return current;
}

/**
 * A message of the creator's side written on the platform at `sentAt` answers him: none of his is dated after it (a
 * history read late never answers him, recette REV-04), and his messages since the last one of hers carry no sign the
 * safety net answers (a minor, self-harm).
 */
async function answersOnPlatform(
  tx: Transaction,
  conversation: Conversation,
  sentAt: Date,
): Promise<boolean> {
  const history = await tx.messages.history(conversation.id, GUARD_HISTORY_MESSAGES);
  if (!answersHisLastMessage(history, sentAt)) return false;
  const lastReply = history.findLastIndex((message) => message.author !== 'fan');
  return !history.slice(lastReply + 1).some((message) => safetySigns(message.text).length > 0);
}

/** The agent answers him alone, and nobody holds him yet nor needs her help bubble to reach a human (ADR 0088). */
const stepsBackFrom = ({ mode, state, careSince }: Conversation): boolean =>
  mode === 'auto' && state !== 'human' && state !== 'paused' && careSince === null;

/**
 * A message the platform lists while a draft is leaving may be that very draft, read before its send was recorded: the
 * same words, or the media of its step.
 */
function isLeavingDraft(draft: Draft, message: ExternalMessage): boolean {
  if (draft.status === 'pending') return false;
  const text = message.text.trim();
  return (
    (draft.finalBubbles ?? draft.bubbles).some((bubble) => bubble.trim() === text) ||
    (draft.scriptStep !== null && (message.priceMinor !== null || message.media.length > 0))
  );
}

/**
 * The watch waits this long when the agent is expected to answer him: its own turn reads her words first and pauses
 * for them; the watch only catches what it did not reach (her hours closed, a time-waster's wait, a failure). Past the
 * agent's own slowest pace (one answer every three minutes).
 */
const KEYWORD_WATCH_FALLBACK_MS = 5 * 60_000;

/**
 * Her alert words, read whoever answers him (`conversation.watch_keywords`): at once when the agent will not answer
 * him (a human holds him, her agent is off, her session expired), else a while later in case it did not get to him.
 * An archived creator's conversations are not watched (ADR 0071).
 */
async function watchKeywords(
  tx: Transaction,
  conversation: Conversation,
  correlationId: string,
  at: Date,
): Promise<void> {
  const blocked = await tx.gate.blockedReason(conversation);
  if (blocked === 'creator_archived') return;
  const agentAnswers = conversation.state === 'pending' && blocked === null;
  await tx.jobs.enqueue(
    'conversation.watch_keywords',
    { creatorId: conversation.creatorId, conversationId: conversation.id, correlationId },
    {
      jobKey: jobKeyFor('conversation.watch_keywords', conversation.id),
      runAt: agentAnswers ? new Date(at.getTime() + KEYWORD_WATCH_FALLBACK_MS) : at,
      // A burst of his keeps the first fallback; a watch at once replaces a later one.
      jobKeyMode: agentAnswers ? 'preserve_run_at' : 'replace',
    },
  );
}

/** Opens the lock and holds it for the transaction, or refuses Automatique with what is missing. */
async function requireAutomaticOpen(tx: Transaction, voice: DraftVoice): Promise<void> {
  const gate = await readAutomaticGate(tx, voice);
  if (!gate.open) throw new AutomaticLocked(gate.missing);
}

export function createConversationCommands({
  uow,
  clock,
  fans,
  voice,
  guard,
  cardRead = cardReadPlan(false),
  fanMemory = false,
}: CommandDeps): ConversationCommands {
  const humanMeta = (input: { userId: UserId; correlationId: string }): EventMeta => ({
    actor: `human:${input.userId}`,
    correlationId: input.correlationId,
    at: clock.now(),
  });
  /** After a chatter's decision: the live rate moved, Automatique may have to close (ADR 0019). */
  const afterDecision = (creatorId: CreatorId, correlationId: string) =>
    closeAutomaticIfLocked(uow, creatorId, voice, { actor: 'system', correlationId, at: clock.now() });

  return {
    async handOffUnreadable(input) {
      const at = clock.now();
      const fan = await fans.upsertFanByPlatformId({
        creatorId: input.creatorId,
        platformAccountId: input.platformAccountId,
        platformFanId: input.platformFanId,
        displayName: input.fanDisplayName,
        seenAt: at,
      });
      await uow.inTenant(input.creatorId, async (tx) => {
        const meta: EventMeta = { actor: 'system', correlationId: input.correlationId, at };
        let conversation = await tx.conversations.lockOrCreate({
          id: newId(ConversationIdSchema),
          creatorId: input.creatorId,
          platformAccountId: input.platformAccountId,
          fanId: fan.id,
          platformConversationId: input.platformConversationId,
        });
        conversation = await expireOpenDrafts(tx, conversation, UNREADABLE_ON_PLATFORM, meta);
        if (nextState(conversation.state, 'handoff') === null) return;
        await appendEvent(
          tx,
          conversation,
          {
            type: 'handoff_requested',
            payload: {
              conversationId: conversation.id,
              cause: 'other',
              reason: UNREADABLE_ON_PLATFORM,
              detail: ['platform_unreadable'],
            },
          },
          meta,
        );
      });
    },

    async ingestMessage(input) {
      const at = clock.now();
      const { message } = input;
      const isInbound = message.direction === 'inbound';
      // Its own transaction, before the conversation's: idempotent, and keeps `fans` behind its index.
      const fan = await fans.upsertFanByPlatformId({
        creatorId: input.creatorId,
        platformAccountId: input.platformAccountId,
        platformFanId: input.platformFanId,
        displayName: input.fanDisplayName,
        seenAt: at,
      });
      // A placed draft settled by what left moves the live rate, as an approval does (ADR 0019).
      const decided = { settled: false };
      const ingested = await uow.inTenant(input.creatorId, async (tx) => {
        let conversation = await tx.conversations.lockOrCreate({
          id: newId(ConversationIdSchema),
          creatorId: input.creatorId,
          platformAccountId: input.platformAccountId,
          fanId: fan.id,
          platformConversationId: input.platformConversationId,
        });
        const messageId = newId(MessageIdSchema);
        // An outbound message is ours (`ai`) when the connector says so (its id is one of its sends, P2-03), even when
        // the send job did not record it (a script step, a send whose answer was lost); else someone on the platform
        // wrote it.
        const author = isInbound ? 'fan' : message.author === 'ai' ? 'ai' : 'human';
        // Answered on the platform (ADR 0110 § 2): a chatter, the creator or an automation wrote while he waited for
        // the agent. Her open draft falls and nothing of hers goes over it, unless his words carry a sign the safety
        // net answers, or a care episode is open (ADR 0088): then the agent's draft still reaches a human. Read before
        // the message is stored: his words since her last one are the same.
        const answered =
          author === 'human' &&
          AWAITING_AGENT.includes(conversation.state) &&
          conversation.careSince === null &&
          (await answersOnPlatform(tx, conversation, new Date(message.createdAt)));
        // Unless what he was answered with is the draft a chatter placed from the copilot panel (ADR 0086 § 5): the
        // message is that draft, sent by hand, and what left decides its verdict. Once he is answered, its next
        // bubbles are that draft too.
        const byHand =
          (answered ||
            (author === 'human' &&
              conversation.careSince === null &&
              !AWAITING_AGENT.includes(conversation.state))) &&
          message.text.trim() !== ''
            ? placedDraftFor(await tx.drafts.openFor(conversation.id), new Date(message.createdAt))
            : null;
        // He refused her draft and wrote his own answer (Charles 23/12): with a human deciding each message (Copilote),
        // the hand comes back to Lyah, who drafts for the fan's next message. A takeover, a handoff, a conversation
        // routed to someone or « Automatique » keep waiting for « Rendre la main ».
        const answeredAfterRefusal =
          author === 'human' &&
          conversation.state === 'human' &&
          conversation.mode === 'copilot' &&
          conversation.routedToUserId === null &&
          conversation.careSince === null &&
          (await tx.conversations.isHeldByRefusal(conversation.id)) &&
          (await answersOnPlatform(tx, conversation, new Date(message.createdAt)));
        // Someone wrote to him meanwhile (ADR 0213 § 17): what is left of a draft leaving stays, and the agent who
        // answers him alone may have to step back.
        const sentAt = new Date(message.createdAt);
        const writtenOver =
          author === 'human' &&
          message.origin === undefined &&
          input.catchUp !== true &&
          byHand === null &&
          !(await tx.drafts.openFor(conversation.id)).some((draft) => isLeavingDraft(draft, message)) &&
          answersHisLastMessage(await tx.messages.history(conversation.id, GUARD_HISTORY_MESSAGES), sentAt);
        const cutsSend = writtenOver && conversation.state === 'sending';
        const mayStepBack =
          writtenOver && stepsBackFrom(conversation) && (await answersOnPlatform(tx, conversation, sentAt));
        const senderLabel = senderLabelOf(message);
        const isNew = await tx.messages.insertIfNew({
          id: messageId,
          conversationId: conversation.id,
          platformAccountId: input.platformAccountId,
          platformMessageId: message.ref.id,
          direction: message.direction,
          author,
          // A fan's message is cut, never refused: what he sent beyond is not kept, nor read by the agent.
          text: isInbound ? boundFanText(message.text) : message.text,
          priceMinor: message.priceMinor,
          currency: message.currency,
          isPaid: message.isPaid,
          platformMedia: isInbound ? message.media.slice(0, FAN_MEDIA_MAX) : message.media,
          platformCreatedAt: new Date(message.createdAt),
          draftId: byHand?.id ?? null,
          ...(message.origin === undefined ? {} : { origin: message.origin }),
          ...(senderLabel === undefined ? {} : { senderLabel }),
        });
        if (!isNew) return { conversationId: conversation.id, isNew: false };

        const meta: EventMeta = {
          actor: isInbound ? 'fan' : 'system',
          correlationId: input.correlationId,
          at,
        };
        if (answered || cutsSend)
          conversation = await expireOpenDrafts(
            tx,
            conversation,
            ANSWERED_ON_PLATFORM,
            { ...meta, actor: 'system' },
            byHand?.id ?? null,
          );
        // An expired draft already put him at rest; otherwise the message itself does.
        const answersFan = answeredAfterRefusal || (answered && AWAITING_AGENT.includes(conversation.state));
        conversation = await appendEvent(
          tx,
          conversation,
          {
            type: 'message_received',
            payload: {
              messageId,
              platformMessageId: message.ref.id,
              direction: message.direction,
              author,
              // Media are matched to `media_assets` by the media module (P3-04).
              mediaIds: [],
              ...(answersFan && { answersFan: true as const }),
            },
          },
          meta,
        );
        if (!isInbound)
          conversation = await settleIfRead(tx, conversation, message.text, { ...meta, actor: 'system' });
        // Every bubble of the placed draft left as it was: decided now (ADR 0086 § 5). As many bubbles but other words:
        // decided once no other follows for a moment, so his whole answer is kept. Fewer: its window decides.
        if (byHand !== null) {
          const sent = await tx.messages.textsForDraft(byHand.id);
          if (
            sent.length >= byHand.bubbles.length &&
            placedVerdict(byHand.bubbles, sent).kind !== 'validated'
          )
            await tx.jobs.enqueue(
              'conversation.settle_placed',
              {
                creatorId: input.creatorId,
                conversationId: conversation.id,
                draftId: byHand.id,
                correlationId: input.correlationId,
              },
              {
                queueName: queueNameFor(conversation.id),
                jobKey: settlePlacedJobKey(byHand.id),
                runAt: new Date(at.getTime() + CORRECTED_QUIET_MS),
              },
            );
          else if (sent.length >= byHand.bubbles.length)
            conversation = await settleSentByHand(tx, conversation, byHand, sent, {
              ...meta,
              actor: 'system',
            });
        }
        // Caught up (P2-02): stored and counted, but nothing reads or answers it on its own, unless his words carry a
        // sign the safety net answers (a minor, self-harm): that one is treated as fresh, so it is never left unread.
        const isFresh = input.catchUp !== true || (isInbound && safetySigns(message.text).length > 0);
        if (isInbound) {
          // His card is read whoever answers him (ADR 0085 § 7): each message of his puts the next read off. With the
          // full reading on, caught-up history too: read once, it is what the card is made of (amendement du 21/11).
          const pace = await tx.cardReads.pace(conversation.id);
          if (isFresh || cardRead.readsCaughtUp)
            await tx.jobs.enqueue(
              'fans.read_card',
              {
                creatorId: input.creatorId,
                conversationId: conversation.id,
                correlationId: input.correlationId,
              },
              {
                jobKey: jobKeyFor('fans.read_card', conversation.id),
                runAt: cardReadRunAt({ now: at, unread: pace.unread, lastReadAt: pace.lastReadAt }),
              },
            );
          // Her memory of the evening (ADR 0198 § 2.1): each message of his puts it later, until the conversation is
          // quiet. Caught-up history never queues one: an old history is the catch-up's, costed and asked for (§ 6).
          if (fanMemory && isFresh)
            await tx.jobs.enqueue(
              'fans.refresh_summary',
              {
                creatorId: input.creatorId,
                conversationId: conversation.id,
                fanId: conversation.fanId,
                correlationId: input.correlationId,
              },
              {
                jobKey: jobKeyFor('fans.refresh_summary', conversation.id),
                runAt: new Date(at.getTime() + FAN_MEMORY.quietHours * 3_600_000),
              },
            );
          conversation = await expireOpenDrafts(tx, conversation, NEW_FAN_MESSAGE, {
            ...meta,
            actor: 'system',
          });
          if (isFresh && conversation.state === 'pending') {
            // Debounce: each new message replaces the pending job, so a burst gets one answer (ADR 0006). Past 60
            // answers to him within the hour, she slows down to one every three minutes, and never stops.
            const replies = await tx.drafts.paceSince(conversation.id, new Date(at.getTime() - 3_600_000));
            await tx.jobs.enqueue(
              'conversation.respond',
              {
                creatorId: input.creatorId,
                conversationId: conversation.id,
                correlationId: input.correlationId,
              },
              {
                queueName: queueNameFor(conversation.id),
                jobKey: jobKeyFor('conversation.respond', conversation.id),
                runAt: respondAt({ now: at, repliesLastHour: replies.count, lastReplyAt: replies.lastAt }),
              },
            );
          }
          if (isFresh) await watchKeywords(tx, conversation, input.correlationId, at);
        }
        // His age is read in what is stored, whoever answers him: his recent messages at once after a live one, the
        // whole conversation once messages read late have settled (a turn of hers read late changes how his is read).
        const late = input.catchUp === true;
        if (isInbound || late)
          await tx.jobs.enqueue(
            'conversation.check_age',
            {
              creatorId: input.creatorId,
              conversationId: conversation.id,
              correlationId: input.correlationId,
              whole: late,
            },
            {
              jobKey: checkAgeJobKey(conversation.id, late),
              runAt: late ? new Date(at.getTime() + LATE_READ_SETTLE_MS) : at,
            },
          );
        return { conversationId: conversation.id, isNew: true, ...(mayStepBack && { mayStepBack }) };
      });
      if (decided.settled) await afterDecision(input.creatorId, input.correlationId);
      return ingested;
    },

    async approveDraft(input) {
      // Her guards, from her active persona, read before the transaction: no second connection held inside it.
      const herGuard = await guard.forCreator(input.creatorId);
      await uow.inTenant(input.creatorId, async (tx) => {
        const conversation = await lockConversation(tx, input.conversationId);
        const isEdited = input.bubbles !== undefined;
        const status = isEdited ? 'edited' : 'approved';
        const draft = await lockDraftFor(tx, conversation, input.draftId, status);
        // Nothing is approved while nothing may leave: the draft stays pending (message-flow.md §6).
        const blocked = await sendBlockedBy(tx, conversation, clock.now());
        if (blocked !== null) throw new SendBlocked(blocked);
        // His age in doubt: no one writes to him, a chatter's words no more than the agent's (ADR 0178 § 2).
        if (ageMuted(await tx.gate.fanFlags(conversation))) throw new AgeInDoubtConflict();
        const bubbles = input.bubbles ?? draft.bubbles;
        if (bubbles.length === 0 || bubbles.some((bubble) => bubble.trim() === '')) {
          throw new DomainError('draft_invalid', 'Le brouillon est vide');
        }
        // Rewritten or not, what leaves passes the hard guards again: a chatter's words speak for her too, read
        // against what she already sent him (P3-13).
        // Without her active persona, her guards cannot be read: nothing leaves (fail closed).
        if (herGuard === null) throw new PersonaInactive();
        const history = await tx.messages.history(conversation.id, GUARD_HISTORY_MESSAGES);
        const cleared = clearedAtApproval(draft, bubbles, history);
        const verdict = herGuard.check(bubbles, {
          history: history.map((message) => ({
            from: message.direction === 'inbound' ? 'fan' : 'creator',
            text: message.text,
          })),
          care: conversation.careSince !== null,
          hasMedia: draft.scriptStep?.hasMedia === true,
          // What a second look cleared holds only for her bubbles as written: a changed word is read whole (avenant
          // du 10/12/2026 à l'ADR 0193).
          ...(cleared !== undefined && { cleared }),
        });
        if (verdict.isBlocked) throw new DraftGuarded(verdict.codes);
        // A paid step leaves only if his limits, read now, still let it (relecture Sécurité de #812).
        if (draft.scriptStep !== null) {
          const cut = stepCutBy(await tx.gate.fanFlags(conversation), conversation.careSince);
          if (cut !== null) throw new ScriptStepCut(cut);
        }
        const meta = humanMeta(input);
        await appendEvent(
          tx,
          conversation,
          {
            type: isEdited ? 'draft_edited' : 'draft_approved',
            payload: {
              draftId: draft.id,
              status,
              decidedBy: input.userId,
              ...(isEdited ? { editedBubbles: [...bubbles] } : {}),
            },
          },
          meta,
        );
        await setDraftStatus(tx, draft, status, {
          decidedBy: meta.actor,
          at: meta.at,
          ...(isEdited ? { finalBubbles: bubbles } : {}),
        });
        await tx.jobs.enqueue(
          'conversation.send',
          {
            creatorId: input.creatorId,
            conversationId: conversation.id,
            draftId: draft.id,
            correlationId: input.correlationId,
          },
          { queueName: queueNameFor(conversation.id), maxAttempts: MAX_SEND_ATTEMPTS },
        );
        // A human approved what the brief read about him: it becomes facts, on a queue of its own so the send
        // never waits for it (P3-02).
        if (draft.facts.length > 0) {
          await tx.jobs.enqueue(
            'conversation.record_facts',
            {
              creatorId: input.creatorId,
              conversationId: conversation.id,
              correlationId: input.correlationId,
              source: { kind: 'draft', draftId: draft.id },
            },
            {},
          );
        }
      });
      await afterDecision(input.creatorId, input.correlationId);
    },

    async rejectDraft(input) {
      await uow.inTenant(input.creatorId, async (tx) => {
        const conversation = await lockConversation(tx, input.conversationId);
        const draft = await lockDraftFor(tx, conversation, input.draftId, 'rejected');
        const meta = humanMeta(input);
        await appendEvent(
          tx,
          conversation,
          {
            type: 'draft_rejected',
            payload: {
              draftId: draft.id,
              status: 'rejected',
              decidedBy: input.userId,
              ...(input.reason === undefined ? {} : { reason: input.reason }),
              // Decided here and kept in the event, so a rebuild replays it as it was (recette CHAT-25, ADR 0007):
              // refused while he waits, the conversation stays with the human; a refused follow-up rests.
              ...(fanAwaitsAnswer(conversation) && { leavesFanWaiting: true }),
            },
          },
          meta,
        );
        await setDraftStatus(tx, draft, 'rejected', { decidedBy: meta.actor, at: meta.at });
        if (input.live !== undefined) await tx.drafts.rateLive(draft.id, input.live, meta.at);
      });
      await afterDecision(input.creatorId, input.correlationId);
    },

    expireDraft(input) {
      return uow.inTenant(input.creatorId, async (tx) => {
        const conversation = await lockConversation(tx, input.conversationId);
        const draft = await lockDraftFor(tx, conversation, input.draftId, 'expired');
        const meta: EventMeta = { actor: 'system', correlationId: input.correlationId, at: clock.now() };
        await appendEvent(
          tx,
          conversation,
          { type: 'draft_expired', payload: { draftId: draft.id, status: 'expired', reason: input.reason } },
          meta,
        );
        await setDraftStatus(tx, draft, 'expired', { decidedBy: null, at: meta.at });
      });
    },

    async settlePlacedDraft(input) {
      await uow.inTenant(input.creatorId, async (tx) => {
        const conversation = await lockConversation(tx, input.conversationId);
        const draft = await tx.drafts.lock(input.draftId);
        // Decided since (all its bubbles left, a fan's message, a takeover), or not placed: nothing to settle.
        if (
          draft?.conversationId !== conversation.id ||
          draft.status !== 'pending' ||
          draft.placedAt === null
        )
          return;
        const meta: EventMeta = { actor: 'system', correlationId: input.correlationId, at: clock.now() };
        const sent = await tx.messages.textsForDraft(draft.id);
        if (sent.length > 0) {
          await settleSentByHand(tx, conversation, draft, sent, meta);
          return;
        }
        await appendEvent(
          tx,
          conversation,
          {
            type: 'draft_expired',
            // The chatter kept it for himself: his message, still unread by us, stays in Reveal for him to answer.
            payload: { draftId: draft.id, status: 'expired', reason: NOTHING_SENT },
          },
          meta,
        );
        await setDraftStatus(tx, draft, 'expired', { decidedBy: null, at: meta.at });
      });
    },

    stepBack(input) {
      return uow.inTenant(input.creatorId, async (tx) => {
        const conversation = await lockConversation(tx, input.conversationId);
        // His age in doubt keeps the hand where it is: the last word on it must stay that one (ADR 0178 § 2).
        if (!stepsBackFrom(conversation) || ageMuted(await tx.gate.fanFlags(conversation)))
          return { changed: false };
        const meta: EventMeta = { actor: 'system', correlationId: input.correlationId, at: clock.now() };
        const held = await expireOpenDrafts(tx, conversation, ANSWERED_ON_PLATFORM, meta);
        await appendEvent(
          tx,
          held,
          {
            type: 'takeover_started',
            payload: { conversationId: conversation.id, reason: WRITTEN_BY_THE_TEAM },
          },
          meta,
        );
        return { changed: true };
      });
    },

    takeover(input) {
      return uow.inTenant(input.creatorId, async (tx) => {
        const meta = humanMeta(input);
        let conversation = await lockConversation(tx, input.conversationId);
        // His age in doubt: no one takes the hand to write to him, a chatter no more than the agent (ADR 0178 § 2).
        if (ageMuted(await tx.gate.fanFlags(conversation))) throw new AgeInDoubtConflict();
        // Before the state changes: a draft is expired from the state it was written for.
        conversation = await expireOpenDrafts(tx, conversation, TAKEN_OVER, { ...meta, actor: 'system' });
        await appendEvent(
          tx,
          conversation,
          {
            type: 'takeover_started',
            payload: {
              conversationId: conversation.id,
              userId: input.userId,
              ...(input.reason === undefined ? {} : { reason: input.reason }),
            },
          },
          meta,
        );
        await tx.audit.record({
          userId: input.userId,
          action: 'conversation.takeover',
          entityId: conversation.id,
          details: { correlationId: input.correlationId },
        });
      });
    },

    handOff(input) {
      return uow.inTenant(input.creatorId, async (tx) => {
        const meta = humanMeta(input);
        let conversation = await lockConversation(tx, input.conversationId);
        const before = conversation.state;
        if (nextState(before, 'handoff') === null) return { changed: false, before };
        // Before the state changes: a draft is expired from the state it was written for.
        conversation = await expireOpenDrafts(tx, conversation, input.reason, { ...meta, actor: 'system' });
        await appendEvent(
          tx,
          conversation,
          {
            type: 'handoff_requested',
            payload: {
              conversationId: conversation.id,
              cause: 'other',
              reason: input.reason,
              detail: [input.detail],
            },
          },
          meta,
        );
        return { changed: true, before };
      });
    },

    release(input) {
      return uow.inTenant(input.creatorId, async (tx) => {
        const conversation = await lockConversation(tx, input.conversationId);
        // His age in doubt, or reported: the agent may not answer him, so the hand stays where it is (Charles, 16/11;
        // ADR 0178 § 2). Read under the conversation's lock; limits that cannot be read keep it too.
        if (ageMuted(await tx.gate.fanFlags(conversation))) throw new AgeInDoubtConflict();
        const meta = humanMeta(input);
        await endTakeover(tx, conversation, { conversationId: conversation.id, userId: input.userId }, meta);
        if (input.note !== undefined) {
          await tx.jobs.enqueue(
            'conversation.record_facts',
            {
              creatorId: input.creatorId,
              conversationId: conversation.id,
              correlationId: input.correlationId,
              source: {
                kind: 'operator_note',
                note: input.note,
                at: meta.at.toISOString(),
                userId: input.userId,
              },
            },
            {},
          );
        }
        await tx.audit.record({
          userId: input.userId,
          action: 'conversation.release',
          entityId: conversation.id,
          details: { correlationId: input.correlationId },
        });
      });
    },

    closeCare(input) {
      return uow.inTenant(input.creatorId, async (tx) => {
        const conversation = await lockConversation(tx, input.conversationId);
        // Closed already, or never opened: nothing to journal, a second click changes nothing.
        if (conversation.careSince === null) return;
        await appendEvent(
          tx,
          conversation,
          {
            type: 'care_closed',
            payload: {
              conversationId: conversation.id,
              ...(input.reason === undefined ? {} : { reason: input.reason }),
            },
          },
          humanMeta(input),
        );
      });
    },

    setMode(input) {
      return uow.inTenant(input.creatorId, async (tx) => {
        // The creator's lock first, as every mode change takes it: the lock cannot close in between.
        await tx.switches.lockCreator();
        if (input.mode === 'auto') await requireAutomaticOpen(tx, voice);
        const conversation = await lockConversation(tx, input.conversationId);
        const before = conversation.mode;
        if (before === input.mode) return { before };
        const meta = humanMeta(input);
        await appendEvent(
          tx,
          conversation,
          { type: 'mode_changed', payload: { userId: input.userId, mode: input.mode } },
          meta,
        );
        if (input.mode === 'auto') {
          await automaticSwitchedOn(tx, input, 'conversation', input.conversationId, meta);
        }
        return { before };
      });
    },

    setAgentMode(input) {
      const stop = input.mode === 'stop';
      const target = input.mode === 'auto' ? 'auto' : 'copilot';
      const until = stop ? (input.until ?? null) : null;
      if (until !== null) {
        const ahead = until.getTime() - clock.now().getTime();
        if (ahead <= 0 || ahead > AGENT_PAUSE_MAX_MS) throw new AgentPauseInvalid();
      }
      return uow.inTenant(input.creatorId, async (tx) => {
        // Two clicks in a row apply in the order they took the lock, and the later one stays the latest row.
        if (!(await tx.switches.lockCreator())) throw new CreatorNotFound();
        // Automatique opens behind the server lock of ADR 0019, read under the creator's lock.
        if (input.mode === 'auto') await requireAutomaticOpen(tx, voice);
        const meta = humanMeta(input);
        const switches = await tx.switches.isOn();
        if (input.brakeOnly === true && (input.mode === 'auto' || (switches.creator && !stop)))
          throw new AgentBrakeOnlyConflict();
        const before = switches.creator
          ? 'stop'
          : (await tx.conversations.idsInMode('auto')).length > 0
            ? 'auto'
            : 'copilot';
        // Stopped already, a pause with its end included: a brake leaves it as a person set it.
        if (input.brakeOnly === true && switches.creator) {
          return {
            mode: 'stop',
            globalStop: switches.global,
            pausedUntil: switches.creatorUntil?.toISOString() ?? null,
            before,
          };
        }
        if (until !== null) {
          // A pause never brings a stop's end closer (Sécurité, #865): resuming has its own checks.
          if (await tx.switches.archived()) throw new AgentPauseConflict('archived');
          if (switches.creator && switches.creatorUntil === null) throw new AgentPauseConflict('stopped');
          if (switches.creatorUntil !== null && until < switches.creatorUntil) {
            throw new AgentPauseConflict('sooner');
          }
        }
        // A pause turned into an Arrêt, or pushed back, is a new row too: its end changes.
        const endChanges = stop && switches.creator && switches.creatorUntil?.getTime() !== until?.getTime();
        if (switches.creator !== stop || endChanges) {
          const reason = stop
            ? (input.reason ?? (until === null ? 'Arrêt depuis le Dashboard' : 'Pause'))
            : `Reprise en ${target === 'auto' ? 'automatique' : 'copilote'} depuis le Dashboard`;
          await tx.switches.setCreator({
            active: stop,
            reason,
            setBy: meta.actor,
            ...(until === null ? {} : { until }),
          });
          await tx.events.publish(
            input.creatorId,
            {
              type: 'kill_switch_toggled',
              payload: { scope: 'creator', scopeId: input.creatorId, active: stop, reason },
            },
            meta,
          );
          await tx.audit.record({
            userId: input.userId,
            action: stop ? 'kill_switch.on' : 'kill_switch.off',
            entity: 'kill_switch',
            entityId: input.creatorId,
            details: {
              scope: 'creator',
              correlationId: input.correlationId,
              ...(until === null ? {} : { until: until.toISOString() }),
            },
          });
          if (input.brakeOnly === true && stop) {
            await tx.events.publish(
              input.creatorId,
              { type: 'security_alert', payload: { reason: 'agent_stopped_creator', userId: input.userId } },
              meta,
            );
          }
          if (until !== null) {
            // At its end the switch reads as off by itself: one reopening answers the fans who wrote meanwhile, the
            // longest wait first, each at her hours (respond defers what falls out of them).
            await tx.jobs.enqueue(
              'conversation.reopen',
              { creatorId: input.creatorId, correlationId: input.correlationId },
              { jobKey: pauseEndJobKey(input.creatorId), runAt: until },
            );
          }
        }
        if (switches.creator && !stop && !switches.global) {
          // A fan who wrote during the stop was left `pending` (respond saw the switch and did nothing): each of
          // them gets an answer now, instead of waiting for the fan to write again (recette R-G2).
          // One after the other, the longest wait first: a long stop does not wake them all at the same second.
          const waiting = await tx.conversations.idsInState('pending');
          for (const [index, id] of waiting.entries()) {
            await tx.jobs.enqueue(
              'conversation.respond',
              { creatorId: input.creatorId, conversationId: id, correlationId: input.correlationId },
              {
                queueName: queueNameFor(id),
                jobKey: jobKeyFor('conversation.respond', id),
                runAt: resumeRunAt(index, meta.at),
              },
            );
          }
        }
        if (!stop) {
          const from = target === 'auto' ? 'copilot' : 'auto';
          let switched = 0;
          for (const id of await tx.conversations.idsInMode(from)) {
            const conversation = await lockConversation(tx, id);
            if (conversation.mode !== from) continue;
            await appendEvent(
              tx,
              conversation,
              { type: 'mode_changed', payload: { userId: input.userId, mode: target } },
              meta,
            );
            switched += 1;
          }
          // Automatique goes on when a conversation passes to it, or the agent comes back from a stop in it.
          if (target === 'auto' && (switched > 0 || switches.creator)) {
            await automaticSwitchedOn(tx, input, 'creator', input.creatorId, meta);
          }
        }
        return {
          mode: stop || switches.global ? 'stop' : target,
          globalStop: switches.global,
          pausedUntil: until?.toISOString() ?? null,
          before,
        };
      });
    },

    automaticLock(creatorId) {
      return uow.inTenant(creatorId, (tx) => readAutomaticLock(tx, voice));
    },

    async recordBlindTest(input) {
      const ratePerMille = Math.round(input.rate * 10);
      const recorded = await uow.inTenant(input.creatorId, async (tx) => {
        const recordedAt = await tx.automatic.recordBlindTest({
          voice,
          ratePerMille,
          recordedBy: `human:${input.userId}`,
        });
        await tx.audit.record({
          userId: input.userId,
          action: 'blind_test.record',
          entity: 'creator',
          entityId: input.creatorId,
          details: { ...voice, ratePerMille, correlationId: input.correlationId },
        });
        return recordedAt;
      });
      // A failed test closes Automatique at once, like a fall of the live rate.
      await afterDecision(input.creatorId, input.correlationId);
      return {
        ...voice,
        rate: ratePerMille / 10,
        passed: ratePerMille >= BLIND_TEST_TARGET * 10,
        recordedAt: recorded.toISOString(),
        automatic: await uow.inTenant(input.creatorId, (tx) => readAutomaticGate(tx, voice)),
      };
    },

    rebuildProjection(creatorId, conversationId) {
      return uow.inTenant(creatorId, async (tx) => {
        await lockConversation(tx, conversationId);
        const projection = rebuildProjection(await tx.events.list(conversationId));
        await tx.conversations.saveProjection(conversationId, projection);
        return projection;
      });
    },
  };
}
