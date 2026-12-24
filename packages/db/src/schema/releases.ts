import {
  RELEASE_AUDIENCES,
  RELEASE_CONTEXT_MAX,
  RELEASE_PART_STATES,
  RELEASE_PARTS,
  RELEASE_REMOVAL_REASONS,
  RELEASE_TEXT_MAX,
  RELEASE_TITLE_MAX,
} from '@impera/contracts';
import { sql, type SQL } from 'drizzle-orm';
import {
  boolean,
  check,
  date,
  foreignKey,
  index,
  pgPolicy,
  pgTable,
  primaryKey,
  text,
  unique,
  uuid,
  type PgColumn,
} from 'drizzle-orm/pg-core';

import { user } from './auth';
import { createdAt, enumCheck, enumText, id, notCreatorAccount, timestampTz, updatedAt } from './columns';
import { contentDrops } from './content-drops';
import { creators } from './tenancy';

/*
 * Her releases (« sorties », ADR 0205): a session of hers going out on Reveal as a story, a post and a Mass DM. Written
 * by the code that prepares them, one creator at a time (`withTenantJob(…, 'releases', …)`), once per drop. The owner
 * and an active manager read and move them; she reads her own, takes a part back and proposes her words (the trigger
 * `guard_release_part_change` holds her to that); a chatter reads none. Nothing is ever deleted.
 */

const currentCreator: SQL = sql`nullif(current_setting('app.creator_id', true), '')::uuid`;
const currentScope: SQL = sql`nullif(current_setting('app.team_scope', true), '')`;
const isCreatorAccount: SQL = sql`current_setting('app.account_role', true) = 'creator'`;
const hers = (creatorId: PgColumn): SQL => sql`${isCreatorAccount} and ${creatorId} = ${currentCreator}`;
const currentUser: SQL = sql`nullif(current_setting('app.user_id', true), '')`;
/** The owner, or an active manager for the creators of his list (ADR 0205 § 3): held here too, not by the code alone. */
const ofHerTeam = (creatorId: PgColumn): SQL =>
  sql`${notCreatorAccount} and ${creatorId} = ${currentCreator} and (${currentScope} = 'owner' or (${currentScope} = 'agency' and exists (select 1 from "user" u where u.id = ${currentUser} and ${creatorId} = any(u.creator_ids))))`;
const preparing = (creatorId: PgColumn): SQL =>
  sql`${creatorId} = ${currentCreator} and nullif(current_setting('app.job', true), '') = 'releases'`;
const upTo = (max: number): SQL => sql.raw(String(max));

export const releases = pgTable(
  'releases',
  {
    id: id(),
    creatorId: uuid('creator_id')
      .notNull()
      .references(() => creators.id),
    /** The drop it was prepared from. */
    sourceDropId: uuid('source_drop_id').notNull(),
    title: text('title').notNull(),
    audience: enumText('audience').notNull(),
    /** Her calendar day of departure. */
    day: date('day', { mode: 'string' }).notNull(),
    /** What Lyah may say of it once a part is online. */
    context: text('context').notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique('releases_creator_unique').on(t.id, t.creatorId),
    unique('releases_drop_unique').on(t.creatorId, t.sourceDropId),
    foreignKey({
      name: 'releases_drop_fk',
      columns: [t.sourceDropId, t.creatorId],
      foreignColumns: [contentDrops.id, contentDrops.creatorId],
    }),
    index('releases_day_idx').on(t.creatorId, t.day),
    enumCheck('releases', t.audience, RELEASE_AUDIENCES),
    check(
      'releases_text_check',
      sql`char_length(${t.title}) between 1 and ${upTo(RELEASE_TITLE_MAX)} and char_length(${t.context}) between 1 and ${upTo(RELEASE_CONTEXT_MAX)}`,
    ),
    pgPolicy('hers_read', { for: 'select', using: hers(t.creatorId) }),
    pgPolicy('team_read', { for: 'select', using: ofHerTeam(t.creatorId) }),
    pgPolicy('team_update', {
      for: 'update',
      using: ofHerTeam(t.creatorId),
      withCheck: ofHerTeam(t.creatorId),
    }),
    pgPolicy('preparing_read', { for: 'select', using: preparing(t.creatorId) }),
    pgPolicy('preparing_insert', { for: 'insert', withCheck: preparing(t.creatorId) }),
  ],
);

export const releaseParts = pgTable(
  'release_parts',
  {
    releaseId: uuid('release_id').notNull(),
    creatorId: uuid('creator_id')
      .notNull()
      .references(() => creators.id),
    kind: enumText('kind').notNull(),
    at: timestampTz('at').notNull(),
    text: text('text').notNull(),
    dropId: uuid('drop_id').notNull(),
    /** One file of the drop; null when it goes out whole. */
    fileId: uuid('file_id'),
    state: enumText('state').notNull().default('to_review'),
    removalReason: enumText('removal_reason'),
    /** Said online before it had to be deleted. */
    wasOnline: boolean('was_online').notNull().default(false),
    /** Her own words, waiting for the agency. */
    herWords: text('her_words'),
    /** The last person who said where it stands in Reveal. */
    saidBy: text('said_by').references(() => user.id),
    saidAt: timestampTz('said_at'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    primaryKey({ name: 'release_parts_pk', columns: [t.releaseId, t.kind] }),
    foreignKey({
      name: 'release_parts_release_fk',
      columns: [t.releaseId, t.creatorId],
      foreignColumns: [releases.id, releases.creatorId],
    }),
    foreignKey({
      name: 'release_parts_drop_fk',
      columns: [t.dropId, t.creatorId],
      foreignColumns: [contentDrops.id, contentDrops.creatorId],
    }),
    index('release_parts_state_idx').on(t.creatorId, t.state),
    enumCheck('release_parts', t.kind, RELEASE_PARTS),
    enumCheck('release_parts', t.state, RELEASE_PART_STATES),
    enumCheck('release_parts', t.removalReason, RELEASE_REMOVAL_REASONS),
    check(
      'release_parts_text_check',
      sql`char_length(${t.text}) between 1 and ${upTo(RELEASE_TEXT_MAX)} and (${t.herWords} is null or char_length(${t.herWords}) between 1 and ${upTo(RELEASE_TEXT_MAX)})`,
    ),
    // A reason exactly when it must be deleted, or was.
    check(
      'release_parts_removal_check',
      sql`(${t.state} in ('removal_due', 'removed')) = (${t.removalReason} is not null)`,
    ),
    check('release_parts_said_check', sql`(${t.saidBy} is null) = (${t.saidAt} is null)`),
    pgPolicy('hers_read', { for: 'select', using: hers(t.creatorId) }),
    pgPolicy('hers_update', {
      for: 'update',
      using: hers(t.creatorId),
      withCheck: hers(t.creatorId),
    }),
    pgPolicy('team_read', { for: 'select', using: ofHerTeam(t.creatorId) }),
    pgPolicy('team_update', {
      for: 'update',
      using: ofHerTeam(t.creatorId),
      withCheck: ofHerTeam(t.creatorId),
    }),
    pgPolicy('preparing_read', { for: 'select', using: preparing(t.creatorId) }),
    pgPolicy('preparing_insert', { for: 'insert', withCheck: preparing(t.creatorId) }),
  ],
);
