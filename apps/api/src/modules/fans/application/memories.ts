import {
  FAN_MEMORY,
  WITHHELD_MEMORY_SUMMARY,
  type ConversationId,
  type CreatorId,
  type FanFlags,
  type FanId,
  type FanMemoryWrite,
} from '@impera/contracts';

import {
  checkedMemory,
  liveThreads,
  memoryLine,
  memoryLines,
  memoryWithheld,
  threadLine,
  type MemoryForWriter,
  type MemorySource,
  type MemoryStore,
} from '../domain/memories';

/** Her memory of each fan (ADR 0198), as the other modules use it. */
export interface FanMemoryService {
  /** What the next memory of a conversation reads of the ones before, and where it starts after. */
  memoryForWriter(
    creatorId: CreatorId,
    fanId: FanId,
    conversationId: ConversationId,
    now: Date,
  ): Promise<MemoryForWriter>;
  /**
   * The brain's memory of an evening, checked (a thread on a message of the right author, a closing of his own open
   * thread) and written at once. `kept` false on a replay: the same memory is already there.
   */
  keepMemory(
    creatorId: CreatorId,
    fanId: FanId,
    write: FanMemoryWrite,
    evening: {
      readonly conversationId: ConversationId;
      readonly sources: readonly MemorySource[];
      readonly openThreadIds: readonly string[];
      readonly promptHash: string;
    },
    at: Date,
  ): Promise<{
    readonly kept: boolean;
    readonly threads: number;
    readonly closed: number;
    readonly dropped: number;
  }>;
  /**
   * What she reads before answering him (§ 4.1): his open threads, then her last memories; none when neither, and none
   * while his age is in doubt or he is reported a minor (§ 4.4).
   */
  memoryLines(creatorId: CreatorId, fanId: FanId, now: Date): Promise<string[]>;
}

export function createFanMemoryService(
  store: MemoryStore,
  flags: { read(creatorId: CreatorId, fanId: FanId): Promise<FanFlags> },
): FanMemoryService {
  return {
    async memoryForWriter(creatorId, fanId, conversationId, now) {
      const [after, recent, open] = [
        await store.lastThrough(creatorId, conversationId),
        await store.recent(creatorId, fanId, FAN_MEMORY.memoriesInContext),
        await store.openThreads(creatorId, fanId, now),
      ];
      return {
        after,
        earlier: recent
          .filter((memory) => memory.summary !== WITHHELD_MEMORY_SUMMARY)
          .reverse()
          .map((memory) => memoryLine(memory, now)),
        openThreads: liveThreads(open, now, FAN_MEMORY.openThreadsToWriter).map((thread) => ({
          id: thread.id,
          text: threadLine(thread),
        })),
      };
    },

    async keepMemory(creatorId, fanId, write, evening, at) {
      const memory = checkedMemory(write, evening);
      if (memory === null) return { kept: false, threads: 0, closed: 0, dropped: write.threads.length };
      const written = await store.keep(creatorId, fanId, memory, at);
      return {
        kept: written !== null,
        threads: written === null ? 0 : memory.threads.length,
        closed: written === null ? 0 : memory.closes.length,
        dropped: memory.dropped,
      };
    },

    async memoryLines(creatorId, fanId, now) {
      if (memoryWithheld(await flags.read(creatorId, fanId))) return [];
      const [recent, open] = [
        await store.recent(creatorId, fanId, FAN_MEMORY.memoriesInContext),
        await store.openThreads(creatorId, fanId, now),
      ];
      return memoryLines(recent, open, now);
    },
  };
}
