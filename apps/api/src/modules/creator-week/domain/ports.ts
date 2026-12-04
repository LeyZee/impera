import type {
  AgencyCreatorWeek,
  CreatorRhythm,
  CreatorTask,
  DayItem,
  DropCategory,
  WeekAdjustment,
  WeekPlan,
} from '@impera/contracts';

import type { WeekFacts } from './plan';

/** A creator the job computes a week for: her zone, where her Sunday and her deadline are read. */
interface PlannedCreator {
  readonly creatorId: string;
  readonly timeZone: string;
}

/** What became of a draft the job wrote: new, refreshed on the stock of now, or left alone once validated. */
export type DraftOutcome = 'written' | 'refreshed' | 'validated';

/** `creator_weeks` (ADR 0140 § 13): the job writes drafts, her team reads them, the owner validates. */
export interface WeekDraftStore {
  /** Her creators not archived (admin). */
  creators(): Promise<readonly PlannedCreator[]>;
  /** The draft of `week` written or refreshed (admin); a validated week is never touched. */
  saveDraft(creatorId: string, week: string, plan: WeekPlan, now: Date): Promise<DraftOutcome>;
  /** Her week as her team reads it, `null` when none was computed; a chatter is refused. */
  read(creatorId: string, userId: string, week: string): Promise<AgencyCreatorWeek | null>;
  /**
   * The draft the owner is about to validate, read under his account: refused to anyone but the owner, 404 without a
   * week; a week validated already answers itself with its plan, for a replay to compare.
   */
  forValidation(creatorId: string, userId: string, week: string): Promise<AgencyCreatorWeek>;
  /** The week validated with `plan`, by the owner; validated already, it answers itself. */
  markValidated(
    creatorId: string,
    userId: string,
    week: string,
    plan: WeekPlan,
    now: Date,
  ): Promise<AgencyCreatorWeek>;
}

/**
 * What the week is computed on, from the drops and the agenda, never their tables: on the admin connection for the
 * job, which reads every creator; `arrivals` alone runs in her request, so in her own account.
 */
/** Her figures as read: her last script as an instant, made her day by the week's job in her zone. */
type WeekFactsRead = Omit<WeekFacts, 'lastScriptOn'> & {
  readonly lastScriptAt: Date | null;
  /** Her rhythm as the owner entered it (audit du 03/12); `null` while none: her week asks nothing. */
  readonly rhythm: CreatorRhythm | null;
  /** Her week changed for that week only (onglet « Tournage », 03/12); `null` while none. */
  readonly adjustment: WeekAdjustment | null;
  /** The cadence of her scripts in days, as Agenda › Demandes sets it (ADR 0056 § 2, module `scripts`). */
  readonly scriptCadenceDays: number;
};

/** The feed's videos arrived by day (`YYYY-MM-DD` in her zone), and those waiting in her coffre. */
export interface VideoCover {
  readonly byDay: ReadonlyMap<string, number>;
  readonly inStock: number;
}

export interface WeekFactsReader {
  /** Her figures for the week starting `week`, due by `dueBy`. */
  facts(creatorId: string, dueBy: string, week: string): Promise<WeekFactsRead>;
  /** The days of her shooting days of the week starting `week`, as she kept them. */
  shootDaysOf(creatorId: string, week: string): Promise<readonly string[]>;
  dispoMinutes(creatorId: string): Promise<ReadonlyMap<number, number>>;
  /**
   * What of her delivery arrived between two instants, and which script requests a drop answers: read in her own
   * account (`userId`, her RLS), never with the service role, since it serves her request.
   */
  arrivals(
    userId: string,
    window: { readonly from: Date; readonly to: Date },
    requestIds: readonly string[],
  ): Promise<{
    readonly byCategory: Readonly<Partial<Record<DropCategory, number>>>;
    readonly answered: ReadonlySet<string>;
  }>;
  /**
   * Her video of the day (avenant du 27/11): the feed's videos arrived each day of `window` in `timeZone`, and those
   * waiting in her coffre now. In her own account, like `arrivals`.
   */
  videos(
    userId: string,
    window: { readonly from: Date; readonly to: Date },
    timeZone: string,
  ): Promise<VideoCover>;
  /** The same, read by her owner or an active manager (`withTenantMember`), for « Où elle en est ». */
  teamVideos(
    creatorId: string,
    userId: string,
    window: { readonly from: Date; readonly to: Date },
    timeZone: string,
  ): Promise<VideoCover>;
  /** The same arrivals read by her owner or an active manager (`withTenantMember`), for « Où elle en est ». */
  teamArrivals(
    creatorId: string,
    userId: string,
    window: { readonly from: Date; readonly to: Date },
    requestIds: readonly string[],
  ): Promise<{
    readonly byCategory: Readonly<Partial<Record<DropCategory, number>>>;
    readonly answered: ReadonlySet<string>;
  }>;
}

/** Accepting one suggestion of hers by its own rules (ADR 0140 § 27). */
export type AcceptSuggestion = (userId: string, suggestionId: string, now: Date) => Promise<CreatorTask>;

/** What she did of each line of a day of hers, and her today, in her zone. */
interface DayTicksRead {
  readonly day: string;
  readonly today: string;
  readonly timeZone: string;
  readonly done: Partial<Readonly<Record<DayItem, number>>>;
  /** Her rhythm (audit du 03/12): what her day asks; none, it asks nothing. */
  readonly rhythm: CreatorRhythm | null;
}

/** `creator_day_ticks` (ADR 0140, second avenant): her day, read and ticked on her own account only. */
export interface DayTickStore {
  /** `day`, or today in her zone without it. */
  read(userId: string, day: string | null, now: Date): Promise<DayTicksRead>;
  /**
   * Her days from `from` to `to`, both included, read by her owner or an active manager (`withTenantMember`); anyone
   * else is refused. A day she ticked nothing of is absent.
   */
  teamDays(
    creatorId: string,
    userId: string,
    from: string,
    to: string,
    now: Date,
  ): Promise<{
    readonly today: string;
    readonly timeZone: string;
    readonly rhythm: CreatorRhythm | null;
    readonly days: ReadonlyMap<string, Partial<Readonly<Record<DayItem, number>>>>;
  }>;
  /** How many of a line she did that day: today or yesterday in her zone, else `DayItemLate`; a replay changes nothing. */
  write(userId: string, day: string, item: DayItem, done: number, now: Date): Promise<void>;
}
