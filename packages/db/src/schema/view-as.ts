import { VIEW_AS_MAX_MINUTES, VIEW_AS_MIN_MINUTES } from '@impera/contracts';
import { sql } from 'drizzle-orm';
import { boolean, check, index, integer, pgTable, text, uniqueIndex } from 'drizzle-orm/pg-core';

import { user } from './auth';
import { enumCheck, enumText, id, timestampTz, updatedAt } from './columns';

/** How a view ended: left by the viewer, its time over, or the viewer no longer allowed to see that screen. */
export const VIEW_AS_ENDS = ['left', 'expired', 'revoked'] as const;

/**
 * « Voir comme » (EQ-19): one row per time the owner or a manager read a member's screen. The view lives here, tied
 * to the viewer's own session and to its end, never in a request's parameter and never as a session of the member.
 * Never deleted: the owner reads in the Sécurité journal who saw whose screen and when; the member is not told
 * (Charles, 04/12). Never reached by the app role (RLS forced, no policy, revoked from `nirvana_app`); the service role
 * reads, writes a row, and then only its end.
 */
export const viewAsSessions = pgTable(
  'view_as_sessions',
  {
    id: id(),
    /** The viewer's session (`session.id`). Not a foreign key: the row outlives the session it was opened on. */
    sessionId: text('session_id').notNull(),
    viewerUserId: text('viewer_user_id')
      .notNull()
      .references(() => user.id),
    targetUserId: text('target_user_id')
      .notNull()
      .references(() => user.id),
    openedAt: timestampTz('opened_at').notNull().defaultNow(),
    expiresAt: timestampTz('expires_at').notNull(),
    endedAt: timestampTz('ended_at'),
    endedBy: enumText('ended_by'),
  },
  (t) => [
    check('view_as_sessions_not_self_check', sql`${t.viewerUserId} <> ${t.targetUserId}`),
    // The longest view is the rule itself: a row that would last longer cannot be written, whatever the code.
    check(
      'view_as_sessions_length_check',
      sql`${t.expiresAt} > ${t.openedAt} and ${t.expiresAt} <= ${t.openedAt} + make_interval(mins => ${sql.raw(String(VIEW_AS_MAX_MINUTES))})`,
    ),
    check('view_as_sessions_end_check', sql`(${t.endedAt} is null) = (${t.endedBy} is null)`),
    enumCheck('view_as_sessions', t.endedBy, VIEW_AS_ENDS),
    // One view at a time per session.
    uniqueIndex('view_as_sessions_open_unique')
      .on(t.sessionId)
      .where(sql`${t.endedAt} is null`),
    index('view_as_sessions_target_opened_idx').on(t.targetUserId, t.openedAt),
  ],
);

/** How long a view lasts, the owner's choice: one row at most (EQ-19). Closed like the table above. */
export const viewAsSettings = pgTable(
  'view_as_settings',
  {
    singleton: boolean('singleton').primaryKey().default(true),
    minutes: integer('minutes').notNull(),
    updatedBy: text('updated_by')
      .notNull()
      .references(() => user.id),
    updatedAt: updatedAt(),
  },
  (t) => [
    check('view_as_settings_singleton_check', sql`${t.singleton}`),
    check(
      'view_as_settings_minutes_check',
      sql`${t.minutes} between ${sql.raw(String(VIEW_AS_MIN_MINUTES))} and ${sql.raw(String(VIEW_AS_MAX_MINUTES))}`,
    ),
  ],
);
