import {
  ARRIVAL_DELAY_SECONDS_MAX,
  ARRIVAL_MEDIA_SECONDS_MAX,
  ARRIVAL_OPENERS_MAX,
  ArrivalMediaSchema,
  ArrivalSlotSchema,
  WelcomeGestureSchema,
} from '@impera/contracts';
import { sql, type SQL } from 'drizzle-orm';
import {
  boolean,
  check,
  foreignKey,
  index,
  integer,
  jsonb,
  pgPolicy,
  pgTable,
  primaryKey,
  text,
  uniqueIndex,
  uuid,
  type PgColumn,
} from 'drizzle-orm/pg-core';

import { user } from './auth';
import { closedToCreator, createdAt, enumCheck, enumText, tenantPolicy, timestampTz } from './columns';
import { creators, platformAccounts } from './tenancy';

/*
 * What a new subscriber receives, as the agency pastes it in the platform (contracts `fan-arrival.ts`): one row per
 * version of a text, never changed nor deleted, so a trial knows what was in place on each side of it. Written by the
 * owner or by an active manager who has her on his list; read inside her tenant (the poll tells her welcome apart with
 * it) and by her own account, which rereads what goes out in her name and never writes here.
 */

const currentCreator: SQL = sql`nullif(current_setting('app.creator_id', true), '')::uuid`;
const currentScope: SQL = sql`nullif(current_setting('app.team_scope', true), '')`;
const isCreatorAccount: SQL = sql`current_setting('app.account_role', true) = 'creator'`;
const notCreatorAccount: SQL = sql`current_setting('app.account_role', true) is distinct from 'creator'`;
const currentUser: SQL = sql`nullif(current_setting('app.user_id', true), '')`;

export const arrivalTexts = pgTable(
  'arrival_texts',
  {
    /** Chosen by the client: a replay writes nothing twice. */
    id: uuid('id').primaryKey(),
    creatorId: uuid('creator_id')
      .notNull()
      .references(() => creators.id),
    slot: enumText('slot').notNull(),
    texts: text('texts').array().notNull(),
    media: enumText('media').notNull(),
    mediaSeconds: integer('media_seconds'),
    /** The media of her vault, by the platform's ids; none beside a `media`, nobody chose it here. */
    mediaRefs: text('media_refs')
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    delaySeconds: integer('delay_seconds'),
    /** Said pasted in the platform at `created_at`; false, written and waiting. */
    pasted: boolean('pasted').notNull(),
    createdBy: text('created_by')
      .notNull()
      .references(() => user.id),
    createdAt: createdAt(),
  },
  (t) => [
    index('arrival_texts_creator_created_idx').on(t.creatorId, t.createdAt),
    enumCheck('arrival_texts', t.slot, ArrivalSlotSchema.options),
    enumCheck('arrival_texts', t.media, ArrivalMediaSchema.options),
    check(
      'arrival_texts_texts_check',
      sql`cardinality(${t.texts}) <= ${sql.raw(String(ARRIVAL_OPENERS_MAX))} and (${t.slot} = 'openers' or cardinality(${t.texts}) <= 1)`,
    ),
    check(
      'arrival_texts_media_seconds_check',
      sql`${t.mediaSeconds} between 1 and ${sql.raw(String(ARRIVAL_MEDIA_SECONDS_MAX))}`,
    ),
    check(
      'arrival_texts_delay_seconds_check',
      sql`${t.delaySeconds} between 0 and ${sql.raw(String(ARRIVAL_DELAY_SECONDS_MAX))}`,
    ),
    check(
      'arrival_texts_media_refs_check',
      sql`cardinality(${t.mediaRefs}) = 0 or (${t.media} <> 'none' and cardinality(${t.mediaRefs}) <= 30)`,
    ),
    pgPolicy('creator_no_insert', { as: 'restrictive', for: 'insert', withCheck: notCreatorAccount }),
    pgPolicy('tenant_read', { for: 'select', using: sql`${t.creatorId} = ${currentCreator}` }),
    pgPolicy('agency_insert', {
      for: 'insert',
      withCheck: sql`${t.creatorId} = ${currentCreator} and ${t.createdBy} = ${currentUser} and (${currentScope} = 'owner' or (${currentScope} = 'agency' and exists (select 1 from "user" u where u.id = ${currentUser} and ${t.creatorId} = any(u.creator_ids))))`,
    }),
  ],
);

/** The versions she said she reread (`GET /v1/creator-space/arrival`): hers to add, never changed nor deleted. */
export const arrivalReads = pgTable(
  'arrival_reads',
  {
    creatorId: uuid('creator_id')
      .notNull()
      .references(() => creators.id),
    textId: uuid('text_id')
      .notNull()
      .references(() => arrivalTexts.id),
    readBy: text('read_by')
      .notNull()
      .references(() => user.id),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.creatorId, t.textId] }),
    pgPolicy('tenant_read', { for: 'select', using: sql`${t.creatorId} = ${currentCreator}` }),
    // Only a text of hers: the row she names is read under her own policies.
    pgPolicy('creator_insert', {
      for: 'insert',
      withCheck: sql`${isCreatorAccount} and ${t.creatorId} = ${currentCreator} and ${t.readBy} = ${currentUser} and exists (select 1 from arrival_texts a where a.id = ${t.textId} and a.creator_id = ${t.creatorId})`,
    }),
  ],
);

/** The owner, or an active manager who has her on his list. */
const agencyOf = (creatorId: PgColumn): SQL =>
  sql`${creatorId} = ${currentCreator} and (${currentScope} = 'owner' or (${currentScope} = 'agency' and exists (select 1 from "user" u where u.id = ${currentUser} and ${creatorId} = any(u.creator_ids))))`;

/**
 * Her welcome's chain as last read at the platform with the agency's key (ADR 0214), one row per account: the poll tells
 * her automatic messages apart with it. `steps` is read through `WelcomeStepSchema`.
 */
export const welcomeReads = pgTable(
  'welcome_reads',
  {
    platformAccountId: uuid('platform_account_id').primaryKey(),
    creatorId: uuid('creator_id')
      .notNull()
      .references(() => creators.id),
    steps: jsonb('steps').notNull(),
    readAt: timestampTz('read_at').notNull(),
  },
  (t) => [
    foreignKey({
      name: 'welcome_reads_account_creator_fk',
      columns: [t.platformAccountId, t.creatorId],
      foreignColumns: [platformAccounts.id, platformAccounts.creatorId],
    }),
    index('welcome_reads_creator_idx').on(t.creatorId),
    check('welcome_reads_steps_check', sql`jsonb_typeof(${t.steps}) = 'array'`),
    pgPolicy('tenant_read', { for: 'select', using: sql`${t.creatorId} = ${currentCreator}` }),
    pgPolicy('agency_insert', { for: 'insert', withCheck: agencyOf(t.creatorId) }),
    pgPolicy('agency_update', {
      for: 'update',
      using: agencyOf(t.creatorId),
      withCheck: agencyOf(t.creatorId),
    }),
    closedToCreator(),
  ],
);

export const WELCOME_WRITE_OUTCOMES = ['done', 'text_refused', 'refused', 'not_done'] as const;

/**
 * Each time the owner asked the platform for another chain (ADR 0214): what was sent there before, what was asked, and
 * how it ended. Written before the platform is asked, so that a lost answer is read again there and never asked blindly;
 * at most one open per account. Never deleted: the last one done holds the chain to come back to.
 */
export const welcomeWrites = pgTable(
  'welcome_writes',
  {
    /** Chosen by the client: the same gesture again is not a second one. */
    id: uuid('id').primaryKey(),
    creatorId: uuid('creator_id')
      .notNull()
      .references(() => creators.id),
    platformAccountId: uuid('platform_account_id').notNull(),
    gesture: enumText('gesture').notNull(),
    before: jsonb('before').notNull(),
    steps: jsonb('steps').notNull(),
    askedBy: text('asked_by')
      .notNull()
      .references(() => user.id),
    askedAt: timestampTz('asked_at').notNull(),
    /** Null while nobody knows whether it is in place. */
    outcome: enumText('outcome'),
    settledAt: timestampTz('settled_at'),
  },
  (t) => [
    foreignKey({
      name: 'welcome_writes_account_creator_fk',
      columns: [t.platformAccountId, t.creatorId],
      foreignColumns: [platformAccounts.id, platformAccounts.creatorId],
    }),
    index('welcome_writes_creator_idx').on(t.creatorId, t.askedAt),
    uniqueIndex('welcome_writes_open_unique')
      .on(t.platformAccountId)
      .where(sql`${t.outcome} is null`),
    enumCheck('welcome_writes', t.gesture, WelcomeGestureSchema.exclude(['keep']).options),
    enumCheck('welcome_writes', t.outcome, WELCOME_WRITE_OUTCOMES),
    check('welcome_writes_settled_check', sql`(${t.outcome} is null) = (${t.settledAt} is null)`),
    check(
      'welcome_writes_steps_check',
      sql`jsonb_typeof(${t.before}) = 'array' and jsonb_typeof(${t.steps}) = 'array'`,
    ),
    pgPolicy('agency_read', { for: 'select', using: agencyOf(t.creatorId) }),
    // Hers to nobody but the owner: what leaves in her name.
    pgPolicy('owner_insert', {
      for: 'insert',
      withCheck: sql`${t.creatorId} = ${currentCreator} and ${currentScope} = 'owner' and ${t.askedBy} = ${currentUser}`,
    }),
    // Whoever reads the platform again says how it ended.
    pgPolicy('agency_update', {
      for: 'update',
      using: sql`${agencyOf(t.creatorId)} and ${t.outcome} is null`,
      withCheck: agencyOf(t.creatorId),
    }),
    closedToCreator(),
  ],
);

/**
 * Who is subscribed to her at the platform (ADR 0214), read each hour with the agency's key: he is subscribed now when
 * `read_at` is his account's last whole reading (`subscriber_reads`). Nobody is taken out: a reading he is not in leaves
 * his row behind.
 */
export const platformSubscribers = pgTable(
  'platform_subscribers',
  {
    platformAccountId: uuid('platform_account_id').notNull(),
    creatorId: uuid('creator_id')
      .notNull()
      .references(() => creators.id),
    platformFanId: text('platform_fan_id').notNull(),
    subscribedAt: timestampTz('subscribed_at').notNull(),
    readAt: timestampTz('read_at').notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.platformAccountId, t.platformFanId] }),
    foreignKey({
      name: 'platform_subscribers_account_creator_fk',
      columns: [t.platformAccountId, t.creatorId],
      foreignColumns: [platformAccounts.id, platformAccounts.creatorId],
    }),
    index('platform_subscribers_creator_idx').on(t.creatorId, t.subscribedAt),
    tenantPolicy(t.creatorId),
    closedToCreator(),
  ],
);

/** The readings of each account's subscribers: the last one that went to its end, and the last one tried. */
export const subscriberReads = pgTable(
  'subscriber_reads',
  {
    platformAccountId: uuid('platform_account_id').primaryKey(),
    creatorId: uuid('creator_id')
      .notNull()
      .references(() => creators.id),
    /** Null, never read whole. */
    readAt: timestampTz('read_at'),
    triedAt: timestampTz('tried_at').notNull(),
  },
  (t) => [
    foreignKey({
      name: 'subscriber_reads_account_creator_fk',
      columns: [t.platformAccountId, t.creatorId],
      foreignColumns: [platformAccounts.id, platformAccounts.creatorId],
    }),
    index('subscriber_reads_creator_idx').on(t.creatorId),
    tenantPolicy(t.creatorId),
    closedToCreator(),
  ],
);
