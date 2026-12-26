import {
  FAN_MEMORY,
  FactCategorySchema,
  FanThreadKindSchema,
  StoredFactKindSchema,
  type KycSlot,
} from '@impera/contracts';
import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  date,
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  real,
  text,
  unique,
  uuid,
  type AnyPgColumn,
} from 'drizzle-orm/pg-core';

import { user } from './auth';
import {
  closedToCreator,
  createdAt,
  creatorReadsOnly,
  enumCheck,
  enumText,
  id,
  tenantPolicy,
  timestampTz,
} from './columns';
import { conversations, messages } from './conversations';
import { fans } from './fans';
import { creators } from './tenancy';

/** What she knows about each fan (module `fans`): facts and summaries, tied to the message they came from. */

/** Append-only: a new fact supersedes the old one (`superseded_by`), history is kept. */
export const fanFacts = pgTable(
  'fan_facts',
  {
    id: id(),
    creatorId: uuid('creator_id')
      .notNull()
      .references(() => creators.id),
    fanId: uuid('fan_id')
      .notNull()
      .references(() => fans.id),
    category: enumText('category').notNull(),
    key: text('key').notNull(),
    value: text('value').notNull(),
    kind: enumText('kind').notNull(),
    confidence: real('confidence').notNull(),
    sourceMessageId: uuid('source_message_id').references((): AnyPgColumn => messages.id),
    observedAt: timestampTz('observed_at').notNull(),
    expiresAt: timestampTz('expires_at'),
    supersededBy: uuid('superseded_by').references((): AnyPgColumn => fanFacts.id),
    /** The chatter who wrote a `noted` value on the fan's card (ADR 0085 § 5); null for every other kind. */
    notedBy: text('noted_by').references(() => user.id),
    createdAt: createdAt(),
  },
  (t) => [
    enumCheck('fan_facts', t.category, FactCategorySchema.options),
    enumCheck('fan_facts', t.kind, StoredFactKindSchema.options),
    // A chatter's value names its author, and no other value does (ADR 0085 § 5, § 12).
    check('fan_facts_noted_by_check', sql`(${t.kind} = 'noted') = (${t.notedBy} is not null)`),
    check('fan_facts_confidence_check', sql`${t.confidence} between 0 and 1`),
    index('fan_facts_active_idx')
      .on(t.fanId)
      .where(sql`${t.supersededBy} is null`),
    tenantPolicy(t.creatorId),
    ...creatorReadsOnly(),
  ],
);

/**
 * The note the team writes about a fan on the platform, copied (ADR 0018, avenant du 25/12/2026): one per fan, replaced
 * when it changes there, empty once emptied there. The agency's words: a creator's account never reads them (ADR 0063).
 * Purged with his facts.
 */
export const fanPlatformNotes = pgTable(
  'fan_platform_notes',
  {
    fanId: uuid('fan_id').primaryKey(),
    creatorId: uuid('creator_id')
      .notNull()
      .references(() => creators.id),
    text: text('text').notNull(),
    /** When Impera last saw it change. */
    changedAt: timestampTz('changed_at').notNull(),
    /** The canvas lines a person settled on his sheet, by slot, word for word: a line written anew there counts again. */
    setAside: jsonb('set_aside').$type<Partial<Record<KycSlot, string>>>().notNull().default({}),
  },
  (t) => [
    foreignKey({
      name: 'fan_platform_notes_fan_fk',
      columns: [t.fanId, t.creatorId],
      foreignColumns: [fans.id, fans.creatorId],
    }),
    check('fan_platform_notes_text_check', sql`char_length(${t.text}) <= 4000`),
    tenantPolicy(t.creatorId),
    closedToCreator(),
  ],
);

/**
 * Where a fan stands on the platform, as last read there (ADR 0018, avenant « présence » du 25/12/2026): blocked by her
 * side, and when he was last seen on it. One per fan. Closed to a creator's account, as the note; purged with his facts.
 */
export const fanPlatformPresence = pgTable(
  'fan_platform_presence',
  {
    fanId: uuid('fan_id').primaryKey(),
    creatorId: uuid('creator_id')
      .notNull()
      .references(() => creators.id),
    blocked: boolean('blocked').notNull(),
    /** `null` while the platform never said it. */
    lastOnlineAt: timestampTz('last_online_at'),
    /** When Impera last read it: what it says is true up to then. */
    readAt: timestampTz('read_at').notNull(),
  },
  (t) => [
    foreignKey({
      name: 'fan_platform_presence_fan_fk',
      columns: [t.fanId, t.creatorId],
      foreignColumns: [fans.id, fans.creatorId],
    }),
    tenantPolicy(t.creatorId),
    closedToCreator(),
  ],
);

export const fanSummaries = pgTable(
  'fan_summaries',
  {
    id: id(),
    creatorId: uuid('creator_id')
      .notNull()
      .references(() => creators.id),
    fanId: uuid('fan_id')
      .notNull()
      .references(() => fans.id),
    version: integer('version').notNull(),
    content: text('content').notNull(),
    basedOnMessageId: uuid('based_on_message_id').references((): AnyPgColumn => messages.id),
    createdAt: createdAt(),
  },
  (t) => [
    unique('fan_summaries_fan_version_unique').on(t.fanId, t.version),
    tenantPolicy(t.creatorId),
    ...creatorReadsOnly(),
  ],
);

/**
 * Her memory of an evening with a fan (ADR 0198 § 2): written by the brain when the conversation goes quiet, from the
 * messages after the last memory of the conversation. Never changed; unique per conversation and last message covered,
 * so a replayed job writes nothing twice. Purged with his facts (`fans.purge_facts`).
 */
export const fanMemories = pgTable(
  'fan_memories',
  {
    id: id(),
    creatorId: uuid('creator_id')
      .notNull()
      .references(() => creators.id),
    fanId: uuid('fan_id')
      .notNull()
      .references(() => fans.id),
    conversationId: uuid('conversation_id')
      .notNull()
      .references(() => conversations.id),
    fromMessageId: uuid('from_message_id')
      .notNull()
      .references((): AnyPgColumn => messages.id),
    throughMessageId: uuid('through_message_id')
      .notNull()
      .references((): AnyPgColumn => messages.id),
    startedAt: timestampTz('started_at').notNull(),
    endedAt: timestampTz('ended_at').notNull(),
    summary: text('summary').notNull(),
    tone: text('tone').notNull(),
    keywords: text('keywords').array().notNull(),
    /** The prompt that wrote it (`brain/fan-memory`): a memory of an older prompt is known as such. */
    promptHash: text('prompt_hash').notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    unique('fan_memories_conversation_through_unique').on(t.conversationId, t.throughMessageId),
    index('fan_memories_fan_idx').on(t.fanId, t.endedAt),
    check(
      'fan_memories_summary_check',
      sql`char_length(${t.summary}) between 1 and ${sql.raw(String(FAN_MEMORY.summaryMax))}`,
    ),
    check('fan_memories_tone_check', sql`char_length(${t.tone}) <= ${sql.raw(String(FAN_MEMORY.toneMax))}`),
    check(
      'fan_memories_keywords_check',
      sql`cardinality(${t.keywords}) <= ${sql.raw(String(FAN_MEMORY.keywordsMax))}`,
    ),
    check('fan_memories_span_check', sql`${t.startedAt} <= ${t.endedAt}`),
    tenantPolicy(t.creatorId),
    ...creatorReadsOnly(),
  ],
);

/**
 * A thread to take up again (ADR 0198 § 3): his life (`his_life`, cited on a message of his) or what she said she
 * would do (`her_promise`, cited on a message of hers). Kept until `expires_at`, or closed by a later memory.
 */
export const fanThreads = pgTable(
  'fan_threads',
  {
    id: id(),
    creatorId: uuid('creator_id')
      .notNull()
      .references(() => creators.id),
    fanId: uuid('fan_id')
      .notNull()
      .references(() => fans.id),
    memoryId: uuid('memory_id')
      .notNull()
      .references(() => fanMemories.id),
    sourceMessageId: uuid('source_message_id')
      .notNull()
      .references((): AnyPgColumn => messages.id),
    kind: enumText('kind').notNull(),
    text: text('text').notNull(),
    dueOn: date('due_on', { mode: 'string' }),
    expiresAt: timestampTz('expires_at').notNull(),
    closedAt: timestampTz('closed_at'),
    closedByMemoryId: uuid('closed_by_memory_id').references((): AnyPgColumn => fanMemories.id),
    createdAt: createdAt(),
  },
  (t) => [
    enumCheck('fan_threads', t.kind, FanThreadKindSchema.options),
    check(
      'fan_threads_text_check',
      sql`char_length(${t.text}) between 1 and ${sql.raw(String(FAN_MEMORY.threadMax))}`,
    ),
    // Closed by a memory, at a time, or open: never half.
    check('fan_threads_closed_check', sql`(${t.closedAt} is null) = (${t.closedByMemoryId} is null)`),
    index('fan_threads_open_idx')
      .on(t.fanId)
      .where(sql`${t.closedAt} is null`),
    tenantPolicy(t.creatorId),
    ...creatorReadsOnly(),
  ],
);
