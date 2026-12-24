import type {
  AgentHourExceptionsView,
  AgentHours,
  AgentHoursView,
  ArchivedCreator,
  CopilotSwitches,
  BurnedFansSetting,
  BurnedFansSettingView,
  FanTiersSetting,
  FanWishesSetting,
  StaircaseSetting,
  CreatorId,
  MeetingTiersBody,
  TimeWasterBody,
  ScriptTextsSetting,
  FanMediaSightBody,
  OutreachSetting,
  CreatorSummary,
  DayRange,
  LocalDate,
  NewCreator,
  CreatorTint,
} from '@impera/contracts';

/** The creators table, the tenant root: no RLS of its own, read and written by the application role. */
export interface CreatorDirectory {
  /**
   * Every creator when `ids` is `'all'`, the given ones otherwise, archived ones included: what her history reads
   * (pay, reports, past shifts keep her name, ADR 0071 § 2). Ordered by name.
   */
  list(ids: readonly CreatorId[] | 'all'): Promise<readonly CreatorSummary[]>;
  /** `list` without the archived creators: what a list, a picker or a summary shows (ADR 0071 § 2). */
  unarchived(ids: readonly CreatorId[] | 'all'): Promise<readonly CreatorSummary[]>;
  /** The archived creators, the most recently archived first (ADR 0071 § 2). */
  archived(): Promise<readonly ArchivedCreator[]>;
  /**
   * Archives her (ADR 0071 § 2), audited with the owner (`creator.archive`); nothing of hers is deleted. Already
   * archived, nothing is written. `null` when she does not exist. Whether she is still planned is checked before, by
   * the caller.
   */
  archive(id: CreatorId, userId: string): Promise<ArchivedCreator | null>;
  /** Reopens her (`creator.restore`): she is listed again, her agent still off. `null` when she does not exist. */
  restore(id: CreatorId, userId: string): Promise<CreatorSummary | null>;
  /** Audited with `userId`, the owner who added her from the dashboard; none from `pnpm creator:create`. */
  create(input: NewCreator, userId?: string): Promise<CreatorSummary>;
  /**
   * Moves her to another zone, written as the runtime spells it, audited with the owner (`creator.timezone`, the zone
   * before and after), and moves her `conversation.reopen` to her next opening on the new clock in the same
   * transaction; nothing behind her is computed again. Unchanged, nothing is written. `null` when she does not exist.
   */
  setTimezone(id: CreatorId, timezone: string, userId: string): Promise<CreatorSummary | null>;
  /**
   * Renames her (ADR 0071 § 1), audited with the owner (`creator.rename`, the name before and after). Only her name
   * changes: her platform handles and her persona stay as they are. Unchanged, nothing is written. `null` when she does
   * not exist; `CreatorNameConflict` when another creator has this name.
   */
  rename(id: CreatorId, displayName: string, userId: string): Promise<CreatorSummary | null>;
  /**
   * Gives her a tint (Charles, 04/12/2026), `null` for the neutral one, audited with the owner (`creator.tint`, the
   * tint before and after). Unchanged, nothing is written. `null` when she does not exist.
   */
  setTint(id: CreatorId, tint: CreatorTint | null, userId: string): Promise<CreatorSummary | null>;
  /**
   * Her hours (P3-14) on her clock; `null` when she does not exist. No setting, or one that no longer reads as
   * `AgentHours` (`invalidStored`), reads as the defaults: today's behaviour, never a silent stop.
   */
  agentHours(id: CreatorId): Promise<AgentHoursView | null>;
  /**
   * Stores her hours, `null` for the defaults, audited with the owner who set them, and moves her `conversation.reopen`
   * to her next opening under them in the same transaction; `false` when she does not exist.
   */
  setAgentHours(id: CreatorId, hours: AgentHours | null, userId: string): Promise<boolean>;
  /**
   * Her switch of the extension's copilot panel (ADR 0086 § 6), the default when none is stored or the stored
   * settings no longer read; `null` when she does not exist.
   */
  copilotSwitches(id: CreatorId): Promise<CopilotSwitches | null>;
  /** Changes her switch, audited with the owner who set it; `null` when she does not exist. */
  setCopilotSwitches(
    id: CreatorId,
    change: Partial<CopilotSwitches>,
    userId: string,
  ): Promise<CopilotSwitches | null>;
  /** Her fans' tier thresholds (Charles, 21/11), the defaults when never set; `null` when she does not exist. */
  fanTiers(id: CreatorId): Promise<FanTiersSetting | null>;
  /** Sets all three, audited with the owner who set them; `null` when she does not exist. */
  setFanTiers(id: CreatorId, tiers: FanTiersSetting, userId: string): Promise<FanTiersSetting | null>;
  /** Her « fans brûlés » rule (ADR 0186), `{ setting: null }` while never set; `null` when she does not exist. */
  burnedFansSetting(id: CreatorId): Promise<BurnedFansSettingView | null>;
  /** Sets it whole, audited with the owner who set it; `null` when she does not exist. */
  setBurnedFansSetting(
    id: CreatorId,
    setting: BurnedFansSetting,
    userId: string,
  ): Promise<BurnedFansSettingView | null>;
  /**
   * Her staircase settings (ADR 0098, avenant du 27/11/2026), empty when never set (all off); `null` when she does not
   * exist.
   */
  staircase(id: CreatorId): Promise<StaircaseSetting | null>;
  /** Her « Envies des fans » setting (Charles, 04/12/2026), off when never set; `null` when she does not exist. */
  fanWishes(id: CreatorId): Promise<FanWishesSetting | null>;
  /** Replaces it whole, audited with the owner who set it; `null` when she does not exist. */
  setFanWishes(id: CreatorId, setting: FanWishesSetting, userId: string): Promise<FanWishesSetting | null>;
  /** Replaces them whole, audited with the owner who set them; `null` when she does not exist. */
  setStaircase(id: CreatorId, setting: StaircaseSetting, userId: string): Promise<StaircaseSetting | null>;
  /**
   * Her meeting tiers (guide 26/11), `{ settings: null }` when never set or no longer read; `null` when she does not
   * exist.
   */
  meetingTiers(id: CreatorId): Promise<MeetingTiersBody | null>;
  /**
   * Sets the three durations, or removes them with `settings: null`, audited with the owner who did; `null` when she
   * does not exist.
   */
  setMeetingTiers(id: CreatorId, body: MeetingTiersBody, userId: string): Promise<MeetingTiersBody | null>;
  /**
   * Her time-waster rule with its measure (ADR 0135 § 1 and § E), `{ settings: null }` when never set or no longer
   * read; `null` when she does not exist.
   */
  timeWaster(id: CreatorId): Promise<TimeWasterBody | null>;
  /**
   * Sets her rule whole, or removes it with `settings: null`, audited with the owner who did; saved again, a rule the
   * measure stopped applies again. `null` when she does not exist.
   */
  setTimeWaster(id: CreatorId, body: TimeWasterBody, userId: string): Promise<TimeWasterBody | null>;
  /**
   * Whether the agent plays the agency's texts around a step's media, and their delays (ADR 0112 § 9 bis): off and
   * unset when never set; `null` when she does not exist.
   */
  scriptTexts(id: CreatorId): Promise<ScriptTextsSetting | null>;
  /** Replaces them whole, audited with the owner who set them; `null` when she does not exist. */
  setScriptTexts(
    id: CreatorId,
    setting: ScriptTextsSetting,
    userId: string,
  ): Promise<ScriptTextsSetting | null>;
  /** Whether Lyah looks at his photos and videos (ADR 0199): off when never set; `null` when she does not exist. */
  fanMediaSight(id: CreatorId): Promise<FanMediaSightBody | null>;
  /** Turns it on or off, audited with the owner who did; `null` when she does not exist. */
  setFanMediaSight(id: CreatorId, body: FanMediaSightBody, userId: string): Promise<FanMediaSightBody | null>;
  /** Her round and her nudges (ADR 0208): both `null` when never set; `null` when she does not exist. */
  outreach(id: CreatorId): Promise<OutreachSetting | null>;
  /** Replaces them whole, audited with the owner who set them; `null` when she does not exist. */
  setOutreach(id: CreatorId, setting: OutreachSetting, userId: string): Promise<OutreachSetting | null>;
}

/**
 * Her dated exceptions (ADR 0148 § 3), one per date of her clock, closed to her own account. Each change is audited
 * with the owner who made it; a date already past refuses (`AgentHourExceptionPast`). `null` when she does not exist.
 */
export interface AgentHourExceptions {
  /** From her today on, the earliest first. */
  list(creatorId: CreatorId): Promise<AgentHourExceptionsView | null>;
  /** Writes the ranges of that date, replacing what it had. */
  set(
    creatorId: CreatorId,
    date: LocalDate,
    ranges: readonly DayRange[],
    userId: string,
  ): Promise<AgentHourExceptionsView | null>;
  /** Gives the date back to her week type; nothing to remove is not an error. */
  remove(creatorId: CreatorId, date: LocalDate, userId: string): Promise<AgentHourExceptionsView | null>;
}
