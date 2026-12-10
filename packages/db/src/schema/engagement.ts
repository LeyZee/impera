import { ENGAGEMENT_MECHANICS, ENGAGEMENT_PLATFORMS } from '@impera/contracts';
import { sql } from 'drizzle-orm';
import { check, index, pgTable, text, uniqueIndex, uuid } from 'drizzle-orm/pg-core';

import { closedToCreator, createdAt, enumCheck, tenantPolicy } from './columns';
import { creators } from './tenancy';

const list = (values: readonly string[]) =>
  sql.raw(`array[${values.map((value) => `'${value.replaceAll("'", "''")}'`).join(', ')}]::text[]`);

/**
 * The engagement mechanics proposed for her public posts (ADR 0190 § 2): the rotation's memory, and the measure of
 * lot 4 later. One row per card asked, the mechanics of its captions; never a text. Written by the jobs in her
 * creator; the agency reads it, her own account does not.
 */
export const engagementMechanicsUsed = pgTable(
  'engagement_mechanics_used',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    creatorId: uuid('creator_id')
      .notNull()
      .references(() => creators.id),
    platform: text('platform').notNull(),
    /** What the mechanics were proposed for, as the module names it (`drop:<id>` for a Reel). */
    subject: text('subject').notNull(),
    mechanics: text('mechanics').array().notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    index('engagement_mechanics_used_recent_idx').on(t.creatorId, t.platform, t.createdAt),
    /** A replayed job records its card once: the rotation never counts the same post twice. */
    uniqueIndex('engagement_mechanics_used_subject_unique').on(t.creatorId, t.platform, t.subject),
    enumCheck('engagement_mechanics_used', t.platform, ENGAGEMENT_PLATFORMS),
    check(
      'engagement_mechanics_used_mechanics_check',
      sql`cardinality(${t.mechanics}) between 1 and 3 and ${t.mechanics} <@ ${list(ENGAGEMENT_MECHANICS)}`,
    ),
    check('engagement_mechanics_used_subject_check', sql`char_length(${t.subject}) between 1 and 200`),
    tenantPolicy(t.creatorId),
    closedToCreator(),
  ],
).enableRLS();
