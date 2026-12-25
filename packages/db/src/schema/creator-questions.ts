import {
  QUESTION_ANSWER_MAX,
  QUESTION_AUDIENCES,
  QUESTION_LASTS,
  QUESTION_MAX,
  QUESTION_MOMENTS_MAX,
  QUESTION_SHEET_MAX,
  QUESTION_STATES,
  WAITING_PHRASES_MAX,
} from '@impera/contracts';
import { sql, type SQL } from 'drizzle-orm';
import {
  boolean,
  check,
  index,
  integer,
  pgPolicy,
  pgTable,
  text,
  uniqueIndex,
  uuid,
  type PgColumn,
} from 'drizzle-orm/pg-core';

import { user } from './auth';
import { createdAt, enumCheck, enumText, tenantJobRead, timestampTz, updatedAt } from './columns';
import { conversations } from './conversations';
import { creators } from './tenancy';

/**
 * « Demander à la modèle » (ADR 0210): what her team asks her, once per subject, and what she answers. Written by a
 * member in her creator (`withTenantMember`, after the server checked his shift, as for her chatter sheet, ADR 0153) or
 * by her in her own account; answered by her, or by the owner in her place. Nothing is ever deleted.
 */

const currentCreator: SQL = sql`nullif(current_setting('app.creator_id', true), '')::uuid`;
const currentUser: SQL = sql`nullif(current_setting('app.user_id', true), '')`;
const currentScope: SQL = sql`nullif(current_setting('app.team_scope', true), '')`;
const isCreatorAccount: SQL = sql`current_setting('app.account_role', true) = 'creator'`;
const notCreatorAccount: SQL = sql`current_setting('app.account_role', true) is distinct from 'creator'`;
const hers = (creatorId: PgColumn): SQL => sql`${isCreatorAccount} and ${creatorId} = ${currentCreator}`;
const herTeam = (creatorId: PgColumn): SQL =>
  sql`${notCreatorAccount} and ${currentUser} is not null and ${creatorId} = ${currentCreator}`;
const herOwner = (creatorId: PgColumn): SQL =>
  sql`${notCreatorAccount} and ${currentScope} = 'owner' and ${creatorId} = ${currentCreator}`;
const ticking = (creatorId: PgColumn): SQL =>
  sql`${creatorId} = ${currentCreator} and nullif(current_setting('app.job', true), '') = 'creator_questions'`;
/** He asked it and nobody else did. In words: the asks are declared after the questions they belong to. */
const hisAlone = (questionId: PgColumn): SQL =>
  sql`exists (select 1 from creator_question_asks a where a.question_id = ${questionId} and a.asked_by = ${currentUser}) and not exists (select 1 from creator_question_asks a where a.question_id = ${questionId} and a.asked_by <> ${currentUser})`;
const max = (n: number): SQL => sql.raw(String(n));

export const creatorQuestions = pgTable(
  'creator_questions',
  {
    /** Chosen by the device that asks: a replay writes nothing twice. */
    id: uuid('id').primaryKey(),
    creatorId: uuid('creator_id')
      .notNull()
      .references(() => creators.id),
    /** What it is about (`questionSubject`): one live question per subject. */
    subject: text('subject').notNull(),
    question: text('question').notNull(),
    state: enumText('state').notNull().default('waiting'),
    /** She said it of herself, or closed the subject: nobody asked. Who did is on the asks, closed to her account. */
    herself: boolean('herself').notNull().default(false),
    createdAt: createdAt(),
    /** The line of her sheet he had read when he asked all the same. */
    sheetSays: text('sheet_says'),
    /** « Plus tard »: not before then. */
    laterUntil: timestampTz('later_until'),
    answer: text('answer'),
    audience: enumText('audience'),
    lasts: enumText('lasts'),
    /** The end of an answer « cette semaine ». */
    validUntil: timestampTz('valid_until'),
    answeredBy: text('answered_by').references(() => user.id),
    answeredAt: timestampTz('answered_at'),
    /** « Ma fiche se trompe », until the owner settled it: nobody uses the answer. */
    correctsSheet: boolean('corrects_sheet').notNull().default(false),
    settledAt: timestampTz('settled_at'),
    /** The agency heard that it drags: told once. */
    lateToldAt: timestampTz('late_told_at'),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex('creator_questions_subject_live_unique')
      .on(t.creatorId, t.subject)
      .where(sql`${t.state} in ('waiting', 'answered', 'refused')`),
    index('creator_questions_creator_state_idx').on(t.creatorId, t.state, t.createdAt),
    enumCheck('creator_questions', t.state, QUESTION_STATES),
    enumCheck('creator_questions', t.audience, QUESTION_AUDIENCES),
    enumCheck('creator_questions', t.lasts, QUESTION_LASTS),
    check(
      'creator_questions_text_check',
      sql`char_length(${t.question}) between 1 and ${max(QUESTION_MAX)} and char_length(${t.subject}) between 1 and ${max(QUESTION_MAX)} and char_length(${t.answer}) between 1 and ${max(QUESTION_ANSWER_MAX)} and char_length(${t.sheetSays}) between 1 and ${max(QUESTION_SHEET_MAX)}`,
    ),
    // An answer is whole or absent: the words, who may know them, how long, by whom, when.
    check(
      'creator_questions_answered_check',
      sql`(${t.answer} is null) = (${t.audience} is null) and (${t.answer} is null) = (${t.lasts} is null) and (${t.state} <> 'answered' or ${t.answer} is not null) and (${t.state} not in ('answered', 'refused') or (${t.answeredBy} is not null and ${t.answeredAt} is not null))`,
    ),
    check(
      'creator_questions_week_check',
      sql`(${t.validUntil} is not null) = (${t.lasts} is not distinct from 'week')`,
    ),
    pgPolicy('hers_read', { for: 'select', using: hers(t.creatorId) }),
    pgPolicy('hers_say', {
      for: 'insert',
      withCheck: sql`${hers(t.creatorId)} and ${t.herself} and ${t.answeredBy} = ${currentUser}`,
    }),
    pgPolicy('hers_answer', {
      for: 'update',
      using: sql`${hers(t.creatorId)} and ${t.state} in ('waiting', 'answered', 'refused')`,
      withCheck: sql`${hers(t.creatorId)} and (${t.answeredBy} is null or ${t.answeredBy} = ${currentUser})`,
    }),
    pgPolicy('team_read', { for: 'select', using: herTeam(t.creatorId) }),
    pgPolicy('team_ask', {
      for: 'insert',
      withCheck: sql`${herTeam(t.creatorId)} and not ${t.herself} and ${t.state} = 'waiting' and ${t.answer} is null`,
    }),
    // He takes back a question of his own she has not answered.
    pgPolicy('team_withdraw', {
      for: 'update',
      using: sql`${herTeam(t.creatorId)} and ${hisAlone(t.id)} and ${t.state} = 'waiting'`,
      withCheck: sql`${herTeam(t.creatorId)} and ${hisAlone(t.id)} and ${t.state} = 'withdrawn' and ${t.answer} is null`,
    }),
    // An answer of a week, once its week is over, makes room for the question again.
    pgPolicy('team_end', {
      for: 'update',
      using: sql`${herTeam(t.creatorId)} and ${t.state} = 'answered' and ${t.validUntil} <= now()`,
      withCheck: sql`${herTeam(t.creatorId)} and ${t.state} = 'ended' and ${t.validUntil} <= now()`,
    }),
    pgPolicy('owner_answer', {
      for: 'update',
      using: sql`${herOwner(t.creatorId)} and ${t.state} in ('waiting', 'answered')`,
      withCheck: herOwner(t.creatorId),
    }),
    tenantJobRead('tick_read', t.creatorId, 'creator_questions'),
    pgPolicy('tick_late', {
      for: 'update',
      using: sql`${ticking(t.creatorId)} and ${t.state} = 'waiting' and ${t.lateToldAt} is null`,
      withCheck: sql`${ticking(t.creatorId)} and ${t.state} = 'waiting' and ${t.lateToldAt} is not null`,
    }),
  ],
);

/**
 * Which fan it was asked for, by whom: the story whoever holds him next reads. Closed to her own account, which counts
 * the fans of a question through `creator_question_fans` (migration 0373) and learns nothing else.
 */
export const creatorQuestionAsks = pgTable(
  'creator_question_asks',
  {
    id: uuid('id').primaryKey(),
    questionId: uuid('question_id')
      .notNull()
      .references(() => creatorQuestions.id),
    /** `null`: asked from « Aujourd'hui », for no fan in particular. */
    conversationId: uuid('conversation_id').references(() => conversations.id),
    creatorId: uuid('creator_id')
      .notNull()
      .references(() => creators.id),
    askedBy: text('asked_by')
      .notNull()
      .references(() => user.id),
    askedByName: text('asked_by_name').notNull(),
    createdAt: createdAt(),
    saidAt: timestampTz('said_at'),
    saidBy: text('said_by').references(() => user.id),
  },
  (t) => [
    uniqueIndex('creator_question_asks_fan_unique')
      .on(t.questionId, t.conversationId)
      .where(sql`${t.conversationId} is not null`),
    uniqueIndex('creator_question_asks_everybody_unique')
      .on(t.questionId, t.askedBy)
      .where(sql`${t.conversationId} is null`),
    index('creator_question_asks_creator_idx').on(t.creatorId, t.conversationId),
    check('creator_question_asks_said_check', sql`(${t.saidAt} is null) = (${t.saidBy} is null)`),
    pgPolicy('team_read', { for: 'select', using: herTeam(t.creatorId) }),
    pgPolicy('team_ask', {
      for: 'insert',
      withCheck: sql`${herTeam(t.creatorId)} and ${t.askedBy} = ${currentUser} and ${t.saidAt} is null`,
    }),
    // Whoever holds the fan now says he was told, not only who asked.
    pgPolicy('team_said', {
      for: 'update',
      using: sql`${herTeam(t.creatorId)} and ${t.saidAt} is null`,
      withCheck: sql`${herTeam(t.creatorId)} and ${t.saidBy} = ${currentUser}`,
    }),
    tenantJobRead('tick_read', t.creatorId, 'creator_questions'),
  ],
);

/** Each time an answer of hers was copied for a fan: she reads how many (`creator_question_served`), never by whom. */
export const creatorQuestionUses = pgTable(
  'creator_question_uses',
  {
    id: uuid('id').primaryKey(),
    creatorId: uuid('creator_id')
      .notNull()
      .references(() => creators.id),
    questionId: uuid('question_id')
      .notNull()
      .references(() => creatorQuestions.id),
    usedBy: text('used_by')
      .notNull()
      .references(() => user.id),
    createdAt: createdAt(),
  },
  (t) => [
    index('creator_question_uses_creator_idx').on(t.creatorId, t.createdAt),
    pgPolicy('team_read', { for: 'select', using: herTeam(t.creatorId) }),
    pgPolicy('team_use', {
      for: 'insert',
      withCheck: sql`${herTeam(t.creatorId)} and ${t.usedBy} = ${currentUser}`,
    }),
  ],
);

/** The owner's: how many a day, and after how long the agency hears of one. No row: nobody asks her anything. */
export const creatorQuestionSettings = pgTable(
  'creator_question_settings',
  {
    creatorId: uuid('creator_id')
      .primaryKey()
      .references(() => creators.id),
    dailyMax: integer('daily_max'),
    lateAfterHours: integer('late_after_hours'),
    /** « En attendant, dis-lui », in the agency's words. */
    waitingPhrases: text('waiting_phrases')
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    updatedBy: text('updated_by')
      .notNull()
      .references(() => user.id),
    updatedAt: updatedAt(),
  },
  (t) => [
    check(
      'creator_question_settings_range_check',
      sql`${t.dailyMax} between 1 and 20 and ${t.lateAfterHours} between 1 and 168 and cardinality(${t.waitingPhrases}) <= ${max(WAITING_PHRASES_MAX)}`,
    ),
    pgPolicy('hers_read', { for: 'select', using: hers(t.creatorId) }),
    pgPolicy('team_read', { for: 'select', using: herTeam(t.creatorId) }),
    pgPolicy('owner_insert', {
      for: 'insert',
      withCheck: sql`${herOwner(t.creatorId)} and ${t.updatedBy} = ${currentUser}`,
    }),
    pgPolicy('owner_update', {
      for: 'update',
      using: herOwner(t.creatorId),
      withCheck: sql`${herOwner(t.creatorId)} and ${t.updatedBy} = ${currentUser}`,
    }),
    tenantJobRead('tick_read', t.creatorId, 'creator_questions'),
  ],
);

/** Hers alone: the moments of her day when she may be asked. */
export const creatorQuestionMoments = pgTable(
  'creator_question_moments',
  {
    creatorId: uuid('creator_id')
      .primaryKey()
      .references(() => creators.id),
    /** Minutes of her day, in her zone. */
    moments: integer('moments').array().notNull(),
    updatedBy: text('updated_by')
      .notNull()
      .references(() => user.id),
    updatedAt: updatedAt(),
  },
  (t) => [
    check(
      'creator_question_moments_range_check',
      sql`cardinality(${t.moments}) <= ${max(QUESTION_MOMENTS_MAX)} and 0 <= all(${t.moments}) and 1439 >= all(${t.moments})`,
    ),
    pgPolicy('hers_read', { for: 'select', using: hers(t.creatorId) }),
    pgPolicy('hers_insert', {
      for: 'insert',
      withCheck: sql`${hers(t.creatorId)} and ${t.updatedBy} = ${currentUser}`,
    }),
    pgPolicy('hers_update', {
      for: 'update',
      using: hers(t.creatorId),
      withCheck: sql`${hers(t.creatorId)} and ${t.updatedBy} = ${currentUser}`,
    }),
    pgPolicy('team_read', { for: 'select', using: herTeam(t.creatorId) }),
    tenantJobRead('tick_read', t.creatorId, 'creator_questions'),
  ],
);
