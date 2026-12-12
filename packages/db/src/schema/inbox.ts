import { sql, type SQL } from 'drizzle-orm';
import { check, index, pgPolicy, pgTable, primaryKey, text } from 'drizzle-orm/pg-core';

import { user } from './auth';
import { createdAt, timestampTz } from './columns';

const currentUser: SQL = sql`nullif(current_setting('app.user_id', true), '')`;

/**
 * « Plus tard » in « À toi » (ADR 0188 § 4): a line one account put aside, until when. Each account reads and writes
 * its own rows only (own_rows), so that it follows the person from the computer to the phone and nobody else sees what
 * he put aside. The key names a kind and a subject, never a word typed by someone (`InboxLineKeySchema`). A row past
 * its time is dead weight, never read as active: the store reads `until > now()`, and writes over it.
 */
export const inboxSnoozes = pgTable(
  'inbox_snoozes',
  {
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    lineKey: text('line_key').notNull(),
    until: timestampTz('until').notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.lineKey] }),
    index('inbox_snoozes_user_until_idx').on(t.userId, t.until),
    check('inbox_snoozes_key_check', sql`${t.lineKey} ~ '^[A-Za-z0-9:._-]{1,160}$'`),
    pgPolicy('own_rows', {
      for: 'all',
      using: sql`${t.userId} = ${currentUser}`,
      withCheck: sql`${t.userId} = ${currentUser}`,
    }),
  ],
);
