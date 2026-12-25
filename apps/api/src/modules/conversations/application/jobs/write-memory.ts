import { FAN_MEMORY, type JobPayload } from '@impera/contracts';

import type { Clock, FanDirectory, JobLogger, MemoryWriter, UnitOfWork } from '../../domain/ports';

export interface WriteMemoryDeps {
  readonly uow: UnitOfWork;
  readonly clock: Clock;
  readonly fans: Pick<FanDirectory, 'cardLines' | 'memoryForWriter' | 'keepMemory'>;
  readonly writer: MemoryWriter;
  /** `FAN_MEMORY` (ADR 0198 § 8): off, nothing is read and nothing is written. */
  readonly on: boolean;
}

/**
 * `fans.refresh_summary` (ADR 0198 § 2): when the conversation has been quiet `FAN_MEMORY.quietHours`, her memory of
 * the evening. It reads the messages after the last memory of the conversation, the newest `FAN_MEMORY.window` at most;
 * fewer than `FAN_MEMORY.minMessages`, or none of his, it writes nothing and moves nothing. A conversation `barred` (a
 * doubt on his age, a block, nothing to be written to him) has no memory, as its card is not read (revue Sécurité du
 * 06/12). Budget at its alert: not written, the next evening takes them. No model answered, or its memory was cut:
 * logged and failed, the queue tries again (`JOB_MAX_ATTEMPTS`) and a spent job shows in her health. Replayed, the same memory is
 * found already there. Only counts and codes are logged, never a word of his or of the memory.
 */
export function createWriteMemoryJob({ uow, clock, fans, writer, on }: WriteMemoryDeps) {
  return async (payload: JobPayload<'fans.refresh_summary'>, logger: JobLogger): Promise<void> => {
    if (!on) {
      logger.info({}, 'write_memory: her memory of the fans is off (FAN_MEMORY)');
      return;
    }
    const { creatorId, conversationId, fanId } = payload;
    const now = clock.now();
    const before = await fans.memoryForWriter(creatorId, fanId, conversationId, now);
    const evening = await uow.inTenant(creatorId, async (tx) => {
      const conversation = await tx.conversations.lock(conversationId);
      if (conversation?.fanId !== fanId) return null;
      if (await tx.cardReads.barred(conversationId)) return 'barred';
      return tx.cardReads.evening(conversationId, before.after, FAN_MEMORY.window);
    });
    if (evening === null) {
      logger.info({}, 'write_memory: nothing of his to remember');
      return;
    }
    if (evening === 'barred') {
      logger.info({}, 'write_memory: left out of her memory');
      return;
    }
    if (evening.length < FAN_MEMORY.minMessages) {
      logger.info({ messages: evening.length }, 'write_memory: too short an evening, it joins the next');
      return;
    }
    const messages = evening.map((message, index) => ({ ...message, number: index + 1 }));
    const result = await writer.write({
      creatorId,
      conversationId,
      card: await fans.cardLines(creatorId, fanId),
      earlier: before.earlier,
      openThreads: before.openThreads.map((thread, index) => ({ number: index + 1, text: thread.text })),
      messages: messages.map(({ number, from, text, at }) => ({ number, from, text, at })),
    });
    if (!result.ok && result.reason === 'budget') {
      logger.warn({ reason: result.reason }, 'write_memory: not written, the next evening takes them');
      return;
    }
    if (!result.ok) {
      // A cut or failed memory is never lost in silence (coordinateur 25/12): it is logged with what each model did,
      // and the job fails so the queue tries again (`JOB_MAX_ATTEMPTS`); spent, it shows in her health on the
      // Dashboard. Nothing moved: the next evening reads these messages again.
      logger.warn(
        { reason: result.reason, outcomes: result.outcomes },
        'write_memory: not written, tried again',
      );
      throw new Error(`write_memory: not written (${result.outcomes.join(', ') || result.reason})`);
    }
    const kept = await fans.keepMemory(
      creatorId,
      fanId,
      result.write,
      {
        conversationId,
        sources: messages.map(({ number, id, from, at }) => ({ number, messageId: id, from, at })),
        openThreadIds: before.openThreads.map((thread) => thread.id),
        promptHash: result.promptHash,
      },
      now,
    );
    logger.info(
      { messages: messages.length, ...kept, withheld: result.withheld },
      'write_memory: her memory of the evening',
    );
  };
}
