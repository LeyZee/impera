import type {
  AuditEntryId,
  Currency,
  FanId,
  FaultCode,
  MessageId,
  MissedSource,
  PendingExcerptLine,
  ReviewExcerptLine,
  RuleRef,
  ShiftId,
  CommissionPreset,
  CommissionPresetId,
  CommissionRate,
  CommissionRateId,
  CreatorId,
  MemberRoleId,
  PayPeriod,
  Platform,
  TeamMember,
  TeamMemberId,
  TeamMemberNote,
  TeamMemberNoteId,
  TeamMemberStatus,
  TeamMemberTimeZoneHistory,
  TeamPlatformRemoval,
  TeamRole,
  TeamRoleChange,
  UpdateTeamMemberBody,
  UserId,
} from '@impera/contracts';

import type { SenderMessage } from './message-sender';
import type { ReviewedMessage } from './seen-remarks';

/** Who writes, for the policies (`withMember`) and the audit line. */
export interface Actor {
  readonly userId: UserId;
  readonly ip: string | null;
}

/** A rate from a day on, resolved: a preset already turned into its rate. */
export interface NewRate {
  readonly id: CommissionRateId;
  readonly rateBps: number;
  readonly teamShareBps: number | null;
  readonly presetId: CommissionPresetId | null;
  readonly effectiveFrom: string;
}

/** A team role from a day on (`member_roles`). */
export interface NewRole {
  readonly id: MemberRoleId;
  readonly teamRole: TeamRole;
  readonly effectiveFrom: string;
}

/** A member to create: his account (no password yet), his record, his first rate and his first role. */
export interface NewMember {
  readonly id: TeamMemberId;
  readonly userId: UserId;
  readonly email: string;
  readonly firstName: string;
  readonly lastName: string;
  readonly displayName: string;
  readonly teamRole: TeamRole;
  readonly country: string;
  readonly timeZone: string;
  readonly color: string | null;
  readonly joinedOn: string;
  readonly creatorIds: readonly CreatorId[];
  readonly rate: NewRate;
  /** From the day he joins, as the first rate. */
  readonly roleId: MemberRoleId;
}

/** What changes on a record; what is absent stays. The creators are checked and each kept once. */
type MemberPatch = Omit<UpdateTeamMemberBody, 'creatorIds'> & {
  readonly creatorIds?: readonly CreatorId[];
};

interface NewPreset {
  readonly id: CommissionPresetId;
  readonly name: string;
  readonly rateBps: number;
  readonly effectiveFrom: string;
}

/**
 * Storage of the team, implemented in `infra/` with `withMember`: the policies decide what each scope reads, and the
 * rules that need the stored record (a member who left, a share for a chatter) run in the same transaction.
 */
export interface TeamStore {
  /** What the actor's scope reads: everyone for the owner and an active manager, his own record otherwise. */
  members(actor: UserId, today: string): Promise<TeamMember[]>;
  member(actor: UserId, id: TeamMemberId, today: string): Promise<TeamMember | null>;
  /** Owner. `member_conflict` when an account already has this e-mail. */
  create(actor: Actor, member: NewMember): Promise<void>;
  /** Owner. `member_not_found`, `member_left_conflict`. The role has its own write, dated (`addRole`). */
  update(actor: Actor, id: TeamMemberId, patch: MemberPatch): Promise<void>;
  /**
   * Owner. Leaving empties his creators and ends his sessions in the same transaction, and keeps `today` (the agency's
   * day) as the day he left, from which pay reads the fortnight of his departure, his final one (EQ-14, ADR 0072).
   */
  changeStatus(actor: Actor, id: TeamMemberId, status: TeamMemberStatus, today: string): Promise<void>;
  /**
   * Owner. `team_share_invalid` for a share when the role of the rate's first day is chatter,
   * `commission_rate_conflict` for a second rate that day. Pay
   * computes `recalculate` again, when given: the running period, which reads the rate of its last day.
   */
  addRate(
    actor: Actor,
    id: TeamMemberId,
    rate: NewRate,
    recalculate: PayPeriod | null,
  ): Promise<CommissionRate>;
  /** Every rate, newest first; `null` when the actor does not read this member. */
  rates(actor: UserId, id: TeamMemberId): Promise<CommissionRate[] | null>;
  /**
   * Owner. `member_left_conflict`, `role_change_conflict` for a second role that day. A role from `today` is his at
   * once (`team_members.team_role`, which the scopes read) and pay computes `running` again; a later one waits for its
   * day (`applyRoles`).
   */
  addRole(
    actor: Actor,
    id: TeamMemberId,
    role: NewRole,
    when: { readonly today: string; readonly running: PayPeriod },
  ): Promise<TeamRoleChange>;
  /** Every role, newest first; `null` when the actor does not read this member. */
  roles(actor: UserId, id: TeamMemberId): Promise<TeamRoleChange[] | null>;
  /** Every preset row, all days; the owner and the active managers only. */
  presets(actor: UserId): Promise<CommissionPreset[]>;
  /** Owner. `commission_preset_conflict` for a second rate of this name that day. */
  addPreset(actor: Actor, preset: NewPreset): Promise<CommissionPreset>;
  /** Newest first; the owner and the active managers, never on their own record. `null` for an unknown member. */
  notes(actor: UserId, id: TeamMemberId): Promise<TeamMemberNote[] | null>;
  addNote(
    actor: Actor,
    id: TeamMemberId,
    note: { readonly id: TeamMemberNoteId; readonly body: string },
  ): Promise<TeamMemberNote>;
  /**
   * The actor's own record takes `zone`, the session saying whose (`follow_own_time_zone`, migration 0217): nothing
   * when it is his already, when he left, or after 10 changes that day. The zone his record keeps; `null` when he has
   * no record. `request_invalid` for a zone the server's time zone base does not know.
   */
  followTimeZone(actor: UserId, zone: string): Promise<string | null>;
  /** Owner. A page of the changes his phone made to the member's zone, newest first; `null` for an unknown member. */
  timeZoneChanges(
    actor: UserId,
    id: TeamMemberId,
    before: AuditEntryId | null,
  ): Promise<TeamMemberTimeZoneHistory | null>;
}

/** A platform's team account, which a member is invited from (ADR 0076 § 3). */
export interface PlatformAccountRef {
  readonly platform: Platform;
  readonly platformChatterId: string;
}

/**
 * The invitation of a member from a link proposal (ADR 0076 § 3), implemented in `infra/` with `withMember`
 * and the link of the platform's account (`connectors`' own write), both in one transaction.
 */
export interface TeamInvites {
  /**
   * The owner, or an active manager within the bounds of `assertInviteFits`: the member made as `TeamStore.create`
   * makes him, and linked to `account` under its lock. Asked again for an account already linked to a member with
   * this e-mail (a double click, a retry), it creates nothing and gives that member. `member_conflict` when the
   * account is linked to another member, or the e-mail is another account's.
   */
  invite(actor: Actor, member: NewMember, account: PlatformAccountRef): Promise<TeamMemberId>;
}

/**
 * The members still in the team whose platform account was removed or left the list (ADR 0076 § 5), as `userId` may
 * see them: the `connectors` module's reading, given by the composition root. Read from the base, never the platform.
 */
export type PlatformRemovals = (userId: UserId) => Promise<TeamPlatformRemoval[]>;

/** The creators that exist, among those asked (the `persona` module's, injected by the composition root). */
export interface CreatorRoster {
  existing(ids: readonly CreatorId[]): Promise<ReadonlySet<CreatorId>>;
}

/** The creators' names, archived ones included: what an announcement says it is addressed to (EQ-12). */
export type CreatorNames = (ids: readonly CreatorId[]) => Promise<ReadonlyMap<CreatorId, string>>;

/**
 * The link out of each member asked for (EQ-10), injected by the composition root from the links' table, which the
 * module never reads: at most one per member, neither used nor replaced, expired or not; a member with none is absent.
 */
export interface InvitationLinkDirectory {
  live(memberIds: readonly TeamMemberId[]): Promise<ReadonlyMap<string, { readonly expiresAt: Date }>>;
}

/**
 * A remark of the agent's review of a shift (ADR 0170 §§ 8 and 32), as the `agent` module gives it. A fault's level is
 * never in it: the `team` module reads it from its code.
 */
export interface ShiftRemark {
  readonly id: string;
  readonly kind: 'fault' | 'well_done';
  readonly creatorId: CreatorId;
  readonly shiftId: ShiftId;
  readonly chatterId: TeamMemberId;
  readonly fanId: FanId;
  /** Null if and only if well done. */
  readonly faultCode: FaultCode | null;
  readonly messageIds: readonly MessageId[];
  readonly occurredAt: Date;
  readonly fanFeeling: string;
  readonly missedMinor: number | null;
  readonly missedSource: MissedSource | null;
  readonly earnedMinor: number | null;
  readonly currency: Currency | null;
  readonly alternative: readonly string[];
  readonly ruleRef: RuleRef;
  /** The Reveal member tied to the chatter, or deduced from the shift on the account (§ 7). */
  readonly author: 'member' | 'deduced';
}

/**
 * The remarks of a review, read under the creator and as its reader: what the policies give him, his own and sent (ADR
 * 0170 § 46).
 */
export interface ShiftRemarkSource {
  remarksFor(input: {
    readonly userId: UserId;
    readonly creatorId: CreatorId;
    readonly shiftId: ShiftId;
  }): Promise<readonly ShiftRemark[]>;
  /** Every remark of a chatter for a creator since `since`: the count of § 29. */
  remarksOfChatter(input: {
    readonly userId: UserId;
    readonly creatorId: CreatorId;
    readonly chatterId: TeamMemberId;
    readonly since: Date;
  }): Promise<readonly ShiftRemark[]>;
  remark(input: {
    readonly userId: UserId;
    readonly creatorId: CreatorId;
    readonly remarkId: string;
  }): Promise<ShiftRemark | null>;
}

/** A message of the creator's side with a price or a media, as the `conversations` module reads it for the review. */
export interface ReviewOffer extends Omit<ReviewedMessage, 'sender'>, SenderMessage {
  readonly platform: Platform;
}

/**
 * The messages a remark quotes, redrawn from the base (ADR 0170 § 12), the `conversations` module's: who wrote each
 * (the fan or the creator's side) and its text; the fan's pseudonym never.
 */
export type RemarkExcerpts = (
  creatorId: CreatorId,
  messageIds: readonly MessageId[],
) => Promise<readonly ReviewExcerptLine[]>;

/** The same messages for the owner's queue, with what each asked for and whether it was bought. */
export type PendingExcerpts = (
  creatorId: CreatorId,
  messageIds: readonly MessageId[],
) => Promise<readonly PendingExcerptLine[]>;
