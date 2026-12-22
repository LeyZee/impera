import { sql, type SQL } from 'drizzle-orm';
import { boolean, check, date, integer, pgPolicy, pgTable, primaryKey, text } from 'drizzle-orm/pg-core';

import { user } from './auth';
import { updatedAt } from './columns';

const currentUser: SQL = sql`nullif(current_setting('app.user_id', true), '')`;

/**
 * What an account opens (ADR 0201): one row per screen and day, with a number. The screen is its route's pattern, from
 * a closed list the contract holds (`COUNTED_SCREENS`), never an address with an id. Each account reads and writes its
 * own rows only; no job reads them.
 */
export const screenOpens = pgTable(
  'screen_opens',
  {
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    screen: text('screen').notNull(),
    day: date('day', { mode: 'string' }).notNull(),
    opens: integer('opens').notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.screen, t.day] }),
    check('screen_opens_screen_check', sql`${t.screen} ~ '^/[A-Za-z$/-]{0,80}$'`),
    check('screen_opens_opens_check', sql`${t.opens} > 0`),
    pgPolicy('own_rows', {
      for: 'all',
      using: sql`${t.userId} = ${currentUser}`,
      withCheck: sql`${t.userId} = ${currentUser}`,
    }),
  ],
);

/** Whether an account's screens are counted (ADR 0201 § 4); no row means yes. */
export const screenUsageSettings = pgTable(
  'screen_usage_settings',
  {
    userId: text('user_id')
      .primaryKey()
      .references(() => user.id, { onDelete: 'cascade' }),
    enabled: boolean('enabled').notNull(),
    updatedAt: updatedAt(),
  },
  (t) => [
    pgPolicy('own_rows', {
      for: 'all',
      using: sql`${t.userId} = ${currentUser}`,
      withCheck: sql`${t.userId} = ${currentUser}`,
    }),
  ],
);
