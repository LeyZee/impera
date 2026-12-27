import type {
  ContentDropId,
  CreatorId,
  EditReleasePartBody,
  EngagementMechanic,
  HerRelease,
  HerReleaseReview,
  NewRelease,
  PushMessage,
  Release,
  ReleaseId,
  ReleasePartKind,
  ReleaseReview,
  ReleaseSaying,
  ReleaseSettings,
  ReleaseTexts,
} from '@impera/contracts';

import type { DueRemoval } from './parts';
import type { Attempts, SessionMedia } from './prepare';

/** Who handles a release for the agency: the account, read again in the base, and where the request came from. */
export interface ReleaseActor {
  readonly userId: string;
  readonly ip: string | null;
}

/** The agency's gestures: the owner, or an active manager for the creators of his list (ADR 0205 § 3). */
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

/** When her releases are prepared (§ 7): the owner writes, an active manager with her on his list reads. */
export interface ReleaseSettingsStore {
  /** The creators whose days this person reads: every one for the owner, her manager's list, by name. */
  inReach(actor: ReleaseActor): Promise<CreatorId[]>;
  write(actor: ReleaseActor, creatorId: CreatorId, settings: ReleaseSettings): Promise<ReleaseSettings>;
}

/** What followed her last release (§ 8). */
export interface ReleaseReviews {
  /** As the agency reads it; `null` when there is none to show. */
  read(actor: ReleaseActor, creatorId: CreatorId, now: Date): Promise<ReleaseReview | null>;
  /** As she reads it: never an amount. */
  hers(userId: string, now: Date): Promise<HerReleaseReview | null>;
}

/** What the code that prepares needs to know of her, read at once. */
export interface PreparingStanding {
  readonly creatorName: string;
  readonly timeZone: string;
  readonly settings: ReleaseSettings | null;
  /** Her calendar days that already have a release going out. */
  readonly takenDays: ReadonlySet<string>;
  /** Her drops that already have their release. */
  readonly releasedDrops: ReadonlySet<string>;
  readonly attempts: ReadonlyMap<string, Attempts>;
  /** The texts of her last releases, the newest first. */
  readonly previousTexts: readonly string[];
}

/** A part still to delete in Reveal. */
interface WaitingRemoval extends DueRemoval {
  readonly releaseId: ReleaseId;
  readonly kind: ReleasePartKind;
  readonly creatorName: string;
}

/** The releases under the code's own name (`app.job = 'releases'`), one creator at a time. */
export interface ReleaseBook {
  standing(creatorId: CreatorId): Promise<PreparingStanding>;
  /** How many times the texts of this session were asked, and when last. */
  noteTries(creatorId: CreatorId, dropId: ContentDropId, tries: number, now: Date): Promise<void>;
  /** Writes a release; `false` when this drop already has its own (a replay writes nothing). */
  prepare(release: NewRelease): Promise<boolean>;
  /** The drops of the parts not taken back yet. */
  dropsGoingOut(creatorId: CreatorId): Promise<string[]>;
  /** The parts that go out with this drop are taken back; how many moved. */
  dropGone(
    creatorId: CreatorId,
    dropId: string,
    reason: 'withdrawn' | 'media_gone',
    now: Date,
  ): Promise<number>;
  dueRemovals(creatorId: CreatorId): Promise<WaitingRemoval[]>;
}

/** A session of hers that may go out, as her drops tell it. */
export interface ReleaseSession {
  readonly dropId: ContentDropId;
  readonly sentence: string | null;
  readonly media: readonly SessionMedia[];
}

/** Who she is for a text of a release, and the blocking codes her voice's guards raise on one. */
export interface ReleaseWriterPersona {
  readonly creatorName: string;
  readonly personaSheet: string;
  readonly blocking: (text: string) => readonly string[];
}

export interface WritingRequest {
  readonly creatorId: CreatorId;
  readonly creatorName: string;
  readonly personaSheet: string;
  readonly session: ReleaseSession;
  readonly story: SessionMedia | null;
  readonly mechanics: { readonly post: EngagementMechanic; readonly story: EngagementMechanic | null };
  readonly massDm: boolean;
  readonly previous: readonly string[];
  /** The rules that refused a first answer: this call is the rewrite. */
  readonly refusedBy?: readonly string[];
}

export interface ReleaseWriter {
  /**
   * `budget`: the day's cap is reached, nothing was asked. `unavailable`: no model could be reached and nothing was
   * billed. `failed`: every model failed, some of it paid.
   */
  write(request: WritingRequest): Promise<ReleaseTexts | 'budget' | 'unavailable' | 'failed'>;
}

/** The engagement mechanics of her last releases (ADR 0190 § 2): the rotation, and its randomness. */
export interface ReleaseMechanics {
  readonly charmEvery: number;
  readonly random: () => number;
  recent(creatorId: CreatorId): Promise<EngagementMechanic[][]>;
  record(
    creatorId: CreatorId,
    dropId: ContentDropId,
    used: WritingRequest['mechanics'],
    now: Date,
  ): Promise<void>;
}

export interface OwnersNotice {
  /** What the notice is about: an owner hears of it once. */
  readonly objectKey: string;
  readonly message: PushMessage;
  /** Heard through the quiet hours. */
  readonly urgent: boolean;
}
export type TellOwners = (notice: OwnersNotice, now: Date) => Promise<void>;

export interface PrepareDeps {
  readonly book: Pick<ReleaseBook, 'standing' | 'noteTries' | 'prepare'>;
  /** Her sessions that may go out, the oldest first. */
  readonly sessions: (creatorId: CreatorId) => Promise<readonly ReleaseSession[]>;
  /** `null`: she has no active persona. */
  readonly persona: (creatorId: CreatorId) => Promise<ReleaseWriterPersona | null>;
  readonly writer: ReleaseWriter;
  readonly mechanics: ReleaseMechanics;
  readonly tellOwners: TellOwners;
}

/** Whether a session is asked of her for one of these days of her calendar, and none is there yet. */
export type SessionAsked = (
  creatorId: CreatorId,
  due: { readonly from: string; readonly before: string },
) => Promise<boolean>;

export interface WatchDeps {
  readonly book: Pick<ReleaseBook, 'dropsGoingOut' | 'dropGone' | 'dueRemovals'>;
  /** Of these drops, those withdrawn, and whether she did it herself. */
  readonly withdrawnAmong: (
    creatorId: CreatorId,
    dropIds: readonly string[],
  ) => Promise<readonly { readonly dropId: string; readonly byHer: boolean }[]>;
  readonly tellOwners: TellOwners;
}
