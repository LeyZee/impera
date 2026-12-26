import { sql } from 'drizzle-orm';
import { check, foreignKey, integer, pgTable, primaryKey, uuid } from 'drizzle-orm/pg-core';

import { closedToCreator, tenantPolicy, timestampTz } from './columns';
import { creators, platformAccounts } from './tenancy';

/**
 * How many fans of an account were online, once a quarter of an hour (« Ses fans en ligne », 26/12/2026): a number,
 * never who. A quarter not read has no row; one the platform refused the key for has a row without a number. Never
 * changed nor deleted.
 */
export const fansOnlineCounts = pgTable(
  'fans_online_counts',
  {
    platformAccountId: uuid('platform_account_id').notNull(),
    creatorId: uuid('creator_id')
      .notNull()
      .references(() => creators.id),
    /** Start of the quarter of an hour. */
    at: timestampTz('at').notNull(),
    online: integer('online'),
  },
  (t) => [
    // Her page reads one creator's weeks: she comes first.
    primaryKey({ name: 'fans_online_counts_pk', columns: [t.creatorId, t.at, t.platformAccountId] }),
    foreignKey({
      name: 'fans_online_counts_account_fk',
      columns: [t.platformAccountId, t.creatorId],
      foreignColumns: [platformAccounts.id, platformAccounts.creatorId],
    }),
    check('fans_online_counts_online_check', sql`${t.online} >= 0`),
    tenantPolicy(t.creatorId),
    closedToCreator(),
  ],
);
