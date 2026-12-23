import type {
  AgencyInsights,
  AgencyPeriod,
  AiUsage,
  CommissionStatementStatus,
  ConversationId,
  ConversationSummary,
  CreateSuggestionBody,
  CreatorId,
  DailyStatsOfCreator,
  DraftId,
  DraftView,
  FanId,
  McpCallRefusal,
  McpCapability,
  McpGestureResult,
  McpGrantId,
  McpHandoffReason,
  PayPeriod,
  PayPeriodBlock,
  PayPeriodWindow,
  Platform,
  RejectReason,
  SalesOfCreator,
  ScriptSegment,
  TeamImportLinked,
  TeamMemberId,
  UserId,
  UserRole,
  MCP_FAN_FLAGS,
} from '@impera/contracts';

/** The owner at the screen, for what he does to his agent accesses (each gesture enters the audit log). */
export interface McpOwner {
  readonly userId: UserId;
  readonly ip: string;
}

/** An agent access as kept: never its token, its fingerprint stays in the store. */
export interface GrantRecord {
  readonly id: McpGrantId;
  readonly userId: UserId;
  readonly creatorId: CreatorId | null;
  readonly label: string;
  readonly capabilities: readonly McpCapability[];
  readonly createdAt: Date;
  readonly expiresAt: Date;
  readonly lastUsedAt: Date | null;
  readonly revokedAt: Date | null;
  readonly suspendedAt: Date | null;
}

export interface NewGrant {
  readonly id: McpGrantId;
  readonly label: string;
  readonly creatorId: CreatorId | null;
  readonly capabilities: readonly McpCapability[];
  readonly tokenHash: string;
  /** Days from its creation, counted on the base's clock with its `created_at` (`mcp_grants_expires_check`). */
  readonly days: number;
}

/**
 * `mcp_grants` (migration 0193): the owner's, inside `withMember`; the token's access by the service role only. The
 * policies read the scope `owner`, not the person: any owner lists and revokes every access (one owner today).
 */
export interface McpGrantStore {
  /** His accesses, the newest first, revoked and expired ones included. */
  list(owner: McpOwner): Promise<readonly GrantRecord[]>;
  /** In his own name, with its audit line. */
  create(owner: McpOwner, grant: NewGrant): Promise<GrantRecord>;
  /** `false` for an access he has not, or already revoked. */
  revoke(owner: McpOwner, id: McpGrantId): Promise<boolean>;
  /**
   * Stopped for good after a burst of gestures (ADR 0026 § 8), written as the person it acts for with its audit line and
   * its alert to the urgent groups, all or none; nothing for one already stopped.
   */
  suspend(owner: McpOwner, id: McpGrantId, creatorId: CreatorId): Promise<void>;
  /**
   * The live access of a fingerprint (not revoked, not suspended, not expired), out of any person: the one read that crosses
   * (ADR 0026 § 3, ADR 0087), by the service role in read only. `null` for anything else.
   */
  findByTokenHashUnscoped(tokenHash: string): Promise<GrantRecord | null>;
  /**
   * Its last use, written as the person it acts for, never by the service role (ADR 0105 § 5). `false` when no row was
   * written: the person may no longer write it (no longer the owner), and the access then serves nothing.
   */
  touch(userId: UserId, id: McpGrantId): Promise<boolean>;
}

/** A new token and its fingerprint; the token itself is shown once and kept nowhere. */
export interface MintedToken {
  readonly token: string;
  readonly hash: string;
}

/**
 * One line of the journal for each call of a tool, read included (ADR 0026 § 8): the person, the access, the tool, the
 * outcome, the creator the call was confined to. Never a text, an argument or the token. Written as the person, never
 * by the service role (ADR 0105 § 5).
 */
export interface McpCallRecord {
  readonly userId: UserId;
  readonly grantId: McpGrantId;
  /** A name of the catalogue, or `null` for a name outside it (never written as given). */
  readonly tool: string | null;
  readonly outcome: 'ok' | McpCallRefusal | 'error';
  readonly creatorId: string | null;
  /** The identifiers the call touched (a fan's id), never a name or a text. */
  readonly subject: Readonly<Record<string, string>>;
  /** A gesture's state before and after, in codes and numbers; absent for a read or a refusal. */
  readonly gesture?: McpGestureResult & { readonly replayed: boolean };
  readonly requestId: string;
  readonly ip: string;
}

export interface McpJournal {
  record(entry: McpCallRecord): Promise<void>;
}

/** A creator as the persona module lists her (`CreatorSummary`), what a tool keeps of her. */
export interface CreatorEntry {
  readonly id: string;
  readonly displayName: string;
  readonly timezone: string;
}

/**
 * The creators a person may read, by the persona module's directory (its `index.ts`, ADR 0026 § 1): archived ones
 * left out (ADR 0071 § 2), ordered by name. The call has already decided which ones.
 */
export interface CreatorReader {
  unarchived(ids: readonly CreatorId[] | 'all'): Promise<readonly CreatorEntry[]>;
}

/** A fan as the fans module gives him (`Fan`), what a tool keeps of him: never his platform's id. */
interface FanEntry {
  readonly id: string;
  readonly displayName: string;
  readonly firstSeenAt: Date;
  readonly lastSeenAt: Date;
}

/** A fact about a fan (`StoredFact`), what a tool keeps of it: never the message it was read in. */
interface FanFactEntry {
  readonly category: string;
  readonly key: string;
  readonly value: string;
  readonly kind: string;
  readonly observedAt: Date;
}

/** A value of his card (`CardValue`), what a tool keeps of it. */
export interface CardValueEntry {
  readonly items: readonly string[];
  readonly source: string;
  readonly observedAt: Date;
  readonly notedByName: string | null;
}

/** His card (`Card`, ADR 0085), what a tool keeps of it. */
interface CardEntry {
  readonly fields: readonly {
    readonly field: string;
    readonly current: CardValueEntry | null;
    readonly toCheck: readonly unknown[];
  }[];
  readonly others: readonly {
    readonly key: string;
    readonly value: string;
    readonly source: string;
    readonly observedAt: Date;
  }[];
}

/**
 * The fans module's reads (its `index.ts`, ADR 0026 § 1), each bounded by the creator the call is confined to: a fan
 * of another creator is not found. Read as the owner or an active manager reads them; a member in `self` holds no
 * capability yet (ADR 0025).
 */
export interface FanReader {
  getFan(creatorId: CreatorId, fanId: FanId): Promise<FanEntry | null>;
  activeFacts(creatorId: CreatorId, fanId: FanId): Promise<readonly FanFactEntry[]>;
  flags(creatorId: CreatorId, fanId: FanId): Promise<unknown>;
  card(creatorId: CreatorId, fanId: FanId): Promise<CardEntry>;
}

/** Who reads her content, as `resolveActor` read him for this call: the content modules check it again (ADR 0026 § 1). */
export interface ContentReaderView {
  readonly userId: string;
  readonly role: 'owner' | 'operator' | 'creator';
}

/** A drop of hers as `content-drops` digests it: never a medium, its key nor its address. */
interface DropEntry {
  readonly id: string;
  readonly category: string;
  readonly state: string;
  readonly sentence: string | null;
  readonly requestId: string | null;
  readonly scriptNumber: number | null;
  readonly files: Readonly<Record<'image' | 'video' | 'audio', number>>;
  readonly createdAt: Date;
}

/** A script of hers as `content-drops` digests it. */
interface ScriptEntry {
  readonly dropId: string;
  readonly scriptNumber: number | null;
  readonly name: string | null;
  readonly moment: string | null;
  readonly stages: number;
  readonly bridges: number;
  readonly state: string;
  readonly dueOn: string;
  readonly exportedAt: Date | null;
  readonly createdAt: Date;
}

/** A structure of her queue as `scripts` digests it. */
interface QueueEntry {
  readonly structureId: string;
  readonly name: string;
  readonly moment: string;
  readonly stages: number;
  readonly bridges: number;
}

/** The steps of a script of hers, its frozen version: segments as the contract types them (`ScriptSegment`). */
interface StepsEntry {
  readonly dropId: string;
  readonly name: string;
  readonly moment: string;
  readonly segments: readonly ScriptSegment[];
}

/**
 * The reads of her content (`content-drops` and `scripts`, by their `index.ts`, ADR 0026 § 1): each bounded by the
 * creator the call is confined to, who reads checked again in their `application/`.
 */
export interface ContentReads {
  drops(
    creatorId: CreatorId,
    reader: ContentReaderView,
    page: { readonly after: string | null; readonly limit?: number },
  ): Promise<{ readonly drops: readonly DropEntry[]; readonly next: string | null }>;
  scripts(creatorId: CreatorId, reader: ContentReaderView): Promise<readonly ScriptEntry[]>;
  scriptSteps(creatorId: CreatorId, reader: ContentReaderView, dropId: string): Promise<StepsEntry | null>;
  queue(creatorId: CreatorId, reader: ContentReaderView): Promise<readonly QueueEntry[] | null>;
}

/** Who is on shift, as `scheduling` reads it for its person (`OnShiftNow`). */
interface OnShiftEntry {
  readonly shiftId: string;
  readonly creatorId: string;
  readonly memberId: string;
  readonly memberName: string;
  readonly endsAt: string;
}

/** A shift of the planning, as `scheduling` reads it for its person (`ListedShift`); its account is never copied. */
interface ShiftEntry {
  readonly id: string;
  readonly creatorId: string;
  readonly memberId: string;
  readonly memberName: string | null;
  readonly startsAt: string;
  readonly endsAt: string;
  readonly stopped: boolean;
}

/**
 * The scheduling module's reads of the planning (`reads.shifts`, `reads.onShiftNow`, its `index.ts`, ADR 0026 § 1):
 * as the person, under the database's policies (a manager, only what he plans); a creator out of reach gives nothing.
 */
export interface ShiftReader {
  shifts(
    reader: ContentReaderView,
    creators: 'all' | readonly string[],
    range: { readonly from: Date; readonly to: Date },
  ): Promise<readonly ShiftEntry[]>;
  onShiftNow(
    reader: ContentReaderView,
    creators: 'all' | readonly string[],
    at: Date,
  ): Promise<readonly OnShiftEntry[]>;
}

/**
 * The agency's figures as `supervision` reads them for the Dashboard's « Agence » (`reads.agencyInsights`, its
 * `index.ts`, ADR 0078 § 1): the owner's, and an active manager's for the creators of his list; `null` for anyone else.
 */
export interface StatsReader {
  agencyInsights(
    reader: { readonly userId: UserId; readonly role: UserRole; readonly creatorIds: readonly CreatorId[] },
    period: AgencyPeriod,
    /** The access's creator, when it is bound to one: her figures alone. */
    creatorId?: CreatorId,
  ): Promise<AgencyInsights | null>;
}

/** The AI spend as `ai-usage` reads it for the screen (`AiUsage`, its `index.ts`): agency-wide, the owner's alone. */
export interface AiUsageReader {
  read(): Promise<AiUsage>;
}

/**
 * The team imported from a platform as the connectors read it for the person (`reads.teamImport`, its `index.ts`,
 * ADR 0076 § 8): the owner's and an active manager's, the agency's as a whole.
 */
export interface TeamImportReader {
  teamImport(userId: string, platform: Platform): Promise<TeamImportLinked>;
}

/**
 * The connectors' reads of a creator's sales and daily statistics (`reads.sales`, `reads.dailyStats`, its `index.ts`,
 * ADR 0026 § 1): as the person, each creator checked in its own transaction, one refused refusing the call; never the
 * agency's nor the creator's share.
 */
export interface SalesReader {
  sales(
    userId: string,
    creatorIds: readonly CreatorId[],
    range: { readonly from: string; readonly to: string },
  ): Promise<readonly SalesOfCreator[]>;
  dailyStats(
    userId: string,
    creatorIds: readonly CreatorId[],
    range: { readonly from: string; readonly to: string },
  ): Promise<readonly DailyStatsOfCreator[]>;
}

/** A statement's state as pay gives it to another door: never an amount of the member (decision A of 14/11). */
interface StatementStateEntry {
  readonly memberId: TeamMemberId;
  readonly status: CommissionStatementStatus;
  readonly revision: number;
  readonly computedAt: string;
  readonly validatedAt: string | null;
  readonly paidAt: string | null;
  readonly payoutBlocked: boolean;
  /** `null` while the owner announced no payout delay. */
  readonly payoutLate: boolean | null;
}

/** A period as pay gives it to another door: the team's sums only for a person who sees the whole team. */
export interface PeriodStateEntry {
  readonly window: PayPeriodWindow | null;
  readonly closedAt: string | null;
  readonly blocked: PayPeriodBlock | null;
  readonly payoutDelayBusinessDays: number | null;
  readonly statements: readonly StatementStateEntry[];
  readonly team: {
    readonly statements: number;
    readonly totalMinor: number | null;
    readonly payableMinor: number | null;
  } | null;
}

/**
 * Pay's read of a period (`payroll.reads.periodState`, its `index.ts`, ADR 0026 § 1): as the person and their role,
 * under the screen's policies, never a creator's account; never an amount of a member.
 */
export interface PayrollReader {
  periodState(
    reader: { readonly userId: UserId; readonly role: UserRole },
    period: PayPeriod,
  ): Promise<PeriodStateEntry>;
}

/** A simulated fan's run as the playground keeps it (`playground.fanSim`), what `fan_sim_get` gives back. */
export interface FanSimRunEntry {
  readonly runId: string;
  readonly fanId: string;
  readonly state: 'running' | 'done' | 'stopped';
  readonly startedAt: string;
  readonly day: number;
  readonly spentEur: number;
  readonly stopReason:
    'reserve_reached' | 'run_cap_reached' | 'budget_reached' | 'worker_late' | 'failed' | null;
  readonly files: {
    readonly conversation: string;
    readonly conversationWithJournal: string;
    readonly measures: string;
    readonly judgment: string | null;
  } | null;
}

/**
 * The simulated fans on the server (`playground.fanSim`, ADR 0172, avenant du 10/12/2026): starts a run on her active
 * persona and reads it back, for the access that started it only. The calls and the daily count are persisted.
 */
export interface FanSimRunnerPort {
  start(input: {
    readonly creatorId: string;
    readonly userId: string;
    readonly grantId: string;
    readonly fanSheet: string;
    readonly catalogue: string;
    readonly rubric: string | null;
    readonly days: number;
    readonly capEur: number;
    readonly naturalForm: boolean;
    readonly ageTwoLevels: boolean;
  }): Promise<
    { readonly ok: true; readonly runId: string } | { readonly ok: false; readonly refusal: string }
  >;
  get(runId: string, grantId: string): FanSimRunEntry | null;
}

/** What a gesture's key was answered: its result, or the rule that refused it. */
export type GestureAnswer =
  | { readonly ok: true; readonly result: McpGestureResult }
  | { readonly ok: false; readonly refusal: McpCallRefusal };

/**
 * The gestures of an access by their idempotency key (`mcp_gestures`, ADR 0026 § 8), as its person, never by the
 * service role. A key is claimed before the gesture runs and answered once it has: a gesture cut halfway stays
 * without an answer, and is never run again by itself.
 */
export interface GestureLedger {
  claim(gesture: {
    readonly userId: UserId;
    readonly grantId: McpGrantId;
    readonly key: string;
    readonly tool: string;
    readonly args: unknown;
  }): Promise<
    | { readonly kind: 'new' }
    | { readonly kind: 'answered'; readonly answer: GestureAnswer }
    /** Running now, or cut halfway. */
    | { readonly kind: 'unanswered' }
    /** The key names another tool or other arguments. */
    | { readonly kind: 'reused' }
  >;
  answer(userId: UserId, grantId: McpGrantId, key: string, answer: GestureAnswer): Promise<void>;
}

/**
 * The conversations' reads for an access (`conversations.reads`, its `index.ts`): as the owner or an active manager
 * reads them, bounded by the creator the call is confined to.
 */
export interface ConversationReader {
  list(
    reader: ContentReaderView,
    creatorId: CreatorId,
    page: { readonly limit: number; readonly after: string | null },
  ): Promise<{ readonly items: readonly ConversationSummary[]; readonly next: string | null }>;
  openDrafts(
    reader: ContentReaderView,
    creatorId: CreatorId,
    conversationId: ConversationId,
  ): Promise<readonly DraftView[]>;
}

/** Who makes a gesture and where, as the commands of the CRM's screens take it. */
export interface GestureBy {
  readonly userId: UserId;
  readonly creatorId: CreatorId;
  readonly correlationId: string;
}

type FanBrake =
  | { readonly flag: (typeof MCP_FAN_FLAGS)[number] }
  | { readonly flag: 'spendingLimitMinor'; readonly limitMinor: number };

/**
 * The gestures (ADR 0026 § 5), each the owning module's own command by its `index.ts`, with its guards, as the
 * access's person. A module that refuses says so with `McpReadRefused`.
 */
export interface GesturePort {
  rejectDraft(
    by: GestureBy,
    ask: {
      readonly conversationId: ConversationId;
      readonly draftId: DraftId;
      readonly reason: RejectReason;
    },
  ): Promise<McpGestureResult>;
  handOff(
    by: GestureBy,
    ask: { readonly conversationId: ConversationId; readonly reason: McpHandoffReason },
  ): Promise<McpGestureResult>;
  /** Copilote for one conversation, Copilote or Arrêt for her agent. */
  setMode(
    by: GestureBy,
    ask: { readonly mode: 'copilot' | 'stop'; readonly conversationId: ConversationId | null },
  ): Promise<McpGestureResult>;
  brakeFan(by: GestureBy, fanId: FanId, brake: FanBrake): Promise<McpGestureResult>;
  suggestTask(by: GestureBy, body: CreateSuggestionBody): Promise<McpGestureResult>;
}
