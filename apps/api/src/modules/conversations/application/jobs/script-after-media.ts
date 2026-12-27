import { DraftIdSchema, newId, type JobPayload } from '@impera/contracts';

import type {
  Clock,
  ComposeInput,
  ComposeResult,
  Conversation,
  DraftComposer,
  EventMeta,
  FanDirectory,
  JobLogger,
  ReplyHours,
  Transaction,
  UnitOfWork,
} from '../../domain/ports';
import { afterMediaIdempotencyKey } from '../../domain/rules';
import { isEntrusted } from '../entrusted';
import { appendEvent } from '../journal';

import { fanNotesOf, HISTORY_LIMIT } from './respond';

export interface ScriptAfterMediaDeps {
  readonly uow: UnitOfWork;
  readonly clock: Clock;
  readonly fans: Pick<FanDirectory, 'activeFacts' | 'platformNote'>;
  readonly composer?: DraftComposer;
  /** Her hours (P3-14): out of them the message falls, it is never put off (ADR 0112 § 9 bis). */
  readonly replyHours?: ReplyHours;
}

/** Why a message after the media falls: it no longer follows anything, or nothing may be written now. */
type Skip =
  | 'not_idle'
  | 'fan_wrote'
  | 'already_written'
  | 'care'
  | 'not_entrusted'
  | 'creator_archived'
  | 'kill_switch'
  | 'fan_blocked'
  | 'session_expired';

/**
 * The message is still owed (ADR 0112 § 9 bis): the conversation rests (`idle`: no human, no pause, no error), not in
 * care, he wrote nothing since the step left (if he did, her answer to him says what is to be said), none of it was
 * written for this step and trigger, and no gate is closed (agent off, kill switch, session). Read under the
 * conversation's lock, before and after the engine. What his run says (open, on this step, a paid step still waiting)
 * is read by the engine with the run.
 */
async function skipReason(
  tx: Transaction,
  conversation: Conversation,
  stepSentAt: Date,
  idempotencyKey: string,
): Promise<Skip | null> {
  if (conversation.state !== 'idle') return 'not_idle';
  if (conversation.careSince !== null) return 'care';
  if (conversation.lastInboundAt !== null && conversation.lastInboundAt > stepSentAt) return 'fan_wrote';
  if (await tx.drafts.existsWithKey(idempotencyKey)) return 'already_written';
  if (!(await isEntrusted(tx, conversation))) return 'not_entrusted';
  return tx.gate.blockedReason(conversation);
}

/**
 * `conversation.script_after_media` (ADR 0112 § 9 bis): « juste après », or the one nudge of a paid step he left
 * unopened or unbought, queued by `conversation.send` once the step left, at the owner's delays. Same three steps as
 * `after_sale`: read under the lock, compose outside it, re-lock and write unless something changed. It becomes a
 * draft, never a send; a replay finds its draft written. Whatever stops it (his message, a human, care, her hours, his
 * run moved on) makes it fall: it is never put off, never handed to a human.
 */
export function createScriptAfterMediaJob({ uow, clock, fans, composer, replyHours }: ScriptAfterMediaDeps) {
  return async (payload: JobPayload<'conversation.script_after_media'>, logger: JobLogger): Promise<void> => {
    const stepSentAt = new Date(payload.stepSentAt);
    const idempotencyKey = afterMediaIdempotencyKey(payload.conversationId, payload);
    const trace = { trigger: payload.trigger, stepIndex: payload.stepIndex };
    if (composer === undefined) {
      logger.info(trace, 'script_after_media: no engine');
      return;
    }

    const draftId = newId(DraftIdSchema);
    const read = await uow.inTenant(payload.creatorId, async (tx) => {
      const conversation = await tx.conversations.lock(payload.conversationId);
      if (conversation === null) return null;
      const skip = await skipReason(tx, conversation, stepSentAt, idempotencyKey);
      if (skip !== null) {
        logger.info({ ...trace, why: skip }, 'script_after_media: falls');
        return null;
      }
      return {
        conversation,
        history: await tx.messages.history(conversation.id, HISTORY_LIMIT),
        stats: await tx.messages.fanStats(conversation.fanId, clock.now()),
        scriptRun: await tx.scriptRuns.latest(conversation.id),
      };
    });
    if (read === null) return;

    const notes = await fans.activeFacts(read.conversation.creatorId, read.conversation.fanId);
    const platformNote = await fans.platformNote(read.conversation.creatorId, read.conversation.fanId);
    const hours = replyHours === undefined ? null : await replyHours.of(read.conversation.creatorId);
    const input: ComposeInput = {
      creatorId: read.conversation.creatorId,
      conversationId: read.conversation.id,
      fanId: read.conversation.fanId,
      draftId,
      correlationId: payload.correlationId,
      now: clock.now(),
      platformAccountId: read.conversation.platformAccountId,
      platformConversationId: read.conversation.platformConversationId,
      history: read.history,
      fan: { ...read.stats, ...fanNotesOf(notes, read.history, platformNote) },
      afterMedia: {
        trigger: payload.trigger,
        scriptRef: payload.scriptRef,
        stepRef: payload.stepRef,
        stepIndex: payload.stepIndex,
        stepSentAt,
      },
      scriptRun: read.scriptRun?.run ?? null,
      ...(hours !== null && { hours: hours.hours, exceptions: hours.exceptions }),
    };

    let result: ComposeResult;
    try {
      result = await composer.compose(input);
    } catch (error) {
      // No model reachable: a message after the media is no emergency, it falls.
      logger.warn(
        { err: error instanceof Error ? error.name : 'unknown' },
        'script_after_media: composer failed',
      );
      return;
    }
    if (result.kind !== 'draft') {
      logger.info(
        { ...trace, reason: result.reason, detail: result.detail },
        'script_after_media: not written',
      );
      return;
    }
    const draft = result;

    await uow.inTenant(payload.creatorId, async (tx) => {
      const conversation = await tx.conversations.lock(payload.conversationId);
      if (conversation === null) return;
      const skip = await skipReason(tx, conversation, stepSentAt, idempotencyKey);
      if (skip !== null) {
        logger.info({ ...trace, why: skip }, 'script_after_media: falls');
        return;
      }
      const at: EventMeta = { actor: 'system', correlationId: payload.correlationId, at: clock.now() };
      await tx.drafts.insert({
        id: draftId,
        conversationId: conversation.id,
        idempotencyKey,
        createdAt: at.at,
        bubbles: draft.bubbles,
        softViolations: draft.softViolations,
        ...(draft.retried !== undefined && { retried: draft.retried }),
        ...(draft.cleared !== undefined && { cleared: draft.cleared }),
        ...(draft.voice !== undefined && { voice: draft.voice }),
        ...(draft.personaVersionId !== undefined && { personaVersionId: draft.personaVersionId }),
        facts: [],
      });
      await appendEvent(
        tx,
        conversation,
        { type: 'draft_created', payload: { draftId, status: 'pending' } },
        { ...at, actor: 'ai' },
      );
      logger.info(
        { ...trace, draftId, bubbles: draft.bubbles.length, costUsd: draft.costUsd },
        'script_after_media: draft created',
      );
    });
  };
}
