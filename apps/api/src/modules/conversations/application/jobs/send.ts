import {
  DomainError,
  MessageIdSchema,
  newId,
  queueNameFor,
  type DraftStatus,
  type JobPayload,
  type MessageAuthor,
  type SendResult,
} from '@impera/contracts';

import { BLOCKED_EXPIRY_REASONS, SendRefused, stepCutExpiryReason } from '../../domain/errors';
import type {
  Clock,
  Conversation,
  Draft,
  EventMeta,
  FollowUpPlan,
  JobLogger,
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
  canSend,
  fanAwaitsAnswer,
  GUARD_HISTORY_MESSAGES,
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
}

interface Sendable {
  readonly conversation: Conversation;
  readonly draft: Draft;
}

const SENDABLE: readonly DraftStatus[] = ['approved', 'edited'];
/** Reveal sells in euros: a step's price is in cents (ADR 0098 § 5). */
const STEP_CURRENCY = 'EUR';
/** Why a draft falls when the live look finds a message our copy did not have yet. */
const OVERTAKEN = 'Quelqu’un a écrit sur la plateforme juste avant l’envoi';

/**
 * `conversation.send` (message-flow.md §3), on the conversation's serial queue. Sends the approved bubbles one by
 * one, each with its own idempotency key, and records every step. Before each bubble it re-checks invariant 3: a
 * fan message or a takeover since the approval expires the draft and stops the send. A retry resumes after the
 * bubbles already recorded; an unknown outcome is checked with `verifySent` before trying again.
 */
export function createSendJob({ uow, clock, sender, followUps, typing, scriptTexts }: SendDeps) {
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
    beforeSending: false | 'start' | 'bubble' | 'step' = false,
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
    // ADR 0209: the owner's individual choice applies to her words and her script, even mid-reply.
    const agentPart = beforeSending === 'step' || (beforeSending === 'bubble' && draft.status !== 'edited');
    const excluded =
      agentPart &&
      blocked === null &&
      !muted &&
      tx.audience !== undefined &&
      (await tx.audience.of(conversation.fanId)).excluded;
    if (blocked === null && !muted && !excluded && canSend(check)) return { conversation, draft };
    const at = meta(payload);
    const reason = excluded
      ? 'Fan retiré de Lyah'
      : muted
        ? AGE_MUTED_REASON
        : blocked === null
          ? 'Plus valable à l’envoi'
          : BLOCKED_EXPIRY_REASONS[blocked];
    // Stopped before anything answered the fan: the conversation waits again, so the resume answers him (MOT-03);
    // a fan blocked waits for nothing.
    const leavesFanWaiting =
      (excluded || (blocked !== null && blocked !== 'fan_blocked')) && fanAwaitsAnswer(conversation);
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

  /**
   * Whether someone wrote on the platform since the draft was made and our copy does not know it yet: a chatter who
   * answered him there, or the fan himself. An automation is not an answer, and what we know was weighed at approval.
   */
  async function checkPlatform(
    { conversation, draft }: Sendable,
    payload: JobPayload<'conversation.send'>,
    logger: JobLogger,
  ): Promise<'current' | 'changed' | 'unreadable'> {
    if (sender.messagesSince === undefined) return 'current';
    try {
      const live = (await sender.messagesSince(conversation, draft.createdAt)).filter(
        (message) =>
          message.direction === 'inbound' || (message.author === 'human' && message.origin === undefined),
      );
      if (live.length === 0) return 'current';
      const known = await uow.inTenant(payload.creatorId, (tx) =>
        tx.messages.history(conversation.id, GUARD_HISTORY_MESSAGES),
      );
      const ids = new Set(known.map((message) => message.platformMessageId));
      return live.some((message) => !ids.has(message.ref.id)) ? 'changed' : 'current';
    } catch (error) {
      if (error instanceof SendRefused) throw error;
      logger.warn(
        { draftId: payload.draftId, err: error instanceof Error ? error.name : 'unknown' },
        'send: platform not read again before the send',
      );
      return 'unreadable';
    }
  }

  /** Check after the typing pause, outside the transaction. A failed read must never authorize a send. */
  async function mayContinue(
    start: Sendable,
    payload: JobPayload<'conversation.send'>,
    logger: JobLogger,
    attempt: number,
  ): Promise<boolean> {
    const result = await checkPlatform(start, payload, logger);
    if (result === 'current') return true;
    // Allow one retry with the worker's backoff. On a resumed job, prefer a person to a late reply.
    if (result === 'unreadable' && attempt === 1) throw new Error('Conversation read unavailable');

    const reason =
      result === 'changed'
        ? OVERTAKEN
        : 'Impossible de relire la conversation. Vérifie les derniers messages sur la plateforme avant de répondre.';
    await uow.inTenant(payload.creatorId, async (tx) => {
      const sendable = await lockSendable(tx, payload);
      if (sendable === null) return;
      const at = meta(payload);
      const expired = await appendEvent(
        tx,
        sendable.conversation,
        {
          type: 'draft_expired',
          payload: { draftId: sendable.draft.id, status: 'expired', reason },
        },
        at,
      );
      await setDraftStatus(tx, sendable.draft, 'expired', { decidedBy: null, at: at.at });
      if (result === 'unreadable') {
        await appendEvent(
          tx,
          expired,
          {
            type: 'handoff_requested',
            payload: { conversationId: expired.id, cause: 'other', reason, detail: ['platform_unreadable'] },
          },
          at,
        );
      }
    });
    return false;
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

  /** A definitive refusal or an exhausted job must leave `sending` so a person sees the failure. */
  async function closeFailedSend(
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
        'send: failed send not closed',
      );
      if (error instanceof SendRefused) throw closing;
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
      if (error instanceof SendRefused) {
        await closeFailedSend(payload, logger, attempt, error);
        logger.warn({ draftId: payload.draftId, attempt, code: error.code, isFinal: true }, 'send: failed');
        return;
      }
      if (attempt >= MAX_SEND_ATTEMPTS) await closeFailedSend(payload, logger, attempt, error);
      throw error;
    }
  };

  async function sendDraft(
    payload: JobPayload<'conversation.send'>,
    logger: JobLogger,
    attempt: number,
  ): Promise<void> {
    const start = await uow.inTenant(payload.creatorId, async (tx) => {
      const sendable = await lockSendable(tx, payload, 'start');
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
    const total = bubbles.length + (step === null ? 0 : 1);

    for (let index = start.alreadySent; index < total; index += 1) {
      const isStep = step !== null && index === bubbles.length;
      const idempotencyKey = isStep ? step.idempotencyKey : bubbleIdempotencyKey(payload.draftId, index);
      const text = isStep ? '' : (bubbles[index] ?? '');
      const pause = index > 0 && !isStep ? (typingMs[index] ?? 0) : 0;
      if (pause > 0 && typing !== undefined) await typing.wait(pause);
      // A manual withdrawal takes precedence even if the platform read would fail. Check again after the read.
      if (sender.messagesSince !== undefined && (isStep || author === 'ai')) {
        const eligible = await uow.inTenant(payload.creatorId, (tx) =>
          lockSendable(tx, payload, isStep ? 'step' : 'bubble'),
        );
        if (eligible === null) return;
      }
      if (!(await mayContinue(start, payload, logger, attempt))) return;
      const conversation = await uow.inTenant(payload.creatorId, async (tx) => {
        const sendable = await lockSendable(tx, payload, isStep ? 'step' : 'bubble');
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
      await uow.inTenant(payload.creatorId, async (tx) => {
        const conversationNow = await lockConversation(tx, payload.conversationId);
        const messageId = newId(MessageIdSchema);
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
        if (!isNew) return;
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
      });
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
