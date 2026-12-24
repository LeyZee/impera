import {
  DomainError,
  jobKeyFor,
  MessageIdSchema,
  newId,
  queueNameFor,
  type DraftStatus,
  type JobPayload,
  type MessageAuthor,
  type MessageId,
  type SendResult,
} from '@impera/contracts';

import { BLOCKED_EXPIRY_REASONS, SendRefused, stepCutExpiryReason } from '../../domain/errors';
import type {
  Clock,
  Conversation,
  Draft,
  EventMeta,
  EverydayPhotos,
  FollowUpPlan,
  JobLogger,
  OutboundFile,
  OutboundSender,
  ScriptTextsPlan,
  Transaction,
  TypingRhythm,
  UnitOfWork,
} from '../../domain/ports';
import {
  afterMediaJobKey,
  afterMediaRuns,
  AGE_MUTED_REASON,
  ageMuted,
  bubbleIdempotencyKey,
  everydayIdempotencyKey,
  canSend,
  fanAwaitsAnswer,
  stepCutBy,
} from '../../domain/rules';
import { MAX_SEND_ATTEMPTS } from '../../domain/state-machine';
import { scheduleFollowUp } from '../follow-ups';
import { appendEvent, lockConversation, setDraftStatus } from '../journal';

export interface SendDeps {
  readonly uow: UnitOfWork;
  readonly clock: Clock;
  readonly sender: OutboundSender;
  /** Her follow-up delays (P3-10); without it, no follow-up is scheduled. */
  readonly followUps?: FollowUpPlan;
  /** Her typing rhythm: before each bubble after the first, the time to type it. Without it, none. */
  readonly typing?: TypingRhythm;
  /**
   * Her switch of the agency's texts and the delays of the messages after a step's media (ADR 0112 § 9 bis); without
   * it, none is queued.
   */
  readonly scriptTexts?: ScriptTextsPlan;
  /** Her everyday photos (ADR 0203 § 7): the file of the one a draft carries, and the note that it left. */
  readonly everydayPhotos?: Pick<EverydayPhotos, 'fileFor' | 'noteSent'>;
}

interface Sendable {
  readonly conversation: Conversation;
  readonly draft: Draft;
}

const SENDABLE: readonly DraftStatus[] = ['approved', 'edited'];
/** Why a draft expired when the everyday photo it carries may no longer leave (ADR 0203 § 7). */
const PHOTO_GONE_REASON = 'La photo du quotidien ne peut plus partir';
/** Reveal sells in euros: a step's price is in cents (ADR 0098 § 5). */
const STEP_CURRENCY = 'EUR';

/**
 * `conversation.send` (message-flow.md §3), on the conversation's serial queue. Sends the approved bubbles one by
 * one, each with its own idempotency key, and records every step. Before each bubble it re-checks invariant 3: a
 * fan message or a takeover since the approval expires the draft and stops the send. A retry resumes after the
 * bubbles already recorded; an unknown outcome is checked with `verifySent` before trying again.
 */
export function createSendJob({
  uow,
  clock,
  sender,
  followUps,
  typing,
  scriptTexts,
  everydayPhotos,
}: SendDeps) {
  const meta = (payload: JobPayload<'conversation.send'>): EventMeta => ({
    actor: 'system',
    correlationId: payload.correlationId,
    at: clock.now(),
  });

  /**
   * Locks both rows and checks the draft may still leave; expires it when it no longer may. Before a bubble goes
   * out (`beforeSending`), the kill switches and the session are read again too (message-flow.md §6): a draft
   * caught by them expires, so nothing leaves on its own once the switch is lifted; a fan it leaves unanswered keeps
   * the conversation waiting, and the resume drafts his answer again.
   */
  async function lockSendable(
    tx: Transaction,
    payload: JobPayload<'conversation.send'>,
    beforeSending = false,
  ): Promise<Sendable | null> {
    const conversation = await lockConversation(tx, payload.conversationId);
    const draft = await tx.drafts.lock(payload.draftId);
    if (draft?.conversationId !== conversation.id || !SENDABLE.includes(draft.status)) return null;
    const check = {
      draftStatus: draft.status,
      draftCreatedAt: draft.createdAt,
      conversationState: conversation.state,
      lastInboundAt: conversation.lastInboundAt,
    };
    const blocked = beforeSending ? await tx.gate.blockedReason(conversation) : null;
    // His age in doubt: nothing leaves, whoever approved it (ADR 0178 § 2); a person decides, the agent does not resume.
    const muted = beforeSending && blocked === null && ageMuted(await tx.gate.fanFlags(conversation));
    if (blocked === null && !muted && canSend(check)) return { conversation, draft };
    const at = meta(payload);
    const reason = muted
      ? AGE_MUTED_REASON
      : blocked === null
        ? 'Plus valable à l’envoi'
        : BLOCKED_EXPIRY_REASONS[blocked];
    // Stopped before anything answered the fan: the conversation waits again, so the resume answers him (MOT-03).
    const leavesFanWaiting = blocked !== null && fanAwaitsAnswer(conversation);
    await appendEvent(
      tx,
      conversation,
      {
        type: 'draft_expired',
        payload: {
          draftId: draft.id,
          status: 'expired',
          reason,
          ...(leavesFanWaiting && { leavesFanWaiting: true }),
        },
      },
      at,
    );
    await setDraftStatus(tx, draft, 'expired', { decidedBy: null, at: at.at });
    return null;
  }

  /** Expires the draft when his limits now keep its paid step; `true` when they do. */
  async function expiredForStep(
    tx: Transaction,
    { conversation, draft }: Sendable,
    payload: JobPayload<'conversation.send'>,
  ): Promise<boolean> {
    const cut = stepCutBy(await tx.gate.fanFlags(conversation), conversation.careSince);
    if (cut === null) return false;
    const at = meta(payload);
    await appendEvent(
      tx,
      conversation,
      {
        type: 'draft_expired',
        payload: { draftId: draft.id, status: 'expired', reason: stepCutExpiryReason(cut) },
      },
      at,
    );
    await setDraftStatus(tx, draft, 'expired', { decidedBy: null, at: at.at });
    return true;
  }

  /**
   * The photo a draft carries may no longer leave (she took it back, the owner turned it off): her words would speak of
   * a photo he never gets, so nothing leaves, and she answers him again without it.
   */
  async function expireWithoutPhoto(payload: JobPayload<'conversation.send'>): Promise<void> {
    await uow.inTenant(payload.creatorId, async (tx) => {
      const sendable = await lockSendable(tx, payload);
      if (sendable === null) return;
      const { conversation, draft } = sendable;
      const at = meta(payload);
      const waiting = fanAwaitsAnswer(conversation);
      await appendEvent(
        tx,
        conversation,
        {
          type: 'draft_expired',
          payload: {
            draftId: draft.id,
            status: 'expired',
            reason: PHOTO_GONE_REASON,
            ...(waiting && { leavesFanWaiting: true }),
          },
        },
        at,
      );
      await setDraftStatus(tx, draft, 'expired', { decidedBy: null, at: at.at });
      if (!waiting) return;
      await tx.jobs.enqueue(
        'conversation.respond',
        {
          creatorId: payload.creatorId,
          conversationId: conversation.id,
          correlationId: payload.correlationId,
        },
        {
          queueName: queueNameFor(conversation.id),
          jobKey: jobKeyFor('conversation.respond', conversation.id),
          runAt: at.at,
        },
      );
    });
  }

  /** The persona's delays, or none: a follow-up missed is better than a send that fails after it went out. */
  async function followUpDelays(
    payload: JobPayload<'conversation.send'>,
    logger: JobLogger,
  ): Promise<readonly number[]> {
    if (followUps === undefined) return [];
    try {
      return await followUps.delaysHours(payload.creatorId);
    } catch (error) {
      logger.warn(
        { err: error instanceof Error ? error.name : 'unknown' },
        'send: follow-up delays unreadable',
      );
      return [];
    }
  }

  /** Her switch and delays of the agency's texts; unreadable, none is queued: the step itself already left. */
  async function scriptTextsOf(payload: JobPayload<'conversation.send'>, logger: JobLogger) {
    if (scriptTexts === undefined) return null;
    try {
      return await scriptTexts.of(payload.creatorId);
    } catch (error) {
      logger.warn({ err: error instanceof Error ? error.name : 'unknown' }, 'send: script texts unreadable');
      return null;
    }
  }

  /**
   * The last attempt died outside the platform's answer (the database, a bug): no retry follows, so the send is closed
   * as failed, the way a refused last send is, and the conversation leaves `sending` for `error`, where people see it
   * (grande recette 04/12). Before, it stayed `sending` with its draft approved, and nobody was told.
   */
  async function closeAfterLastAttempt(
    payload: JobPayload<'conversation.send'>,
    logger: JobLogger,
    attempt: number,
    error: unknown,
  ): Promise<void> {
    try {
      await uow.inTenant(payload.creatorId, async (tx) => {
        const sendable = await lockSendable(tx, payload);
        if (sendable === null) return;
        await appendEvent(
          tx,
          sendable.conversation,
          {
            type: 'send_failed',
            payload: {
              conversationId: payload.conversationId,
              draftId: payload.draftId,
              idempotencyKey: payload.draftId,
              attempt,
              error: error instanceof DomainError ? error.code : 'send_error',
              isFinal: true,
            },
          },
          meta(payload),
        );
        await setDraftStatus(tx, sendable.draft, 'failed');
      });
    } catch (closing) {
      logger.warn(
        { draftId: payload.draftId, err: closing instanceof Error ? closing.name : 'unknown' },
        'send: last attempt not closed',
      );
    }
  }

  return async (
    payload: JobPayload<'conversation.send'>,
    logger: JobLogger,
    attempt: number,
  ): Promise<void> => {
    try {
      await sendDraft(payload, logger, attempt);
    } catch (error) {
      if (attempt >= MAX_SEND_ATTEMPTS) await closeAfterLastAttempt(payload, logger, attempt, error);
      throw error;
    }
  };

  async function sendPhoto(
    conversation: Conversation,
    file: OutboundFile | null,
    idempotencyKey: string,
  ): Promise<SendResult> {
    if (file === null || sender.sendFile === undefined)
      throw new SendRefused('everyday_photo_unsendable', 'La photo du quotidien ne peut pas partir');
    return sender.sendFile(conversation, file, idempotencyKey);
  }

  async function sendDraft(
    payload: JobPayload<'conversation.send'>,
    logger: JobLogger,
    attempt: number,
  ): Promise<void> {
    const start = await uow.inTenant(payload.creatorId, async (tx) => {
      const sendable = await lockSendable(tx, payload, true);
      if (sendable === null) return null;
      return { ...sendable, alreadySent: await tx.messages.countForDraft(sendable.draft.id) };
    });
    if (start === null) {
      logger.info({ draftId: payload.draftId }, 'send: draft no longer sendable');
      return;
    }
    const bubbles = start.draft.finalBubbles ?? start.draft.bubbles;
    const author: MessageAuthor = start.draft.status === 'edited' ? 'human' : 'ai';
    // The first bubble leaves when the reply is due; each next one after the time she takes to type it. A message of
    // his meanwhile expires the draft at the check below, and the rest never leaves.
    const typingMs = typing?.delaysMs(bubbles) ?? [];

    // The step of her script decided with the draft leaves last, once the bubbles that bring it are out (ADR 0098).
    const step = start.draft.scriptStep;
    // An everyday photo leaves first (ADR 0203 § 7): her words speak of it, so none leaves without it.
    const photo = start.draft.everydayMedium;
    const before = photo === undefined ? 0 : 1;
    const total = before + bubbles.length + (step === null ? 0 : 1);
    const { fanId } = start.conversation;
    let file: OutboundFile | null = null;
    if (photo !== undefined && start.alreadySent === 0) {
      const { mediaAssetId } = photo;
      file = (await everydayPhotos?.fileFor({ creatorId: payload.creatorId, fanId, mediaAssetId })) ?? null;
      if (file === null) {
        await expireWithoutPhoto(payload);
        logger.info({ draftId: payload.draftId }, 'send: everyday photo no longer there, draft expired');
        return;
      }
    }
    const notePhoto = async (messageId: MessageId | null, sentAt: Date): Promise<void> => {
      if (photo === undefined) return;
      await everydayPhotos?.noteSent({
        creatorId: payload.creatorId,
        fanId,
        conversationId: payload.conversationId,
        mediaAssetId: photo.mediaAssetId,
        messageId,
        sentAt,
      });
    };
    // A retry after the photo left: counted again, in case the first attempt died before it was.
    if (start.alreadySent > 0) await notePhoto(null, clock.now());

    for (let index = start.alreadySent; index < total; index += 1) {
      const bubble = index - before;
      const isPhoto = bubble < 0;
      const isStep = step !== null && bubble === bubbles.length;
      const idempotencyKey = isStep
        ? step.idempotencyKey
        : isPhoto
          ? everydayIdempotencyKey(payload.draftId)
          : bubbleIdempotencyKey(payload.draftId, bubble);
      const text = isStep || isPhoto ? '' : (bubbles[bubble] ?? '');
      const pause = index > 0 && !isStep ? (typingMs[bubble] ?? 0) : 0;
      if (pause > 0 && typing !== undefined) await typing.wait(pause);
      const conversation = await uow.inTenant(payload.creatorId, async (tx) => {
        const sendable = await lockSendable(tx, payload, true);
        if (sendable === null) return null;
        // His limits, read again before the paid step: one set since the approval keeps it, the bubbles already
        // gone stay, and the draft expires so no retry sends it (relecture Sécurité de #812).
        if (isStep && (await expiredForStep(tx, sendable, payload))) return null;
        await appendEvent(
          tx,
          sendable.conversation,
          {
            type: 'send_attempted',
            payload: {
              conversationId: payload.conversationId,
              draftId: payload.draftId,
              idempotencyKey,
              attempt,
            },
          },
          meta(payload),
        );
        return sendable.conversation;
      });
      if (conversation === null) {
        logger.info({ draftId: payload.draftId, index }, 'send: stopped, draft no longer sendable');
        return;
      }

      let result: SendResult | null;
      let failure: unknown = null;
      try {
        result = isStep
          ? await sender.sendStep(
              conversation,
              { scriptRef: step.scriptRef, stepRef: step.stepRef },
              { amountMinor: step.priceMinor, currency: STEP_CURRENCY },
              idempotencyKey,
            )
          : isPhoto
            ? await sendPhoto(conversation, file, idempotencyKey)
            : await sender.sendText(conversation, text, idempotencyKey);
      } catch (error) {
        failure = error;
        // The platform may have taken it before the error: ask before counting it as failed. A refused send never left.
        const verified =
          error instanceof SendRefused
            ? null
            : await sender.verifySent(conversation, idempotencyKey, null).catch(() => null);
        result =
          verified?.status === 'sent'
            ? { messageRef: verified.messageRef, sentAt: clock.now().toISOString() }
            : null;
      }

      if (result === null) {
        const code = failure instanceof DomainError ? failure.code : 'send_error';
        const isFinal = attempt >= MAX_SEND_ATTEMPTS || failure instanceof SendRefused;
        await uow.inTenant(payload.creatorId, async (tx) => {
          const sendable = await lockSendable(tx, payload);
          if (sendable === null) return;
          await appendEvent(
            tx,
            sendable.conversation,
            {
              type: 'send_failed',
              payload: {
                conversationId: payload.conversationId,
                draftId: payload.draftId,
                idempotencyKey,
                attempt,
                error: code,
                isFinal,
              },
            },
            meta(payload),
          );
          // The person who approved it, and when, stay on the draft (recette REV-06).
          if (isFinal) await setDraftStatus(tx, sendable.draft, 'failed');
        });
        logger.warn({ draftId: payload.draftId, index, attempt, code, isFinal }, 'send: failed');
        // Graphile retries with backoff until `maxAttempts`; the last failure leaves the conversation in `error`.
        if (!isFinal) throw failure instanceof Error ? failure : new Error(code);
        return;
      }

      const sent = result;
      const messageId = newId(MessageIdSchema);
      const recorded = await uow.inTenant(payload.creatorId, async (tx) => {
        const conversationNow = await lockConversation(tx, payload.conversationId);
        const isNew = await tx.messages.insertIfNew({
          id: messageId,
          conversationId: conversationNow.id,
          platformAccountId: conversationNow.platformAccountId,
          platformMessageId: sent.messageRef.id,
          direction: 'outbound',
          author,
          text,
          // A paid step is priced as the platform sells it; it is paid once the platform says he bought it.
          priceMinor: isStep && step.priceMinor > 0 ? step.priceMinor : null,
          currency: isStep && step.priceMinor > 0 ? STEP_CURRENCY : null,
          isPaid: false,
          platformCreatedAt: new Date(sent.sentAt),
          draftId: payload.draftId,
          platformMedia: [],
        });
        if (!isNew) return false;
        await appendEvent(
          tx,
          conversationNow,
          {
            type: 'message_sent',
            payload: {
              messageId,
              platformMessageId: sent.messageRef.id,
              direction: 'outbound',
              author,
              mediaIds: [],
            },
          },
          meta(payload),
        );
        return true;
      });
      if (isPhoto) await notePhoto(recorded ? messageId : null, new Date(sent.sentAt));
    }

    // Read before the lock, like the engine: the persona lives in another module.
    const delaysHours = await followUpDelays(payload, logger);
    const texts = step === null ? null : await scriptTextsOf(payload, logger);
    await uow.inTenant(payload.creatorId, async (tx) => {
      const sendable = await lockSendable(tx, payload);
      if (sendable === null) return;
      const at = meta(payload);
      const sent = await appendEvent(
        tx,
        sendable.conversation,
        {
          type: 'send_verified',
          payload: {
            conversationId: payload.conversationId,
            draftId: payload.draftId,
            idempotencyKey: payload.draftId,
            attempt,
          },
        },
        at,
      );
      await setDraftStatus(tx, sendable.draft, 'sent');
      // He has her answer: if he goes silent, she follows up (P3-10).
      await scheduleFollowUp(tx, sent, delaysHours, at);
      // The step left: the agency's messages after its media, at her delays (ADR 0112 § 9 bis).
      if (step !== null && texts !== null) {
        for (const run of afterMediaRuns(texts, at.at, step.priceMinor > 0)) {
          const target = { scriptRef: step.scriptRef, stepIndex: step.stepIndex, trigger: run.trigger };
          await tx.jobs.enqueue(
            'conversation.script_after_media',
            {
              creatorId: payload.creatorId,
              conversationId: payload.conversationId,
              correlationId: payload.correlationId,
              scriptRef: step.scriptRef,
              stepRef: step.stepRef,
              stepIndex: step.stepIndex,
              stepSentAt: at.at.toISOString(),
              trigger: run.trigger,
            },
            {
              queueName: queueNameFor(payload.conversationId),
              jobKey: afterMediaJobKey(payload.conversationId, target),
              runAt: run.runAt,
            },
          );
        }
      }
    });
    logger.info(
      { draftId: payload.draftId, bubbles: bubbles.length, scriptStep: step !== null },
      'send: verified',
    );
  }
}
