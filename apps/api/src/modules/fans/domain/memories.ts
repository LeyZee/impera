import {
  FAN_MEMORY,
  type ConversationId,
  WITHHELD_MEMORY_SUMMARY,
  type FanFlags,
  type FanMemoryWrite,
  type FanThreadKind,
  type MessageId,
} from '@impera/contracts';

/**
 * Her memory of each fan (ADR 0198): a memory per evening of a conversation, and the threads to take up again. The
 * rules are code's (rule 3): a thread rests on a message of the right author, closes only a thread of his, expires.
 */

const DAY_MS = 86_400_000;

/** A memory as stored (`fan_memories`). */
export interface StoredMemory {
  readonly id: string;
  readonly conversationId: ConversationId;
  readonly throughMessageId: MessageId;
  readonly startedAt: Date;
  readonly endedAt: Date;
  readonly summary: string;
  readonly tone: string;
  readonly keywords: readonly string[];
}

/** A thread still open (`fan_threads`, `closed_at` null). */
export interface OpenThread {
  readonly id: string;
  readonly kind: FanThreadKind;
  readonly text: string;
  readonly dueOn: string | null;
  readonly expiresAt: Date;
  readonly createdAt: Date;
}

/** A message of the evening the memory was written from, numbered as the brain read it. */
export interface MemorySource {
  readonly number: number;
  readonly messageId: MessageId;
  readonly from: 'fan' | 'creator';
  readonly at: Date;
}

/** What the brain wrote, checked: the memory, the threads it opens with their message, the threads it closes. */
export interface MemoryToKeep {
  readonly conversationId: ConversationId;
  readonly fromMessageId: MessageId;
  readonly throughMessageId: MessageId;
  readonly startedAt: Date;
  readonly endedAt: Date;
  readonly summary: string;
  readonly tone: string;
  readonly keywords: readonly string[];
  readonly promptHash: string;
  readonly threads: readonly {
    readonly kind: FanThreadKind;
    readonly text: string;
    readonly sourceMessageId: MessageId;
    readonly dueOn: string | null;
    readonly expiresAt: Date;
  }[];
  /** Ids of his open threads the memory closes. */
  readonly closes: readonly string[];
  /** Threads left out by the rules, counted for the log, never their text. */
  readonly dropped: number;
}

/** What the brain gets of her memory before writing the next (ADR 0198 § 2.4). */
export interface MemoryForWriter {
  /** Where the next memory of the conversation starts after: the last message the latest one covers. */
  readonly after: MessageId | null;
  /** Her last memories, oldest first, one line each. */
  readonly earlier: readonly string[];
  /** His open threads, numbered from 1 in this order: what `closed` names. */
  readonly openThreads: readonly { readonly id: string; readonly text: string }[];
}

const startOfUtcDay = (at: Date): number => Date.UTC(at.getUTCFullYear(), at.getUTCMonth(), at.getUTCDate());

/**
 * When a thread leaves what she reads (§ 3.3): its date plus `graceDays`, a date too far or past being no date, or
 * `undatedDays` after the evening. `dueOn` comes back `null` when it is not a date to keep.
 */
export function threadExpiry(
  dueOn: string | null,
  endedAt: Date,
): { readonly dueOn: string | null; readonly expiresAt: Date } {
  const undated = { dueOn: null, expiresAt: new Date(endedAt.getTime() + FAN_MEMORY.undatedDays * DAY_MS) };
  if (dueOn === null) return undated;
  const due = Date.parse(`${dueOn}T00:00:00Z`);
  if (Number.isNaN(due) || new Date(due).toISOString().slice(0, 10) !== dueOn) return undated;
  const today = startOfUtcDay(endedAt);
  // The day before is still his (time zones); further back, or beyond `dueMaxDays`, it is not the thread's date.
  if (due < today - DAY_MS || due > today + FAN_MEMORY.dueMaxDays * DAY_MS) return undated;
  return { dueOn, expiresAt: new Date(due + (FAN_MEMORY.graceDays + 1) * DAY_MS) };
}

/** What only the two of them share has no date: it is kept `sharedDays` after the evening. */
function sharedExpiry(endedAt: Date): { readonly dueOn: null; readonly expiresAt: Date } {
  return { dueOn: null, expiresAt: new Date(endedAt.getTime() + FAN_MEMORY.sharedDays * DAY_MS) };
}

/** His life rests on a message of his, her promise on one of hers; a joke or a nickname they share, on either. */
function byRightAuthor(kind: FanThreadKind, from: MemorySource['from']): boolean {
  if (kind === 'shared') return true;
  return from === (kind === 'his_life' ? 'fan' : 'creator');
}

/** Lower-cased, trimmed, each once, in the brain's order. */
function keywordsOf(keywords: readonly string[]): string[] {
  const seen = new Set<string>();
  for (const keyword of keywords) {
    const kept = keyword.trim().toLowerCase().replace(/\s+/g, ' ');
    if (kept !== '') seen.add(kept);
  }
  return [...seen].slice(0, FAN_MEMORY.keywordsMax);
}

/**
 * The brain's memory checked against the evening it read (§ 3.2, § 3.4): a thread is kept only on a message of the
 * evening by the right author (his life on his, her promise on hers), each text once; a closed number names one of the
 * open threads it was given, never anything else.
 */
export function checkedMemory(
  write: FanMemoryWrite,
  evening: {
    readonly conversationId: ConversationId;
    readonly sources: readonly MemorySource[];
    /** The ids of the open threads the brain was given, in their numbered order. */
    readonly openThreadIds: readonly string[];
    readonly promptHash: string;
  },
): MemoryToKeep | null {
  const first = evening.sources[0];
  const last = evening.sources.at(-1);
  if (first === undefined || last === undefined) return null;
  const byNumber = new Map(evening.sources.map((source) => [source.number, source]));
  const texts = new Set<string>();
  let dropped = 0;
  const threads: MemoryToKeep['threads'][number][] = [];
  for (const thread of write.threads) {
    const source = byNumber.get(thread.message);
    const text = thread.text.trim().replace(/\s+/g, ' ');
    if (source === undefined || !byRightAuthor(thread.kind, source.from) || texts.has(text.toLowerCase())) {
      dropped += 1;
      continue;
    }
    texts.add(text.toLowerCase());
    threads.push({
      kind: thread.kind,
      text,
      sourceMessageId: source.messageId,
      ...(thread.kind === 'shared' ? sharedExpiry(last.at) : threadExpiry(thread.dueOn, last.at)),
    });
  }
  const closes = [
    ...new Set(
      write.closed.flatMap((number) => {
        const id = evening.openThreadIds[number - 1];
        return id === undefined ? [] : [id];
      }),
    ),
  ];
  return {
    conversationId: evening.conversationId,
    fromMessageId: first.messageId,
    throughMessageId: last.messageId,
    startedAt: first.at,
    endedAt: last.at < first.at ? first.at : last.at,
    summary: write.summary.trim(),
    tone: write.tone.trim(),
    keywords: keywordsOf(write.keywords),
    promptHash: evening.promptHash,
    threads,
    closes,
    dropped,
  };
}

/** « aujourd'hui », « hier », « il y a 3 jours »: how long ago, in whole days, as she would say it. */
export function daysAgo(at: Date, now: Date): string {
  const days = Math.max(0, Math.floor((startOfUtcDay(now) - startOfUtcDay(at)) / DAY_MS));
  if (days === 0) return 'ce jour';
  if (days === 1) return 'hier';
  return `il y a ${String(days)} jours`;
}

/** `2026-12-14` → `14/12`. */
const dayMonth = (day: string): string => `${day.slice(8, 10)}/${day.slice(5, 7)}`;

/** One line of a thread, as she reads it. */
export function threadLine(thread: Pick<OpenThread, 'kind' | 'text' | 'dueOn'>): string {
  const due = thread.dueOn === null ? '' : ` (prévu le ${dayMonth(thread.dueOn)})`;
  if (thread.kind === 'shared') return `Entre vous : ${thread.text}`;
  return thread.kind === 'his_life'
    ? `À reprendre : ${thread.text}${due}`
    : `Tu lui as dit : ${thread.text}${due}`;
}

/** One line of a memory, as she reads it. */
export function memoryLine(memory: Pick<StoredMemory, 'summary' | 'tone' | 'endedAt'>, now: Date): string {
  const tone = memory.tone === '' ? '' : ` (ton : ${memory.tone})`;
  return `Souvenir, ${daysAgo(memory.endedAt, now)} : ${memory.summary}${tone}`;
}

/** His threads still worth taking up at `now`, the newest first, `limit` at most. */
export function liveThreads(threads: readonly OpenThread[], now: Date, limit: number): OpenThread[] {
  return threads
    .filter((thread) => thread.expiresAt.getTime() > now.getTime())
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
    .slice(0, limit);
}

/**
 * What she reads before answering (ADR 0198 § 4.1): his open threads first, then her last memories, oldest first.
 * Nothing when there is neither.
 */
export function memoryLines(
  memories: readonly StoredMemory[],
  threads: readonly OpenThread[],
  now: Date,
): string[] {
  const recent = memories
    .filter((memory) => memory.summary !== WITHHELD_MEMORY_SUMMARY)
    .sort((a, b) => b.endedAt.getTime() - a.endedAt.getTime())
    .slice(0, FAN_MEMORY.memoriesInContext)
    .reverse();
  const shared = threads.filter((thread) => thread.kind === 'shared');
  const toTakeUp = threads.filter((thread) => thread.kind !== 'shared');
  return [
    ...liveThreads(toTakeUp, now, FAN_MEMORY.openThreadsInContext).map(threadLine),
    ...liveThreads(shared, now, FAN_MEMORY.sharedInContext).map(threadLine),
    ...recent.map((memory) => memoryLine(memory, now)),
  ];
}

/**
 * Her memories of him are not given to her while his age is in doubt, at any level, nor once he is reported a minor
 * (ADR 0198 § 4.4, revue Sécurité du 10/12): an evening of his would pull her where she must not go. They are kept,
 * never read, and go with the yearly purge; a lifted doubt gives them back.
 */
export function memoryWithheld(flags: FanFlags): boolean {
  return flags.ageDisputed !== undefined || flags.minorReport !== undefined;
}

/** Storage of her memories of each fan (ADR 0198), under her tenant. */
export interface MemoryStore {
  /** The last message the latest memory of this conversation covers; `null` before any. */
  lastThrough(creatorId: string, conversationId: string): Promise<MessageId | null>;
  /** Her memories of him, the newest first, `limit` at most. */
  recent(creatorId: string, fanId: string, limit: number): Promise<StoredMemory[]>;
  /** His threads not closed and not expired at `now`. */
  openThreads(creatorId: string, fanId: string, now: Date): Promise<OpenThread[]>;
  /**
   * Writes the memory, its threads and the closing of those it takes up, at once. `null` when the same memory (the
   * conversation and its last message) is already there: a replay writes nothing.
   */
  keep(
    creatorId: string,
    fanId: string,
    memory: MemoryToKeep,
    at: Date,
  ): Promise<{ readonly id: string } | null>;
}
