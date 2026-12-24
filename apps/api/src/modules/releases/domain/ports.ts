import type {
  CreatorId,
  EditReleasePartBody,
  HerRelease,
  NewRelease,
  Release,
  ReleaseId,
  ReleasePartKind,
  ReleaseSaying,
} from '@impera/contracts';

/** Who handles a release for the agency: the account, read again in the base, and where the request came from. */
export interface ReleaseActor {
  readonly userId: string;
  readonly ip: string | null;
}

/** The agency's gestures: the owner, or an active manager for the creators of his list (ADR 0204 § 3). */
export interface AgencyReleases {
  /** Over every creator in reach, the most pressing first. */
  list(actor: ReleaseActor, now: Date): Promise<Release[]>;
  /** One yes: the parts named go out, the others are set aside. */
  approve(
    actor: ReleaseActor,
    creatorId: CreatorId,
    id: ReleaseId,
    parts: readonly ReleasePartKind[],
    now: Date,
  ): Promise<Release>;
  /** What Lyah may say of it. */
  editContext(
    actor: ReleaseActor,
    creatorId: CreatorId,
    id: ReleaseId,
    context: string,
    now: Date,
  ): Promise<Release>;
  /** A part's text or hour; a text written answers her own words. */
  editPart(
    actor: ReleaseActor,
    creatorId: CreatorId,
    id: ReleaseId,
    part: ReleasePartKind,
    edit: EditReleasePartBody,
    now: Date,
  ): Promise<Release>;
  /** What the person did or saw in Reveal. */
  say(
    actor: ReleaseActor,
    creatorId: CreatorId,
    id: ReleaseId,
    part: ReleasePartKind,
    said: ReleaseSaying,
    now: Date,
  ): Promise<Release>;
}

/** Hers, read and written in her own account. */
export interface HerReleasesStore {
  list(userId: string, now: Date): Promise<HerRelease[]>;
  /** She takes a part back; a second touch changes nothing. */
  withdraw(actor: ReleaseActor, id: ReleaseId, part: ReleasePartKind, now: Date): Promise<HerRelease>;
  /** How she would say it, for the agency to take up. */
  propose(
    actor: ReleaseActor,
    id: ReleaseId,
    part: ReleasePartKind,
    words: string,
    now: Date,
  ): Promise<HerRelease>;
}

/** The door of the code that prepares a release: one creator at a time, once per drop. */
export interface ReleasePreparing {
  /** Writes it; `false` when this drop already has its release (a replay writes nothing). */
  prepare(release: NewRelease): Promise<boolean>;
}
