import {
  DEPARTURE_MAX_DAYS_AHEAD,
  INVITATION_LINK_PURPOSES,
  TEAM_MEMBER_STATUSES,
  TEAM_ROLES,
} from '@impera/contracts';
import { sql, type AnyColumn, type SQL } from 'drizzle-orm';
import {
  check,
  date,
  index,
  integer,
  pgPolicy,
  pgTable,
  primaryKey,
  text,
  unique,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

import { user } from './auth';
import {
  closedToCreator,
  createdAt,
  enumCheck,
  enumText,
  id,
  readsMemberPay,
  timestampTz,
  updatedAt,
} from './columns';
import { creators } from './tenancy';

/**
 * The agency's team (ADR 0023, scopes ADR 0024, EQ-01): out of the creators' RLS (no `creator_id`), under a policy per account.
 * `withMember` sets `app.user_id` and `app.team_scope` (`owner` | `agency` | `self`), both derived by the server in
 * the same transaction. Outside it neither is set and every policy matches nothing.
 */

const currentUser: SQL = sql`nullif(current_setting('app.user_id', true), '')`;
const currentScope: SQL = sql`nullif(current_setting('app.team_scope', true), '')`;
const readsTeam: SQL = sql`${currentScope} in ('owner', 'agency')`;
const isOwner: SQL = sql`${currentScope} = 'owner'`;
/** An active manager (ADR 0024): the scope `withMember` gives him. */
const isManager: SQL = sql`${currentScope} = 'agency'`;

/**
 * A member a manager may set up (ADR 0076 § 3): a chatter made in this very transaction (`created_at = now()`, the
 * transaction's time), not himself, from the day he joins. What a manager writes is the first rows of the member he
 * invites, never a later change, which stays the owner's. Not « no row of this table yet »: a policy that reads its
 * own table is refused by Postgres as infinite recursion, for every writer.
 */
/**
 * Today in the agency's zone: the planning's, `Europe/Paris` until the owner sets it (the scheduling module's
 * `agencyZone`). A manager's invitation takes the owner's preset as it is in effect today, whatever arrival day he
 * types: an earlier day never reopens an older, higher line of the same name (ADR 0076 § 3, relecture Équipe de #626).
 */
const agencyToday = sql`(now() at time zone coalesce((select s.time_zone from scheduling_settings s limit 1), 'Europe/Paris'))::date`;

const invitedBy = (memberId: AnyColumn, effectiveFrom: AnyColumn): SQL =>
  sql`exists (select 1 from team_members m where m.id = ${memberId} and m.team_role = 'chatter' and m.user_id <> ${currentUser} and m.joined_on = ${effectiveFrom} and m.created_at = now())`;

/** A chatter or a manager, linked to one dashboard account; the e-mail and the photo stay on `user`. */
export const teamMembers = pgTable(
  'team_members',
  {
    id: id(),
    userId: text('user_id')
      .notNull()
      .unique()
      .references(() => user.id),
    teamRole: enumText('team_role').notNull(),
    firstName: text('first_name').notNull(),
    lastName: text('last_name').notNull(),
    displayName: text('display_name').notNull(),
    /** ISO 3166-1 alpha-2: decides the time zone offered and, with EQ-06, the invoicing rules. */
    country: text('country').notNull(),
    timeZone: text('time_zone').notNull(),
    status: enumText('status').notNull().default('active'),
    /** The member's colour on the planning, `#rrggbb`. */
    color: text('color'),
    joinedOn: date('joined_on').notNull(),
    /**
     * The day he left, in the agency's zone: the day the owner made him `left`, never typed (EQ-14, ADR 0039 § 6). Pay
     * reads the fortnight of his departure from it, his final one (ADR 0072). Set with the status, never moved while he
     * is gone, cleared only with the status by a return (`team_members_left_check`, `keep_member_departure`, 0051).
     */
    leftOn: date('left_on'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    enumCheck('team_members', t.teamRole, TEAM_ROLES),
    enumCheck('team_members', t.status, TEAM_MEMBER_STATUSES),
    check('team_members_left_check', sql`(${t.status} = 'left') = (${t.leftOn} is not null)`),
    check('team_members_country_check', sql`${t.country} ~ '^[A-Z]{2}$'`),
    check('team_members_color_check', sql`${t.color} is null or ${t.color} ~ '^#[0-9a-f]{6}$'`),
    pgPolicy('member_read', { for: 'select', using: sql`${t.userId} = ${currentUser} or ${readsTeam}` }),
    pgPolicy('owner_insert', { for: 'insert', withCheck: isOwner }),
    // ADR 0076 § 3: an active manager invites a chatter from the platform's team, never himself, never a manager, and
    // only onto an account created in the same transaction: never the owner's, a creator's or anyone's already there.
    pgPolicy('manager_invite', {
      for: 'insert',
      withCheck: sql`${isManager} and ${t.teamRole} = 'chatter' and ${t.userId} <> ${currentUser} and exists (select 1 from "user" u where u.id = ${t.userId} and u.created_at = now())`,
    }),
    pgPolicy('owner_update', { for: 'update', using: isOwner, withCheck: isOwner }),
  ],
);

/**
 * Internal notes about a member, read by the owner and the active managers only, and never by the member they are
 * about: not on his own row (RLS is per row), and a manager does not read the notes on his own record (ADR 0024).
 */
export const teamMemberNotes = pgTable(
  'team_member_notes',
  {
    id: id(),
    memberId: uuid('member_id')
      .notNull()
      .references(() => teamMembers.id),
    body: text('body').notNull(),
    authorUserId: text('author_user_id')
      .notNull()
      .references(() => user.id),
    createdAt: createdAt(),
  },
  (t) => [
    check('team_member_notes_body_check', sql`char_length(${t.body}) between 1 and 2000`),
    index('team_member_notes_member_idx').on(t.memberId, t.createdAt),
    pgPolicy('team_read', {
      for: 'select',
      using: sql`${isOwner} or (${readsTeam} and not exists (select 1 from team_members m where m.id = ${t.memberId} and m.user_id = ${currentUser}))`,
    }),
    pgPolicy('team_insert', {
      for: 'insert',
      withCheck: sql`${readsTeam} and ${t.authorUserId} = ${currentUser}`,
    }),
  ],
);

/** Named commission rates the owner offers when adding a member; a change is a new row from a date. */
export const commissionPresets = pgTable(
  'commission_presets',
  {
    id: id(),
    name: text('name').notNull(),
    rateBps: integer('rate_bps').notNull(),
    effectiveFrom: date('effective_from').notNull(),
    createdBy: text('created_by')
      .notNull()
      .references(() => user.id),
    createdAt: createdAt(),
  },
  (t) => [
    check('commission_presets_name_check', sql`char_length(${t.name}) between 1 and 60`),
    check('commission_presets_rate_check', sql`${t.rateBps} between 0 and 10000`),
    unique('commission_presets_name_from_unique').on(t.name, t.effectiveFrom),
    pgPolicy('team_read', { for: 'select', using: readsTeam }),
    pgPolicy('owner_insert', {
      for: 'insert',
      withCheck: sql`${isOwner} and ${t.createdBy} = ${currentUser}`,
    }),
  ],
);

/**
 * A member's commission, and a manager's share of the team's net, from a date: the rate of a day is the latest row
 * effective on that day. Never changed: a new rate is a new row, written by the owner only.
 */
export const memberCommissionRates = pgTable(
  'member_commission_rates',
  {
    id: id(),
    memberId: uuid('member_id')
      .notNull()
      .references(() => teamMembers.id),
    rateBps: integer('rate_bps').notNull(),
    teamShareBps: integer('team_share_bps'),
    presetId: uuid('preset_id').references(() => commissionPresets.id),
    effectiveFrom: date('effective_from').notNull(),
    createdBy: text('created_by')
      .notNull()
      .references(() => user.id),
    createdAt: createdAt(),
  },
  (t) => [
    check('member_commission_rates_rate_check', sql`${t.rateBps} between 0 and 10000`),
    check(
      'member_commission_rates_team_share_check',
      sql`${t.teamShareBps} is null or ${t.teamShareBps} between 0 and 10000`,
    ),
    unique('member_commission_rates_member_from_unique').on(t.memberId, t.effectiveFrom),
    // A member's rate is pay: another manager's is the owner's alone (avenant du 04/12/2026).
    pgPolicy('member_read', { for: 'select', using: readsMemberPay(t.memberId) }),
    pgPolicy('owner_insert', {
      for: 'insert',
      withCheck: sql`${isOwner} and ${t.createdBy} = ${currentUser}`,
    }),
    // ADR 0076 § 3: a manager gives the chatter he invites a preset of the owner, as it is in effect today, and nothing else.
    pgPolicy('manager_invite', {
      for: 'insert',
      withCheck: sql`${isManager} and ${t.createdBy} = ${currentUser} and ${t.teamShareBps} is null and ${invitedBy(t.memberId, t.effectiveFrom)} and exists (select 1 from commission_presets p where p.id = ${t.presetId} and p.rate_bps = ${t.rateBps} and p.effective_from <= ${agencyToday} and not exists (select 1 from commission_presets q where q.name = p.name and q.effective_from > p.effective_from and q.effective_from <= ${agencyToday}))`,
    }),
  ],
);

/**
 * A member's team role from a date (Charles, 28/10): the role of a day is the latest row effective on that day, the
 * first one from the day he joins, a later one from the 1st or the 16th of a month. Never changed: a new role is a new
 * row, written by the owner only. `team_members.team_role` is the role of today, kept in step with these rows.
 */
export const memberRoles = pgTable(
  'member_roles',
  {
    id: id(),
    memberId: uuid('member_id')
      .notNull()
      .references(() => teamMembers.id),
    teamRole: enumText('team_role').notNull(),
    effectiveFrom: date('effective_from').notNull(),
    createdBy: text('created_by')
      .notNull()
      .references(() => user.id),
    createdAt: createdAt(),
  },
  (t) => [
    enumCheck('member_roles', t.teamRole, TEAM_ROLES),
    unique('member_roles_member_from_unique').on(t.memberId, t.effectiveFrom),
    pgPolicy('member_read', {
      for: 'select',
      using: sql`${readsTeam} or exists (select 1 from team_members m where m.id = ${t.memberId} and m.user_id = ${currentUser})`,
    }),
    pgPolicy('owner_insert', {
      for: 'insert',
      withCheck: sql`${isOwner} and ${t.createdBy} = ${currentUser}`,
    }),
    // ADR 0076 § 3: the first role of a chatter a manager invites, `chatter` only.
    pgPolicy('manager_invite', {
      for: 'insert',
      withCheck: sql`${isManager} and ${t.createdBy} = ${currentUser} and ${t.teamRole} = 'chatter' and ${invitedBy(t.memberId, t.effectiveFrom)}`,
    }),
  ],
);

/**
 * Single-use links to choose a password (EQ-10): a member's first access, or a new password without e-mail. Out of RLS
 * and out of reach of `nirvana_app` (the migration revokes it): only `withAdmin` reads or writes it, like
 * `provider_credentials`. The token itself is never stored, only its SHA-256; it is used by one atomic `UPDATE`
 * (`used_at` set only while unused, not revoked and not expired), and a member, or a creator's account (CR-02), has at
 * most one live link.
 */
export const invitationLinks = pgTable(
  'invitation_links',
  {
    id: id(),
    /** The member the link opens, for the team (EQ-10); `null` for a creator's own account. */
    memberId: uuid('member_id').references(() => teamMembers.id),
    /**
     * The account the link opens directly, for a creator (CR-02, ADR 0042 § 1): her account is not a member's. Exactly
     * one of `member_id` and `user_id` is set.
     */
    userId: text('user_id').references(() => user.id),
    purpose: enumText('purpose').notNull(),
    /** SHA-256 of the token, base64url. */
    tokenHash: text('token_hash').notNull().unique(),
    createdBy: text('created_by')
      .notNull()
      .references(() => user.id),
    expiresAt: timestampTz('expires_at').notNull(),
    usedAt: timestampTz('used_at'),
    /** Set when a newer link replaces this one. */
    revokedAt: timestampTz('revoked_at'),
    createdAt: createdAt(),
  },
  (t) => [
    enumCheck('invitation_links', t.purpose, INVITATION_LINK_PURPOSES),
    check('invitation_links_expiry_check', sql`${t.expiresAt} > ${t.createdAt}`),
    check('invitation_links_one_end_check', sql`${t.usedAt} is null or ${t.revokedAt} is null`),
    uniqueIndex('invitation_links_live_unique')
      .on(t.memberId)
      .where(sql`${t.usedAt} is null and ${t.revokedAt} is null`),
    check('invitation_links_target_check', sql`(${t.memberId} is null) <> (${t.userId} is null)`),
    uniqueIndex('invitation_links_live_user_unique')
      .on(t.userId)
      .where(sql`${t.usedAt} is null and ${t.revokedAt} is null`),
  ],
);

/**
 * « Mot de passe oublié » (SEC-05 lot 3, ADR 0068 § 3): a link the account asked for itself, sent to its private
 * Telegram chat, 15 minutes, used once. Unlike a reset link of EQ-10 it never touches the second factor. Only the
 * token's SHA-256 is kept; read and written by the admin role only (RLS forced, no policy, revoked from `nirvana_app`).
 */
export const passwordResetLinks = pgTable(
  'password_reset_links',
  {
    id: id(),
    userId: text('user_id')
      .notNull()
      .references(() => user.id),
    /** SHA-256 of the token, base64url. */
    tokenHash: text('token_hash').notNull().unique(),
    expiresAt: timestampTz('expires_at').notNull(),
    usedAt: timestampTz('used_at'),
    /** Set when a newer link replaces this one. */
    revokedAt: timestampTz('revoked_at'),
    createdAt: createdAt(),
  },
  (t) => [
    check('password_reset_links_expiry_check', sql`${t.expiresAt} > ${t.createdAt}`),
    check('password_reset_links_one_end_check', sql`${t.usedAt} is null or ${t.revokedAt} is null`),
    uniqueIndex('password_reset_links_live_unique')
      .on(t.userId)
      .where(sql`${t.usedAt} is null and ${t.revokedAt} is null`),
    index('password_reset_links_user_created_idx').on(t.userId, t.createdAt),
  ],
);

/**
 * The removal of an owner by the other (ADR 0096 § 2): asked, it waits 72 hours, and the owner it is about can cancel
 * it meanwhile; past its notice the job applies it. One waiting per owner. Never deleted: the history of who asked,
 * who cancelled and when stays. Read and written by the admin role only (RLS forced, no policy, revoked from
 * `nirvana_app`), like the links above.
 */
export const ownerRemovals = pgTable(
  'owner_removals',
  {
    id: id(),
    targetUserId: text('target_user_id')
      .notNull()
      .references(() => user.id),
    requestedBy: text('requested_by')
      .notNull()
      .references(() => user.id),
    requestedAt: timestampTz('requested_at').notNull().defaultNow(),
    effectiveAt: timestampTz('effective_at').notNull(),
    cancelledAt: timestampTz('cancelled_at'),
    appliedAt: timestampTz('applied_at'),
  },
  (t) => [
    // The notice is the rule itself: a row that would take effect sooner cannot be written, whatever the code.
    check('owner_removals_notice_check', sql`${t.effectiveAt} >= ${t.requestedAt} + interval '72 hours'`),
    check('owner_removals_not_self_check', sql`${t.targetUserId} <> ${t.requestedBy}`),
    check('owner_removals_one_end_check', sql`${t.cancelledAt} is null or ${t.appliedAt} is null`),
    // Never applied before its notice ended.
    check('owner_removals_applied_check', sql`${t.appliedAt} is null or ${t.appliedAt} >= ${t.effectiveAt}`),
    uniqueIndex('owner_removals_waiting_unique')
      .on(t.targetUserId)
      .where(sql`${t.cancelledAt} is null and ${t.appliedAt} is null`),
  ],
);

/**
 * A member's departure (ADR 0166): the owner sets the hour it ends, the job applies it at that hour (`applied_at`), or
 * the owner cancels it before (`cancelled_at`); one waiting per member. « Accès Reveal retiré » is the owner's tick,
 * dated and signed. Never deleted. The owner writes it, the job acting in the name of the owner who set it; the
 * member reads his own; the service role has no grant (migration). The app may only set the end and the tick (column
 * grant). Its reason is a note of the member's record (`team_member_notes`), never read by him.
 */
export const teamMemberDepartures = pgTable(
  'team_member_departures',
  {
    id: id(),
    memberId: uuid('member_id')
      .notNull()
      .references(() => teamMembers.id),
    endsAt: timestampTz('ends_at').notNull(),
    createdBy: text('created_by')
      .notNull()
      .references(() => user.id),
    createdAt: createdAt(),
    cancelledAt: timestampTz('cancelled_at'),
    cancelledBy: text('cancelled_by').references(() => user.id),
    appliedAt: timestampTz('applied_at'),
    revealRemovedAt: timestampTz('reveal_removed_at'),
    revealRemovedBy: text('reveal_removed_by').references(() => user.id),
  },
  (t) => [
    check(
      'team_member_departures_window_check',
      sql`${t.endsAt} >= ${t.createdAt} - interval '1 minute' and ${t.endsAt} <= ${t.createdAt} + interval '${sql.raw(String(DEPARTURE_MAX_DAYS_AHEAD))} days'`,
    ),
    check('team_member_departures_one_end_check', sql`${t.cancelledAt} is null or ${t.appliedAt} is null`),
    check(
      'team_member_departures_cancel_check',
      sql`(${t.cancelledAt} is null) = (${t.cancelledBy} is null)`,
    ),
    check(
      'team_member_departures_applied_check',
      sql`${t.appliedAt} is null or ${t.appliedAt} >= ${t.endsAt}`,
    ),
    check(
      'team_member_departures_reveal_check',
      sql`(${t.revealRemovedAt} is null) = (${t.revealRemovedBy} is null) and (${t.revealRemovedAt} is null or ${t.cancelledAt} is null)`,
    ),
    uniqueIndex('team_member_departures_waiting_unique')
      .on(t.memberId)
      .where(sql`${t.cancelledAt} is null and ${t.appliedAt} is null`),
    index('team_member_departures_member_idx').on(t.memberId, t.createdAt),
    // The member reads his own, for his departure space (ADR 0166 § 4): it holds no reason, which is a note.
    pgPolicy('owner_or_self_select', {
      for: 'select',
      using: sql`${isOwner} or exists (select 1 from team_members m where m.id = ${t.memberId} and m.user_id = ${currentUser})`,
    }),
    // Set for later, or applied at once (« Parti » in « Changer le statut »): never back-dated.
    pgPolicy('owner_insert', {
      for: 'insert',
      withCheck: sql`${isOwner} and ${t.createdBy} = ${currentUser} and ${t.cancelledAt} is null and ${t.revealRemovedAt} is null and ${t.createdAt} = now() and (${t.appliedAt} is null or (${t.appliedAt} = now() and ${t.endsAt} = now()))`,
    }),
    pgPolicy('owner_update', { for: 'update', using: isOwner, withCheck: isOwner }),
  ],
);

/**
 * One of the creators on the session's own list (`user.creator_ids`): what a manager may address an announcement to,
 * and what a member reads of the announcements to a creator's members.
 */
const onOwnList = (creatorId: AnyColumn): SQL =>
  sql`exists (select 1 from "user" u where u.id = ${currentUser} and ${creatorId} = any(u.creator_ids))`;

/**
 * Annonces (EQ-12): the owner or an active manager writes to the whole team (`creator_id` null) or to the members of
 * one creator, a manager only to a creator of his own list. The owner reads them all; an active manager those to the
 * whole team, to a creator of his own list, and his own (so that he can still withdraw it when his list changes); a
 * member reads those addressed to him while they stand. Withdrawn by the owner or by its author, never deleted nor edited:
 * the app may only set `withdrawn_at` and `withdrawn_by` (column grant, migration). Closed to a creator's account.
 */
export const announcements = pgTable(
  'announcements',
  {
    id: id(),
    creatorId: uuid('creator_id').references(() => creators.id),
    body: text('body').notNull(),
    authorUserId: text('author_user_id')
      .notNull()
      .references(() => user.id),
    createdAt: createdAt(),
    withdrawnAt: timestampTz('withdrawn_at'),
    withdrawnBy: text('withdrawn_by').references(() => user.id),
  },
  (t) => [
    check('announcements_body_check', sql`char_length(${t.body}) between 1 and 1000`),
    check('announcements_withdrawn_check', sql`(${t.withdrawnAt} is null) = (${t.withdrawnBy} is null)`),
    index('announcements_created_idx').on(t.createdAt),
    pgPolicy('team_read', {
      for: 'select',
      using: sql`${isOwner} or (${isManager} and (${t.creatorId} is null or ${onOwnList(t.creatorId)} or ${t.authorUserId} = ${currentUser})) or (${currentScope} = 'self' and ${t.withdrawnAt} is null and (${t.creatorId} is null or ${onOwnList(t.creatorId)}))`,
    }),
    pgPolicy('team_insert', {
      for: 'insert',
      withCheck: sql`${t.authorUserId} = ${currentUser} and ${t.withdrawnAt} is null and (${isOwner} or (${isManager} and (${t.creatorId} is null or ${onOwnList(t.creatorId)})))`,
    }),
    pgPolicy('team_withdraw', {
      for: 'update',
      using: sql`${readsTeam} and ${t.withdrawnAt} is null`,
      withCheck: sql`${t.withdrawnBy} = ${currentUser} and (${isOwner} or (${isManager} and ${t.authorUserId} = ${currentUser}))`,
    }),
    closedToCreator(),
  ],
);

/**
 * « Lu » (EQ-12): a member's own, once per announcement, at the moment he says it; only for an announcement he may
 * read (the insert's check reads `announcements` under its own policy). Read by himself, the owner, and an active
 * manager for the announcements he may read (through their policy); never changed nor deleted.
 */
export const announcementReads = pgTable(
  'announcement_reads',
  {
    announcementId: uuid('announcement_id')
      .notNull()
      .references(() => announcements.id),
    memberId: uuid('member_id')
      .notNull()
      .references(() => teamMembers.id),
    readAt: timestampTz('read_at').notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.announcementId, t.memberId] }),
    index('announcement_reads_member_idx').on(t.memberId),
    pgPolicy('member_read', {
      for: 'select',
      using: sql`${isOwner} or (${isManager} and exists (select 1 from announcements a where a.id = ${t.announcementId})) or exists (select 1 from team_members m where m.id = ${t.memberId} and m.user_id = ${currentUser})`,
    }),
    pgPolicy('member_insert', {
      for: 'insert',
      withCheck: sql`${t.readAt} = now() and exists (select 1 from team_members m where m.id = ${t.memberId} and m.user_id = ${currentUser} and m.status <> 'left') and exists (select 1 from announcements a where a.id = ${t.announcementId} and a.withdrawn_at is null)`,
    }),
    closedToCreator(),
  ],
);
