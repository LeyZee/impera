import { FAN_LIST_KINDS } from '@impera/contracts';
import { sql } from 'drizzle-orm';
import { boolean, check, index, integer, pgTable, primaryKey, text, unique, uuid } from 'drizzle-orm/pg-core';

import { user } from './auth';
import {
  closedToCreator,
  createdAt,
  enumCheck,
  enumText,
  id,
  tenantPolicy,
  timestampTz,
  updatedAt,
} from './columns';
import { fans } from './fans';
import { creators, platformAccounts } from './tenancy';

/**
 * Module `fans` (ADR 0209): the lists she keeps on her platform, read there and never written, and which of them the
 * agency entrusts to the agent. The agency's setting, like the agent's hours: closed to her own account.
 */

/**
 * Where the reading of an account's lists stands: read again when old, or when the owner asks (`asked_at`). Without
 * `read_at`, no list is believed, and « Dans aucune liste » entrusts nobody.
 */
export const fanListReads = pgTable(
  'fan_list_reads',
  {
    platformAccountId: uuid('platform_account_id')
      .primaryKey()
      .references(() => platformAccounts.id, { onDelete: 'cascade' }),
    creatorId: uuid('creator_id')
      .notNull()
      .references(() => creators.id, { onDelete: 'cascade' }),
    readAt: timestampTz('read_at'),
    askedAt: timestampTz('asked_at'),
    /** The last read that answered, believed or not: a read not believed waits its turn like another. */
    triedAt: timestampTz('tried_at'),
    /** That read held none of her known fans: not believed, and the owner is told. */
    unmatched: boolean('unmatched').notNull().default(false),
  },
  (t) => [index('fan_list_reads_creator_idx').on(t.creatorId), tenantPolicy(t.creatorId), closedToCreator()],
);

/** One list of an account. Gone from the platform, it stays with `gone_at`, so that the owner is told once. */
export const fanLists = pgTable(
  'fan_lists',
  {
    id: id(),
    creatorId: uuid('creator_id')
      .notNull()
      .references(() => creators.id, { onDelete: 'cascade' }),
    platformAccountId: uuid('platform_account_id')
      .notNull()
      .references(() => platformAccounts.id, { onDelete: 'cascade' }),
    platformListId: text('platform_list_id').notNull(),
    name: text('name').notNull(),
    kind: enumText('kind').notNull(),
    /** Ticked by the owner: its fans are the agent's. */
    entrusted: boolean('entrusted').notNull().default(false),
    goneAt: timestampTz('gone_at'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique('fan_lists_platform_list_unique').on(t.platformAccountId, t.platformListId),
    index('fan_lists_creator_idx').on(t.creatorId),
    enumCheck('fan_lists', t.kind, FAN_LIST_KINDS),
    tenantPolicy(t.creatorId),
    closedToCreator(),
  ],
);

/** Who is in a list, as last read: by the platform's id, since a fan who never wrote has no row in `fans`. */
export const fanListMembers = pgTable(
  'fan_list_members',
  {
    listId: uuid('list_id')
      .notNull()
      .references(() => fanLists.id, { onDelete: 'cascade' }),
    creatorId: uuid('creator_id')
      .notNull()
      .references(() => creators.id, { onDelete: 'cascade' }),
    platformAccountId: uuid('platform_account_id')
      .notNull()
      .references(() => platformAccounts.id, { onDelete: 'cascade' }),
    platformFanId: text('platform_fan_id').notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.listId, t.platformFanId] }),
    index('fan_list_members_fan_idx').on(t.platformAccountId, t.platformFanId),
    index('fan_list_members_creator_idx').on(t.creatorId),
    tenantPolicy(t.creatorId),
    closedToCreator(),
  ],
);

/** What the agency entrusts to the agent beside the ticked lists. No row: nobody. */
export const agentAudiences = pgTable(
  'agent_audiences',
  {
    creatorId: uuid('creator_id')
      .primaryKey()
      .references(() => creators.id, { onDelete: 'cascade' }),
    everyone: boolean('everyone').notNull().default(false),
    /** The fans of no list, new subscribers most of them. */
    noList: boolean('no_list').notNull().default(false),
    /** A small start: only the fans of `agent_audience_starters`, among those the ticked groups give. */
    startersOnly: boolean('starters_only').notNull().default(false),
    /** Fans who say « c'est plus toi » the same day before the agent stops for all her fans; null: never. */
    stopAfter: integer('stop_after'),
    updatedBy: text('updated_by').references(() => user.id, { onDelete: 'set null' }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    check('agent_audiences_stop_after_check', sql`${t.stopAfter} is null or ${t.stopAfter} >= 1`),
    tenantPolicy(t.creatorId),
    closedToCreator(),
  ],
);

/** The fans of a small start, frozen when it was saved. */
export const agentAudienceStarters = pgTable(
  'agent_audience_starters',
  {
    creatorId: uuid('creator_id')
      .notNull()
      .references(() => creators.id, { onDelete: 'cascade' }),
    platformAccountId: uuid('platform_account_id')
      .notNull()
      .references(() => platformAccounts.id, { onDelete: 'cascade' }),
    platformFanId: text('platform_fan_id').notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.platformAccountId, t.platformFanId] }),
    index('agent_audience_starters_creator_idx').on(t.creatorId),
    tenantPolicy(t.creatorId),
    closedToCreator(),
  ],
);

/** « Jamais avec eux »: never the agent's, whatever his lists. */
export const agentAudienceExclusions = pgTable(
  'agent_audience_exclusions',
  {
    fanId: uuid('fan_id')
      .primaryKey()
      .references(() => fans.id, { onDelete: 'cascade' }),
    creatorId: uuid('creator_id')
      .notNull()
      .references(() => creators.id, { onDelete: 'cascade' }),
    excludedBy: text('excluded_by').references(() => user.id, { onDelete: 'set null' }),
    createdAt: createdAt(),
  },
  (t) => [
    index('agent_audience_exclusions_creator_idx').on(t.creatorId),
    tenantPolicy(t.creatorId),
    closedToCreator(),
  ],
);
