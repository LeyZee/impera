import {
  OWNER_PRIORITIES_CEILING,
  OWNER_PRIORITY_OUTCOMES,
  OWNER_PRIORITY_TEXT_MAX,
} from '@impera/contracts';
import { sql, type SQL } from 'drizzle-orm';
import {
  boolean,
  check,
  date,
  integer,
  jsonb,
  pgPolicy,
  pgTable,
  text,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

import { user } from './auth';
import { closedToCreator, createdAt, enumCheck, id, timestampTz, updatedAt } from './columns';

/*
 * Le bilan de la semaine du propriétaire (ADR 0194): his settings and his priorities. The agency's, not a creator's:
 * no `creator_id`. The owner alone reads and writes them (`withMember`), never the service role, never her account.
 * Never deleted. Their texts are his words, never the repo's, never in a prompt, a push nor the MCP.
 */

const currentUser: SQL = sql`nullif(current_setting('app.user_id', true), '')`;
const isOwner: SQL = sql`nullif(current_setting('app.team_scope', true), '') = 'owner'`;

/** His settings for the review, one row: `OwnerReviewSettingsSchema`, parsed on write and on read. */
export const ownerWeeklyReviewSettings = pgTable(
  'owner_weekly_review_settings',
  {
    /** Always true: one row. */
    singleton: boolean('singleton').primaryKey().default(true),
    settings: jsonb('settings').notNull(),
    updatedBy: text('updated_by')
      .notNull()
      .references(() => user.id),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    check('owner_weekly_review_settings_singleton_check', sql`${t.singleton}`),
    check('owner_weekly_review_settings_settings_check', sql`jsonb_typeof(${t.settings}) = 'object'`),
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
    closedToCreator(),
  ],
);

/**
 * His priorities of a week, in order (ADR 0194 § 2, item 3). `position` null: taken out of the list, kept. The next
 * review asks him whether each was done; nothing is answered by the code.
 */
export const ownerWeeklyPriorities = pgTable(
  'owner_weekly_priorities',
  {
    id: id(),
    /** The Monday of the week it is for. */
    week: date('week', { mode: 'string' }).notNull(),
    position: integer('position'),
    text: text('text').notNull(),
    outcome: text('outcome'),
    createdBy: text('created_by')
      .notNull()
      .references(() => user.id),
    updatedBy: text('updated_by')
      .notNull()
      .references(() => user.id),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    answeredAt: timestampTz('answered_at'),
  },
  (t) => [
    check('owner_weekly_priorities_week_check', sql`extract(isodow from ${t.week}) = 1`),
    check(
      'owner_weekly_priorities_position_check',
      sql`${t.position} is null or ${t.position} between 1 and ${sql.raw(String(OWNER_PRIORITIES_CEILING))}`,
    ),
    check(
      'owner_weekly_priorities_text_check',
      sql`char_length(${t.text}) between 1 and ${sql.raw(String(OWNER_PRIORITY_TEXT_MAX))}`,
    ),
    enumCheck('owner_weekly_priorities', t.outcome, OWNER_PRIORITY_OUTCOMES),
    check('owner_weekly_priorities_answer_check', sql`(${t.outcome} is null) = (${t.answeredAt} is null)`),
    uniqueIndex('owner_weekly_priorities_position_unique')
      .on(t.week, t.position)
      .where(sql`${t.position} is not null`),
    pgPolicy('owner_read', { for: 'select', using: isOwner }),
    pgPolicy('owner_insert', {
      for: 'insert',
      withCheck: sql`${isOwner} and ${t.createdBy} = ${currentUser} and ${t.updatedBy} = ${currentUser}`,
    }),
    pgPolicy('owner_update', {
      for: 'update',
      using: isOwner,
      withCheck: sql`${isOwner} and ${t.updatedBy} = ${currentUser}`,
    }),
    closedToCreator(),
  ],
);

/**
 * His weekly review, frozen once computed (ADR 0194 § 1, item 3): one row per week, `OwnerWeeklyReviewSchema`,
 * parsed on write and on read. Written by the Monday job under an owner's member context, never updated nor deleted:
 * the weeks after compare to what was written.
 */
export const ownerWeeklyReviews = pgTable(
  'owner_weekly_reviews',
  {
    /** The Monday of the week reviewed. */
    week: date('week', { mode: 'string' }).primaryKey(),
    snapshot: jsonb('snapshot').notNull(),
    computedBy: text('computed_by')
      .notNull()
      .references(() => user.id),
    computedAt: timestampTz('computed_at').notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    check('owner_weekly_reviews_monday_check', sql`extract(isodow from ${t.week}) = 1`),
    check('owner_weekly_reviews_snapshot_check', sql`jsonb_typeof(${t.snapshot}) = 'object'`),
    pgPolicy('owner_read', { for: 'select', using: isOwner }),
    pgPolicy('owner_insert', {
      for: 'insert',
      withCheck: sql`${isOwner} and ${t.computedBy} = ${currentUser}`,
    }),
    closedToCreator(),
  ],
);
