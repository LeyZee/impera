import {
  EVERYDAY_LABEL_MAX,
  EVERYDAY_LIMIT_MAX,
  EVERYDAY_MEDIUMS,
  EVERYDAY_SUBJECT_STATES,
} from '@impera/contracts';
import { sql, type SQL } from 'drizzle-orm';
import {
  boolean,
  check,
  foreignKey,
  index,
  integer,
  pgPolicy,
  pgTable,
  primaryKey,
  text,
  unique,
  uuid,
  type PgColumn,
} from 'drizzle-orm/pg-core';

import { user } from './auth';
import {
  closedToCreator,
  createdAt,
  enumCheck,
  enumText,
  id,
  notCreatorAccount,
  tenantPolicy,
  timestampTz,
  updatedAt,
} from './columns';
import { fans } from './fans';
import { creators } from './tenancy';

/*
 * Her everyday subjects (ADR 0203): what fans would like to see of her, dressed and ordinary, asked of her once each.
 * Written by the agent's turn under her RLS (`withTenant`); she reads hers, answers, and names one of her own. A name comes from
 * a fan's words, short and checked by code on the way in, never his message.
 */

const currentCreator: SQL = sql`nullif(current_setting('app.creator_id', true), '')::uuid`;
const currentScope: SQL = sql`nullif(current_setting('app.team_scope', true), '')`;
const currentUser: SQL = sql`nullif(current_setting('app.user_id', true), '')`;

export const everydaySubjects = pgTable(
  'everyday_subjects',
  {
    id: id(),
    creatorId: uuid('creator_id')
      .notNull()
      .references(() => creators.id, { onDelete: 'cascade' }),
    label: text('label').notNull(),
    /** The name folded (case, accents, article): the same subject said another way is one row. */
    labelKey: text('label_key').notNull(),
    medium: enumText('medium').notNull(),
    state: enumText('state').notNull().default('asked'),
    answeredAt: timestampTz('answered_at'),
    answeredBy: text('answered_by').references(() => user.id),
    /** How many fans spoke of it: what she reads, `everyday_mentions` being closed to her. */
    fans: integer('fans').notNull().default(0),
    lastMentionAt: timestampTz('last_mention_at').notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    enumCheck('everyday_subjects', t.medium, EVERYDAY_MEDIUMS),
    enumCheck('everyday_subjects', t.state, EVERYDAY_SUBJECT_STATES),
    check(
      'everyday_subjects_label_check',
      sql`char_length(${t.label}) between 1 and ${sql.raw(String(EVERYDAY_LABEL_MAX))} and char_length(${t.labelKey}) between 1 and ${sql.raw(String(EVERYDAY_LABEL_MAX))}`,
    ),
    check('everyday_subjects_fans_check', sql`${t.fans} >= 0`),
    check(
      'everyday_subjects_answer_check',
      sql`(${t.state} = 'asked') = (${t.answeredAt} is null) and (${t.answeredAt} is null) = (${t.answeredBy} is null)`,
    ),
    unique('everyday_subjects_key_unique').on(t.creatorId, t.labelKey),
    unique('everyday_subjects_creator_unique').on(t.id, t.creatorId),
    index('everyday_subjects_last_mention_idx').on(t.creatorId, t.lastMentionAt),
    tenantPolicy(t.creatorId),
    // She names a subject herself when she drops its first photo: signed by her, spoken of by nobody yet.
    pgPolicy('creator_names', {
      as: 'restrictive',
      for: 'insert',
      withCheck: sql`${notCreatorAccount} or (${t.state} = 'accepted' and ${t.answeredBy} = ${currentUser} and ${t.fans} = 0)`,
    }),
    // Her answer is hers: she signs it, or takes it back.
    pgPolicy('creator_answers', {
      as: 'restrictive',
      for: 'update',
      withCheck: sql`${notCreatorAccount} or ${t.answeredBy} is null or ${t.answeredBy} = ${currentUser}`,
    }),
  ],
);

/**
 * Who spoke of a subject, once each, and when first: the agent's turn (no scope set), the owner, and a manager for the
 * creators of his own list. Never a chatter's, never hers.
 */
export const everydayMentions = pgTable(
  'everyday_mentions',
  {
    subjectId: uuid('subject_id').notNull(),
    creatorId: uuid('creator_id').notNull(),
    fanId: uuid('fan_id').notNull(),
    at: timestampTz('at').notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.subjectId, t.fanId] }),
    foreignKey({
      name: 'everyday_mentions_subject_fk',
      columns: [t.subjectId, t.creatorId],
      foreignColumns: [everydaySubjects.id, everydaySubjects.creatorId],
    }).onDelete('cascade'),
    foreignKey({
      name: 'everyday_mentions_fan_fk',
      columns: [t.fanId, t.creatorId],
      foreignColumns: [fans.id, fans.creatorId],
    }).onDelete('cascade'),
    index('everyday_mentions_fan_idx').on(t.fanId),
    tenantPolicy(t.creatorId),
    closedToCreator(),
    pgPolicy('team_reach', {
      as: 'restrictive',
      for: 'select',
      using: sql`${currentScope} is null or ${currentScope} = 'owner' or (${currentScope} = 'agency' and exists (select 1 from "user" u where u.id = ${currentUser} and ${t.creatorId} = any(u.creator_ids)))`,
    }),
  ],
);

const ownerWrites = (creatorId: PgColumn, updatedBy: PgColumn): SQL =>
  sql`${notCreatorAccount} and ${currentScope} = 'owner' and ${creatorId} = ${currentCreator} and ${updatedBy} = ${currentUser}`;

const limitCheck = (limit: PgColumn): SQL =>
  sql`(${limit} is null or ${limit} between 0 and ${sql.raw(String(EVERYDAY_LIMIT_MAX))})`;

/**
 * Whether Lyah may send this folder's media, and how many a fan (ADR 0203 § 9): typed by the owner, off and empty until
 * then. Read by the agent's turn, by her and by her managers; the routes give the numbers to the owner only.
 */
export const everydaySettings = pgTable(
  'everyday_settings',
  {
    creatorId: uuid('creator_id')
      .primaryKey()
      .references(() => creators.id, { onDelete: 'cascade' }),
    enabled: boolean('enabled').notNull().default(false),
    beforePurchase: integer('before_purchase'),
    perWeek: integer('per_week'),
    updatedBy: text('updated_by')
      .notNull()
      .references(() => user.id),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    check(
      'everyday_settings_limits_check',
      sql`${limitCheck(t.beforePurchase)} and ${limitCheck(t.perWeek)}`,
    ),
    // Not a chatter's: no scope is set for the agent's turn nor in her own account.
    pgPolicy('tenant_read', {
      for: 'select',
      using: sql`${t.creatorId} = ${currentCreator} and coalesce(${currentScope}, 'owner') in ('owner', 'agency')`,
    }),
    pgPolicy('owner_insert', { for: 'insert', withCheck: ownerWrites(t.creatorId, t.updatedBy) }),
    pgPolicy('owner_update', {
      for: 'update',
      using: sql`${notCreatorAccount} and ${currentScope} = 'owner' and ${t.creatorId} = ${currentCreator}`,
      withCheck: ownerWrites(t.creatorId, t.updatedBy),
    }),
  ],
);
