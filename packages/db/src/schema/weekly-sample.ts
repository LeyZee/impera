import {
  SAMPLE_REMOVAL_REASON_MAX,
  WEEKLY_SAMPLE_MIN_MESSAGES_MAX,
  WEEKLY_SAMPLE_SIZE_MAX,
} from '@impera/contracts';
import { sql, type SQL } from 'drizzle-orm';
import {
  boolean,
  check,
  date,
  foreignKey,
  integer,
  pgPolicy,
  pgTable,
  primaryKey,
  smallint,
  text,
  unique,
  uuid,
  type PgColumn,
} from 'drizzle-orm/pg-core';

import { user } from './auth';
import { enumCheck, timestampTz } from './columns';
import { conversations } from './conversations';
import { teamMembers } from './team';
import { creators } from './tenancy';

/**
 * The week's sample of a chatter's review (method § 10.18, ADR 0170 § 33). The draw and the agent's points are written
 * by the worker (the service role, INSERT only); the owner reads every sample, validates it and removes points before;
 * the chatter reads his own once validated, never a removed point. Nothing here counts a fault.
 *
 * The policies read the account's scope, not the creator in the session: the owner's queue spans every creator. A
 * pending sample is the owner's alone; an older pending one expires when a newer one of the same chatter and creator
 * arrives (computed, never sent).
 */

const currentUser: SQL = sql`nullif(current_setting('app.user_id', true), '')`;
const isOwner: SQL = sql`nullif(current_setting('app.team_scope', true), '') = 'owner'`;

/** The sample's member is the signed-in account and the owner validated it. */
const approvedForMe = (sampleId: PgColumn | SQL): SQL =>
  sql`exists (select 1 from chatter_weekly_samples s join team_members m on m.id = s.member_id where s.id = ${sampleId} and s.status = 'approved' and m.user_id = ${currentUser})`;

/** The sample is still waiting for the owner's go. */
const isPending = (sampleId: PgColumn | SQL): SQL =>
  sql`exists (select 1 from chatter_weekly_samples s where s.id = ${sampleId} and s.status = 'pending')`;

/** The point was removed from a sample that still waits. */
const removalPending = (pointId: PgColumn): SQL =>
  sql`exists (select 1 from chatter_sample_removals r join chatter_weekly_samples s on s.id = r.sample_id where r.point_id = ${pointId} and s.status = 'pending')`;

export const chatterWeeklySamples = pgTable(
  'chatter_weekly_samples',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    creatorId: uuid('creator_id')
      .notNull()
      .references(() => creators.id),
    memberId: uuid('member_id')
      .notNull()
      .references(() => teamMembers.id),
    /** The week's Monday in the agency's time zone. */
    weekStart: date('week_start').notNull(),
    /** The draw's seed, kept so that it can be replayed and checked. */
    seed: text('seed').notNull(),
    drawnAt: timestampTz('drawn_at').notNull().defaultNow(),
    status: text('status').notNull().default('pending'),
    approvedBy: text('approved_by').references(() => user.id),
    approvedAt: timestampTz('approved_at'),
  },
  (t) => [
    unique('chatter_weekly_samples_week_unique').on(t.creatorId, t.memberId, t.weekStart),
    enumCheck('chatter_weekly_samples', t.status, ['pending', 'approved']),
    check(
      'chatter_weekly_samples_approval_check',
      sql`(${t.status} = 'pending' and ${t.approvedBy} is null and ${t.approvedAt} is null) or (${t.status} = 'approved' and ${t.approvedBy} is not null and ${t.approvedAt} is not null)`,
    ),
    check('chatter_weekly_samples_monday_check', sql`extract(isodow from ${t.weekStart}) = 1`),
    check('chatter_weekly_samples_seed_check', sql`char_length(${t.seed}) between 1 and 100`),
    pgPolicy('owner_or_mine_read', {
      for: 'select',
      using: sql`${isOwner} or (${t.status} = 'approved' and exists (select 1 from team_members m where m.id = ${t.memberId} and m.user_id = ${currentUser}))`,
    }),
    pgPolicy('owner_approve', {
      for: 'update',
      using: sql`${isOwner} and ${t.status} = 'pending'`,
      withCheck: sql`${isOwner} and ${t.status} = 'approved' and ${t.approvedBy} = ${currentUser} and ${t.approvedAt} = now()`,
    }),
  ],
);

/** The conversations a sample drew, in the draw's order. */
export const chatterSampleConversations = pgTable(
  'chatter_sample_conversations',
  {
    sampleId: uuid('sample_id')
      .notNull()
      .references(() => chatterWeeklySamples.id),
    conversationId: uuid('conversation_id')
      .notNull()
      .references(() => conversations.id),
    position: integer('position').notNull(),
    /** His attributed messages in it that week. */
    memberMessages: integer('member_messages').notNull(),
    firstAt: timestampTz('first_at'),
  },
  (t) => [
    primaryKey({ columns: [t.sampleId, t.conversationId] }),
    unique('chatter_sample_conversations_position_unique').on(t.sampleId, t.position),
    check(
      'chatter_sample_conversations_position_check',
      sql`${t.position} >= 0 and ${t.position} < ${sql.raw(String(WEEKLY_SAMPLE_SIZE_MAX))}`,
    ),
    check('chatter_sample_conversations_messages_check', sql`${t.memberMessages} >= 0`),
    pgPolicy('owner_or_mine_read', {
      for: 'select',
      using: sql`${isOwner} or ${approvedForMe(t.sampleId)}`,
    }),
  ],
);

/** A point of the agent's reading: words written by the agent, kept as they were. */
export const chatterSamplePoints = pgTable(
  'chatter_sample_points',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    sampleId: uuid('sample_id').notNull(),
    conversationId: uuid('conversation_id').notNull(),
    position: integer('position').notNull(),
    kind: text('kind').notNull(),
    title: text('title').notNull(),
    felt: text('felt').notNull(),
    instead: text('instead')
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    guilt: boolean('guilt').notNull().default(false),
    messageIds: uuid('message_ids').array().notNull(),
    /** The full review's remark when the point is a fault of the catalog: shown, never counted twice. */
    catalogRemarkId: uuid('catalog_remark_id'),
  },
  (t) => [
    foreignKey({
      name: 'chatter_sample_points_conversation_fk',
      columns: [t.sampleId, t.conversationId],
      foreignColumns: [chatterSampleConversations.sampleId, chatterSampleConversations.conversationId],
    }),
    unique('chatter_sample_points_position_unique').on(t.sampleId, t.conversationId, t.position),
    // What a removal points at: one point of its own sample, without a policy reading the points (no cycle).
    unique('chatter_sample_points_sample_unique').on(t.id, t.sampleId),
    enumCheck('chatter_sample_points', t.kind, ['good', 'bad']),
    check('chatter_sample_points_title_check', sql`char_length(${t.title}) between 1 and 160`),
    check('chatter_sample_points_felt_check', sql`char_length(${t.felt}) between 1 and 600`),
    check('chatter_sample_points_instead_check', sql`coalesce(array_length(${t.instead}, 1), 0) <= 3`),
    check('chatter_sample_points_messages_check', sql`array_length(${t.messageIds}, 1) between 1 and 12`),
    pgPolicy('owner_read', { for: 'select', using: isOwner }),
    pgPolicy('mine_read', {
      for: 'select',
      using: sql`${approvedForMe(t.sampleId)} and not exists (select 1 from chatter_sample_removals r where r.point_id = ${t.id})`,
    }),
  ],
);

/**
 * A point the owner removed before validating: never shown to the chatter. Put back while the sample waits. The
 * chatter's reading of his validated sample needs to know which points left, never why: the reason lives apart.
 */
export const chatterSampleRemovals = pgTable(
  'chatter_sample_removals',
  {
    pointId: uuid('point_id').primaryKey(),
    sampleId: uuid('sample_id')
      .notNull()
      .references(() => chatterWeeklySamples.id),
    removedBy: text('removed_by')
      .notNull()
      .references(() => user.id),
    removedAt: timestampTz('removed_at').notNull().defaultNow(),
  },
  (t) => [
    foreignKey({
      name: 'chatter_sample_removals_point_fk',
      columns: [t.pointId, t.sampleId],
      foreignColumns: [chatterSamplePoints.id, chatterSamplePoints.sampleId],
    }),
    pgPolicy('owner_or_mine_read', {
      for: 'select',
      using: sql`${isOwner} or ${approvedForMe(t.sampleId)}`,
    }),
    pgPolicy('owner_insert', {
      for: 'insert',
      withCheck: sql`${isOwner} and ${t.removedBy} = ${currentUser} and ${t.removedAt} = now() and ${isPending(t.sampleId)}`,
    }),
    pgPolicy('owner_delete', { for: 'delete', using: sql`${isOwner} and ${isPending(t.sampleId)}` }),
  ],
);

/** Why the owner removed a point, if he said: his alone, to calibrate the agent later. */
export const chatterSampleRemovalReasons = pgTable(
  'chatter_sample_removal_reasons',
  {
    pointId: uuid('point_id')
      .primaryKey()
      .references(() => chatterSampleRemovals.pointId),
    reason: text('reason').notNull(),
  },
  (t) => [
    check(
      'chatter_sample_removal_reasons_reason_check',
      sql`char_length(${t.reason}) between 1 and ${sql.raw(String(SAMPLE_REMOVAL_REASON_MAX))}`,
    ),
    pgPolicy('owner_read', { for: 'select', using: isOwner }),
    pgPolicy('owner_insert', { for: 'insert', withCheck: sql`${isOwner} and ${removalPending(t.pointId)}` }),
    pgPolicy('owner_delete', { for: 'delete', using: sql`${isOwner} and ${removalPending(t.pointId)}` }),
  ],
);

/**
 * The owner's settings of the draw (rule 8 bis: the method's numbers are entered, never written in the code). One row
 * for the agency; no row, no sample drawn. The worker reads it with the service role, never writes it.
 */
export const chatterSampleSettings = pgTable(
  'chatter_sample_settings',
  {
    id: smallint('id').primaryKey().default(1),
    size: integer('size').notNull(),
    sizeFew: integer('size_few').notNull(),
    minMessages: integer('min_messages').notNull(),
    updatedBy: text('updated_by')
      .notNull()
      .references(() => user.id),
    updatedAt: timestampTz('updated_at').notNull().defaultNow(),
  },
  (t) => [
    check('chatter_sample_settings_single_check', sql`${t.id} = 1`),
    check(
      'chatter_sample_settings_size_check',
      sql`${t.size} between 1 and ${sql.raw(String(WEEKLY_SAMPLE_SIZE_MAX))} and ${t.sizeFew} between 1 and ${t.size}`,
    ),
    check(
      'chatter_sample_settings_messages_check',
      sql`${t.minMessages} between 1 and ${sql.raw(String(WEEKLY_SAMPLE_MIN_MESSAGES_MAX))}`,
    ),
    pgPolicy('owner_read', { for: 'select', using: isOwner }),
    pgPolicy('owner_insert', {
      for: 'insert',
      withCheck: sql`${isOwner} and ${t.updatedBy} = ${currentUser}`,
    }),
    pgPolicy('owner_update', {
      for: 'update',
      using: isOwner,
      withCheck: sql`${isOwner} and ${t.updatedBy} = ${currentUser}`,
    }),
  ],
);
