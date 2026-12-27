import type {
  CreatorId,
  FanLanguageSource,
  Language,
  FanFlagName,
  FanFlags,
  FanId,
  KycSlot,
  PlatformAccountId,
  TeamScope,
  UserId,
} from '@impera/contracts';

import type { MemberNames } from './card';
import type { FactWrite, StoredFact } from './facts';
import type { FlagAuthor } from './flags';

/** A fan as the rest of the system sees it; her facts about him are read apart (`activeFacts`). */
export interface Fan {
  readonly id: FanId;
  readonly creatorId: CreatorId;
  readonly platformAccountId: PlatformAccountId;
  readonly platformFanId: string;
  readonly displayName: string;
  readonly firstSeenAt: Date;
  readonly lastSeenAt: Date;
}

export interface FanSighting {
  readonly creatorId: CreatorId;
  readonly platformAccountId: PlatformAccountId;
  /** The platform's own id for the fan, opaque to the core. */
  readonly platformFanId: string;
  /** `null`: his name did not read (L09-07); a known fan keeps his, a new one shows his platform id. */
  readonly displayName: string | null;
  readonly seenAt: Date;
}

/** His kept language (ADR 0168 § 3): read by code, or set by a person whom code never overwrites. */
export interface KeptLanguage {
  readonly value: Language;
  readonly source: FanLanguageSource;
  /** The person who set it; `null` when code read it. */
  readonly setBy: UserId | null;
  readonly setAt: Date;
}

/** Who sets his language by hand, for the audit log. */
export interface LanguageActor {
  readonly userId: UserId;
  readonly ip: string;
}

/** A fan as the platform names him on one of her accounts. */
export interface PlatformFanKey {
  readonly creatorId: CreatorId;
  readonly platformAccountId: PlatformAccountId;
  readonly platformFanId: string;
}

/**
 * His seniority as read once on the platform (« fan repris », 03/12/2026): his first subscription, else when his
 * conversation started there (`null`: the platform says neither), and whether his conversation started before Impera
 * first read her account.
 */
export interface FanSeniority {
  readonly platformSince: Date | null;
  readonly resumed: boolean;
}

/** Storage port, implemented in `infra/` with `withTenant`. */
export interface FanStore {
  /** His seniority was never read and he is stored: the platform is asked once per fan, ever. */
  seniorityUnread(key: PlatformFanKey): Promise<boolean>;
  /** Keeps his seniority as just read, once: a fan already read keeps his first reading. */
  recordSeniority(key: PlatformFanKey, seniority: FanSeniority, at: Date): Promise<void>;
  /** Creates the fan on first sight, otherwise refreshes its name and `last_seen_at`; idempotent. */
  upsert(sighting: FanSighting, newId: FanId): Promise<Fan>;
  get(creatorId: CreatorId, id: FanId): Promise<Fan | null>;
  /** His kept language, `null` before any; `FanNotFound` for a fan unknown to this creator. */
  language(creatorId: CreatorId, fanId: FanId): Promise<KeptLanguage | null>;
  /**
   * Code read his language (ADR 0168 § 3): written under the fan's lock unless a person set it or it is the same.
   * Returns his kept language after it.
   */
  keepLanguage(
    creatorId: CreatorId,
    fanId: FanId,
    language: Language,
    at: Date,
  ): Promise<KeptLanguage | null>;
  /** A person sets his language, with its line in the audit log in the same transaction. */
  setLanguage(
    creatorId: CreatorId,
    fanId: FanId,
    language: Language,
    actor: LanguageActor,
    at: Date,
  ): Promise<KeptLanguage>;
}

/** A note as copied, and its canvas lines a person settled since. */
interface CopiedNote {
  readonly text: string;
  readonly setAside: Readonly<Partial<Record<KycSlot, string>>>;
}

/** The team's notes about her fans on the platform, copied (ADR 0018, avenant du 25/12/2026), with `withTenant`. */
export interface PlatformNoteStore {
  /** Replaces what changed, among the fans she knows seen since `seenSince`; returns how many were written. */
  keep(
    account: Pick<PlatformFanKey, 'creatorId' | 'platformAccountId'>,
    notes: readonly { readonly platformFanId: string; readonly note: string }[],
    when: { readonly seenSince: Date; readonly at: Date },
  ): Promise<number>;
  /** His note, `null` when there is none or it says nothing; 404 unknown. */
  of(creatorId: CreatorId, fanId: FanId): Promise<CopiedNote | null>;
  /** A person settled this field of his card: the line the note holds for it now is set aside. */
  setAside(creatorId: CreatorId, fanId: FanId, slot: KycSlot, value: string): Promise<void>;
}

/** Where a fan stands on the platform, as last read there (ADR 0018, avenant « présence » du 25/12/2026). */
export interface FanPresenceStore {
  /** Keeps it for the fans she knows seen since `seenSince`; a last visit is never moved back nor forgotten. */
  keep(
    account: Pick<PlatformFanKey, 'creatorId' | 'platformAccountId'>,
    fans: readonly {
      readonly platformFanId: string;
      readonly blocked: boolean;
      readonly lastOnlineAt: Date | null;
    }[],
    when: { readonly seenSince: Date; readonly at: Date },
  ): Promise<void>;
}

/** Storage of her facts about a fan, implemented in `infra/` with `withTenant`; append-only (data-model.md). */
export interface FactStore {
  /** Facts not superseded yet; the caller filters what has expired. */
  current(creatorId: CreatorId, fanId: FanId): Promise<StoredFact[]>;
  /**
   * His card's facts (ADR 0085): the active ones, those waiting « à vérifier » under a chatter's note, and the display
   * names of the chatters who noted them (§ 5).
   */
  card(
    creatorId: CreatorId,
    fanId: FanId,
  ): Promise<{ active: readonly StoredFact[]; pending: readonly StoredFact[]; names: MemberNames }>;
  /**
   * Plans and writes in one transaction, the fan locked so two writers never supersede the same fact twice; `plan`
   * gets the active facts and those waiting « à vérifier ».
   */
  write(
    creatorId: CreatorId,
    fanId: FanId,
    plan: (current: readonly StoredFact[], pending: readonly StoredFact[]) => readonly FactWrite[],
  ): Promise<StoredFact[]>;
}

/** Retention across every creator (owner role, no tenant): facts of fans not seen since `cutoff` are dropped. */
export interface FactPurge {
  /** Deletes every fact of each fan last seen before `cutoff`, history included; returns how many. */
  dropFactsOfFansLastSeenBefore(cutoff: Date): Promise<number>;
}

/** A limit set or lifted, with who did it and why (`fan_flag_set` / `fan_flag_cleared`). */
interface FlagWrite {
  readonly type: 'fan_flag_set' | 'fan_flag_cleared';
  readonly flag: FanFlagName;
  readonly author: FlagAuthor;
  readonly reason?: string;
  /** The reason read from his flags before the change, in the same locked transaction (a chatter's request). */
  readonly reasonFrom?: (before: FanFlags) => string | undefined;
  readonly correlationId: string;
}

/**
 * His limits (`fans.flags`), implemented in `infra/` with `withTenant`, or `withTenantMember` when a person reads or
 * writes them: the team scope comes from the database in the same transaction, never from the caller.
 */
export interface FlagStore {
  read(creatorId: CreatorId, fanId: FanId): Promise<FanFlags>;
  /** His limits and the reader's team scope (`owner` | `agency` | `self`), read in one transaction. */
  readAs(creatorId: CreatorId, fanId: FanId, userId: UserId): Promise<{ flags: FanFlags; scope: TeamScope }>;
  /**
   * Locks the fan, applies `change` to his flags and, when they changed, writes them and the event in the same
   * transaction. Returns his flags after the call and the author's team scope, read in that same transaction: `change`
   * gets it when the author is a person (`human:<userId>`), `null` for the policy; a domain error it throws writes
   * nothing.
   */
  change(
    creatorId: CreatorId,
    fanId: FanId,
    change: (flags: FanFlags, scope: TeamScope | null) => FanFlags | null,
    event: FlagWrite,
  ): Promise<{ flags: FanFlags; scope: TeamScope | null }>;
  /**
   * When a person last confirmed his age (`fan_flag_set` written by a human), `null` when none did: the policy's own
   * confirmation (his adult statement) is not one.
   */
  ageConfirmedByHumanAt(creatorId: CreatorId, fanId: FanId): Promise<Date | null>;
  /**
   * A person sets aside the AI's proposal to mark him « fragile » (ADR 0085 § 9, lot b2): `fan_fragile_dismissed`,
   * written as that person, in a transaction that checks the fan is hers (`FanNotFound` otherwise). Returns when.
   */
  dismissFragile(
    creatorId: CreatorId,
    fanId: FanId,
    event: { readonly author: `human:${string}`; readonly correlationId: string },
  ): Promise<Date>;
}
