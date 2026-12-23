import { z } from 'zod';

/**
 * Her memory of each fan (ADR 0198): a memory per evening of a conversation, and the threads to take up again. The
 * numbers are technical bounds of the memory, never the agency's method (rule 8 bis): none is a price, a delay of a
 * sale or a count of a script.
 */
export const FAN_MEMORY = {
  /** An evening ends when the conversation has been quiet this long: his last message pushes the memory this far. */
  quietHours: 6,
  /** The memory reads at most this many messages, the newest; without a memory yet, only these (no catch-up, § 2.2). */
  window: 120,
  /** Fewer messages than this since the last memory: nothing is written, they join the next evening. */
  minMessages: 6,
  /** The memory's few sentences. */
  summaryMax: 600,
  /** The tone of the evening, a few words. */
  toneMax: 120,
  keywordsMax: 8,
  keywordMax: 40,
  /** Threads a memory opens, at most. */
  threadsPerMemory: 5,
  threadMax: 200,
  /** A dated thread is kept until its date plus these days. */
  graceDays: 2,
  /** A date further than this is not a thread's date: the thread is undated. */
  dueMaxDays: 90,
  /** An undated thread is kept this long. */
  undatedDays: 14,
  /** Something only the two of them share (a joke, a nickname) is kept this long: weeks, not days. */
  sharedDays: 60,
  /** What she reads before answering: her last memories, her open threads. */
  memoriesInContext: 3,
  openThreadsInContext: 5,
  /** And what only the two of them share, at most. */
  sharedInContext: 5,
  /** Threads given numbered to the next memory, to close those taken up. */
  openThreadsToWriter: 10,
  /** « Notre histoire » is rewritten every this many memories (lot 2). */
  storyEvery: 3,
} as const;

/**
 * The summary code writes when nothing of the brain's summary could be kept (ADR 0198 § 3.6): the evening is marked
 * read, so it is never read and paid again, and the memory is never given to her.
 */
export const WITHHELD_MEMORY_SUMMARY = 'Soirée sans souvenir gardé.';

/**
 * The kinds of a thread, a closed list (ADR 0198 § 3): his life to ask about again, what she said she would do, or
 * what only the two of them share, a joke or a nickname to come back to (Charles 23/12/2026).
 */
export const FanThreadKindSchema = z.enum(['his_life', 'her_promise', 'shared']);
export type FanThreadKind = z.infer<typeof FanThreadKindSchema>;

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/**
 * What the brain writes at the end of an evening (`brain/fan-memory`): the memory, the threads it opens, each on the
 * number of the message it rests on, and the numbers of the open threads it closes. Code checks every citation.
 */
export const FanMemoryWriteSchema = z
  .object({
    summary: z.string().trim().min(1).max(FAN_MEMORY.summaryMax),
    tone: z.string().trim().max(FAN_MEMORY.toneMax),
    keywords: z.array(z.string().trim().min(1).max(FAN_MEMORY.keywordMax)).max(FAN_MEMORY.keywordsMax),
    threads: z
      .array(
        z
          .object({
            kind: FanThreadKindSchema,
            text: z.string().trim().min(1).max(FAN_MEMORY.threadMax),
            message: z.number().int().min(1),
            dueOn: z.string().regex(DAY).nullable(),
          })
          .strict(),
      )
      .max(FAN_MEMORY.threadsPerMemory),
    closed: z.array(z.number().int().min(1)).max(FAN_MEMORY.openThreadsToWriter),
  })
  .strict();
export type FanMemoryWrite = z.infer<typeof FanMemoryWriteSchema>;
