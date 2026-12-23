import { sql, type SQL } from 'drizzle-orm';
import { boolean, check, date, integer, pgPolicy, pgTable, text } from 'drizzle-orm/pg-core';

import { user } from './auth';
import { updatedAt } from './columns';

const currentUser: SQL = sql`nullif(current_setting('app.user_id', true), '')`;

/**
 * An account's « point du matin » (ADR 0202): whether it is on, its hour, when a creator without a sale is flagged,
 * and the last brief read. No row means off. Each account reads and writes its own row only; the job that rings reads
 * it under the account's own context.
 */
export const morningBriefSettings = pgTable(
  'morning_brief_settings',
  {
    userId: text('user_id')
      .primaryKey()
      .references(() => user.id, { onDelete: 'cascade' }),
    enabled: boolean('enabled').notNull(),
    hour: integer('hour').notNull(),
    silentFromDays: integer('silent_from_days'),
    /** The day of the last brief he closed with « C'est vu ». */
    seenDay: date('seen_day', { mode: 'string' }),
    updatedAt: updatedAt(),
  },
  (t) => [
    check('morning_brief_settings_hour_check', sql`${t.hour} between 0 and 23`),
    check('morning_brief_settings_silent_check', sql`${t.silentFromDays} between 1 and 7`),
    pgPolicy('own_rows', {
      for: 'all',
      using: sql`${t.userId} = ${currentUser}`,
      withCheck: sql`${t.userId} = ${currentUser}`,
    }),
  ],
);
