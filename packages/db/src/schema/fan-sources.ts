import { FAN_BOOST_KINDS, FAN_SOURCE_MINUTES_MAX, TrackingLinkPlacementSchema } from '@impera/contracts';
import { sql, type SQL } from 'drizzle-orm';
import {
  check,
  date,
  integer,
  pgPolicy,
  pgTable,
  primaryKey,
  uuid,
  type PgColumn,
} from 'drizzle-orm/pg-core';

import { createdAt, enumCheck, enumText, notCreatorAccount, updatedAt } from './columns';
import { creators } from './tenancy';

/*
 * What the owner notes by hand beside a creator's tracking links (ADR 0206): his hours by source, his visibility
 * boosts, his minimum, her last public post and her rank in the platform's Discover. Read and written by the owner
 * alone, in her creator, under the app role; no job reads them, and the service role has no right on them.
 */

const ownerInHers = (creatorId: PgColumn): SQL =>
  sql`${notCreatorAccount} and ${creatorId} = nullif(current_setting('app.creator_id', true), '')::uuid and nullif(current_setting('app.team_scope', true), '') = 'owner'`;

const ownerOnly = (creatorId: PgColumn) =>
  pgPolicy('owner_only', { for: 'all', using: ownerInHers(creatorId), withCheck: ownerInHers(creatorId) });

const creatorId = () =>
  uuid('creator_id')
    .notNull()
    .references(() => creators.id, { onDelete: 'cascade' });

/** His time on a source, in minutes a week; null once he took it back. */
export const fanSourceHours = pgTable(
  'fan_source_hours',
  {
    creatorId: creatorId(),
    source: enumText('source').notNull(),
    minutesPerWeek: integer('minutes_per_week'),
    updatedAt: updatedAt(),
  },
  (t) => [
    primaryKey({ name: 'fan_source_hours_pk', columns: [t.creatorId, t.source] }),
    enumCheck('fan_source_hours', t.source, TrackingLinkPlacementSchema.options),
    check(
      'fan_source_hours_minutes_check',
      sql`${t.minutesPerWeek} between 1 and ${sql.raw(String(FAN_SOURCE_MINUTES_MAX))}`,
    ),
    ownerOnly(t.creatorId),
  ],
);

/** A boost he bought on the platform: its day and what he paid, VAT included, in euro cents (ADR 0011). */
export const fanBoosts = pgTable(
  'fan_boosts',
  {
    creatorId: creatorId(),
    /** Made by the screen: the same one twice is one boost. Unique in her creator, so another's is never met. */
    id: uuid('id').notNull(),
    kind: enumText('kind').notNull(),
    day: date('day', { mode: 'string' }).notNull(),
    paidMinor: integer('paid_minor').notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    primaryKey({ name: 'fan_boosts_pk', columns: [t.creatorId, t.id] }),
    enumCheck('fan_boosts', t.kind, FAN_BOOST_KINDS),
    check('fan_boosts_paid_check', sql`${t.paidMinor} > 0`),
    ownerOnly(t.creatorId),
  ],
);

/** One row per creator; no row, nothing noted. */
export const fanSourceSettings = pgTable(
  'fan_source_settings',
  {
    creatorId: creatorId().primaryKey(),
    /** The fans a source needs over the span to be compared; null until he sets it. */
    minimumFans: integer('minimum_fans'),
    lastPublicPostOn: date('last_public_post_on', { mode: 'string' }),
    discoverRank: integer('discover_rank'),
    /** The day he read it. */
    discoverRankOn: date('discover_rank_on', { mode: 'string' }),
    updatedAt: updatedAt(),
  },
  (t) => [
    check('fan_source_settings_minimum_check', sql`${t.minimumFans} > 0`),
    check('fan_source_settings_rank_check', sql`${t.discoverRank} > 0`),
    check(
      'fan_source_settings_rank_day_check',
      sql`(${t.discoverRank} is null) = (${t.discoverRankOn} is null)`,
    ),
    ownerOnly(t.creatorId),
  ],
);
