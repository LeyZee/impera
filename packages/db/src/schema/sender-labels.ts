import { PlatformSchema, SENDER_LABEL_MAX } from '@impera/contracts';
import { sql, type SQL } from 'drizzle-orm';
import { check, pgPolicy, pgTable, text, unique, uuid } from 'drizzle-orm/pg-core';

import { user } from './auth';
import { enumCheck, enumText, timestampTz } from './columns';
import { teamMembers } from './team';

const isOwner: SQL = sql`nullif(current_setting('app.team_scope', true), '') = 'owner'`;
const currentUser: SQL = sql`nullif(current_setting('app.user_id', true), '')`;

/**
 * The owner's links of a name the platform shows on the creator's side (`messages.sender_label`) to who it is: one of
 * the team, or the agent (ADR 0170 § 7). A name is attributed only when exactly one link names it: linked to two
 * members (two people show the same name), it is ambiguous; never linked, unknown. Both leave its messages unattributed,
 * never counted against anyone. Nothing is ever deduced: only the owner poses a link.
 *
 * Agency-wide for a platform: a member's account shows the same name on every creator. The owner alone reads and
 * writes it (`withMember`); no job reads it yet, so the service role has nothing on it (migration 0318).
 *
 * Attribution is computed when it is read, never stored on a message: removing or changing a link changes, at once,
 * whom every past message of that name is attributed to, and removing a name's last link un-attributes them all.
 */
export const senderLabelLinks = pgTable(
  'sender_label_links',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    platform: enumText('platform').notNull(),
    senderLabel: text('sender_label').notNull(),
    kind: enumText('kind').notNull(),
    memberId: uuid('member_id').references(() => teamMembers.id),
    linkedBy: text('linked_by')
      .notNull()
      .references(() => user.id),
    linkedAt: timestampTz('linked_at').notNull().defaultNow(),
  },
  (t) => [
    unique('sender_label_links_unique').on(t.platform, t.senderLabel, t.kind, t.memberId).nullsNotDistinct(),
    enumCheck('sender_label_links', t.platform, PlatformSchema.options),
    enumCheck('sender_label_links', t.kind, ['member', 'agent', 'none']),
    check('sender_label_links_member_check', sql`(${t.kind} = 'member') = (${t.memberId} is not null)`),
    check(
      'sender_label_links_label_check',
      sql`char_length(${t.senderLabel}) between 1 and ${sql.raw(String(SENDER_LABEL_MAX))}`,
    ),
    pgPolicy('owner_reads', { for: 'select', using: isOwner }),
    pgPolicy('owner_links', { for: 'insert', withCheck: sql`${isOwner} and ${t.linkedBy} = ${currentUser}` }),
    pgPolicy('owner_unlinks', { for: 'delete', using: isOwner }),
  ],
);
