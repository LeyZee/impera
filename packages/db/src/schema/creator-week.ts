import { CREATOR_WEEK_STATES } from '@impera/contracts';
import { sql, type SQL } from 'drizzle-orm';
import {
  check,
  date,
  jsonb,
  pgPolicy,
  pgTable,
  primaryKey,
  text,
  unique,
  uuid,
  type PgColumn,
} from 'drizzle-orm/pg-core';

import { user } from './auth';
import { createdAt, enumCheck, enumText, id, timestampTz, updatedAt } from './columns';
import { creators } from './tenancy';

/*
 * Her week as the code proposes it (ADR 0140 § 2 to § 5, § 13): one per creator and Monday, written by the job
 * (`withAdmin`) as a draft, read by her team, corrected and validated by the owner only. She never reads it: what
 * reaches her are the suggestions the validation writes in her agenda. Never deleted.
 */

const currentCreator: SQL = sql`nullif(current_setting('app.creator_id', true), '')::uuid`;
const currentUser: SQL = sql`nullif(current_setting('app.user_id', true), '')`;
const currentScope: SQL = sql`nullif(current_setting('app.team_scope', true), '')`;
const notCreatorAccount: SQL = sql`current_setting('app.account_role', true) is distinct from 'creator'`;
const ofHerTeam = (creatorId: PgColumn): SQL =>
  sql`${notCreatorAccount} and ${currentScope} in ('owner', 'agency') and ${creatorId} = ${currentCreator}`;
const ofHerOwner = (creatorId: PgColumn): SQL =>
  sql`${notCreatorAccount} and ${currentScope} = 'owner' and ${creatorId} = ${currentCreator}`;

export const creatorWeeks = pgTable(
  'creator_weeks',
  {
    id: id(),
    creatorId: uuid('creator_id')
      .notNull()
      .references(() => creators.id),
    /** Her Monday. */
    week: date('week', { mode: 'string' }).notNull(),
    state: enumText('state').notNull().default('draft'),
    /** `WeekPlanSchema`, parsed on write and on read (docs/architecture/jsonb.md). */
    plan: jsonb('plan').notNull(),
    computedAt: timestampTz('computed_at').notNull(),
    validatedBy: text('validated_by').references(() => user.id),
    validatedAt: timestampTz('validated_at'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    enumCheck('creator_weeks', t.state, CREATOR_WEEK_STATES),
    check('creator_weeks_week_check', sql`extract(isodow from ${t.week}) = 1`),
    check('creator_weeks_plan_check', sql`jsonb_typeof(${t.plan}) = 'object'`),
    check(
      'creator_weeks_validation_check',
      sql`(${t.state} = 'validated') = (${t.validatedAt} is not null)
        and (${t.validatedAt} is null) = (${t.validatedBy} is null)`,
    ),
    unique('creator_weeks_creator_week_unique').on(t.creatorId, t.week),
    pgPolicy('team_read', { for: 'select', using: ofHerTeam(t.creatorId) }),
    // The owner validates, by his own name; a validated week stays validated.
    pgPolicy('owner_validate', {
      for: 'update',
      using: sql`${ofHerOwner(t.creatorId)} and ${t.state} = 'draft'`,
      withCheck: sql`${ofHerOwner(t.creatorId)} and ${t.state} = 'validated' and ${t.validatedBy} = ${currentUser}`,
    }),
  ],
);

const ofHer = (creatorId: PgColumn): SQL =>
  sql`current_setting('app.account_role', true) = 'creator' and ${creatorId} = ${currentCreator}`;

/*
 * Her rhythm (audit du 03/12/2026): one setting per creator, `CreatorRhythmSchema` parsed on write and on read, entered
 * by the owner, read by her team, by herself (her coffre and her day) and by the week's job (`withAdmin`). No row: the
 * agency asks nothing of her. Never deleted: the owner's `PUT` of `null` keeps the row, its `rhythm` null.
 */
export const creatorRhythms = pgTable(
  'creator_rhythms',
  {
    creatorId: uuid('creator_id')
      .primaryKey()
      .references(() => creators.id),
    /** `CreatorRhythmSchema`, or null while the owner asks nothing of her. */
    rhythm: jsonb('rhythm'),
    updatedBy: text('updated_by')
      .notNull()
      .references(() => user.id),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    check('creator_rhythms_rhythm_check', sql`${t.rhythm} is null or jsonb_typeof(${t.rhythm}) = 'object'`),
    pgPolicy('team_read', { for: 'select', using: ofHerTeam(t.creatorId) }),
    pgPolicy('creator_read', { for: 'select', using: ofHer(t.creatorId) }),
    pgPolicy('owner_insert', {
      for: 'insert',
      withCheck: sql`${ofHerOwner(t.creatorId)} and ${t.updatedBy} = ${currentUser}`,
    }),
    pgPolicy('owner_update', {
      for: 'update',
      using: ofHerOwner(t.creatorId),
      withCheck: sql`${ofHerOwner(t.creatorId)} and ${t.updatedBy} = ${currentUser}`,
    }),
  ],
);

/*
 * One week of her to-do changed for that week only (onglet « Tournage », 03/12/2026): `WeekAdjustmentSchema` parsed on
 * write and on read, entered by the owner, read by her team and by the week's job (`withAdmin`). She never reads it:
 * her week, computed with it, is what reaches her. Never deleted: the owner's `PUT` of `null` keeps the row, its
 * `adjustment` null.
 */
export const creatorWeekAdjustments = pgTable(
  'creator_week_adjustments',
  {
    creatorId: uuid('creator_id')
      .notNull()
      .references(() => creators.id),
    /** Her Monday. */
    week: date('week', { mode: 'string' }).notNull(),
    adjustment: jsonb('adjustment'),
    updatedBy: text('updated_by')
      .notNull()
      .references(() => user.id),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    primaryKey({ columns: [t.creatorId, t.week] }),
    check('creator_week_adjustments_week_check', sql`extract(isodow from ${t.week}) = 1`),
    check(
      'creator_week_adjustments_adjustment_check',
      sql`${t.adjustment} is null or jsonb_typeof(${t.adjustment}) = 'object'`,
    ),
    pgPolicy('team_read', { for: 'select', using: ofHerTeam(t.creatorId) }),
    pgPolicy('owner_insert', {
      for: 'insert',
      withCheck: sql`${ofHerOwner(t.creatorId)} and ${t.updatedBy} = ${currentUser}`,
    }),
    pgPolicy('owner_update', {
      for: 'update',
      using: ofHerOwner(t.creatorId),
      withCheck: sql`${ofHerOwner(t.creatorId)} and ${t.updatedBy} = ${currentUser}`,
    }),
  ],
);
