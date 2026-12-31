import type {
  ConversationId,
  ConnectorConfig,
  CreatorId,
  CreatorProfile,
  EventBody,
  ExternalMessage,
  Platform,
  PlatformAccountId,
  SessionState,
} from '@impera/contracts';

import type { PlatformConnector } from './platform-connector';
import type { BreakerState } from './rhythm';
import type { SeniorityReading } from './seniority';

export interface Clock {
  now(): Date;
}

/** A platform account as the connectors see it (`platform_accounts`, never its session). */
export interface ConnectorAccount extends BreakerState {
  readonly id: PlatformAccountId;
  readonly creatorId: CreatorId;
  readonly platform: Platform;
  readonly sessionState: SessionState;
  readonly lastPollAt: Date | null;
  /**
   * Impera's first read of the account (« fan repris », 03/12/2026): a conversation that started before it was followed
   * by people first. `null` or absent until the first poll went through.
   */
  readonly firstPollAt?: Date | null;
  /** When her profile's bio was last read (ADR 0154); `null` or absent: never. */
  readonly profileBioReadAt?: Date | null;
  readonly config: ConnectorConfig;
}

/**
 * One attempt to send, as `connector_sends` keeps it (reveal-connector-spec.md § 5): recorded before the platform is
 * called, given the platform's message id once known. Never the text: only its fingerprint.
 */
export interface ConnectorSend {
  readonly idempotencyKey: string;
  readonly platformConversationId: string;
  /** SHA-256 (hex) of the text, the script step and the media sent. */
  readonly fingerprint: string;
  /** The platform's step, for a script step: what the fingerprint was computed with. */
  readonly scriptRef: string | null;
  /** By the captured session or the agency key (ADR 0213 § 7). */
  readonly via: 'session' | 'key';
  /** When the first attempt started, by our clock. */
  readonly startedAt: Date;
  /** `null` while the outcome is unknown (`pending`). */
  readonly platformMessageId: string | null;
  readonly sentAt: Date | null;
}

/** `connector_sends` of one account, under its creator's RLS. */
/** One script step of ours in a conversation. */
export interface SentStep extends Pick<ConnectorSend, 'idempotencyKey' | 'platformMessageId' | 'via'> {
  readonly stepRef: string;
  readonly isPaid: boolean;
}

export interface SendJournal {
  /** The attempt of this key; `null` when none was made, or when the platform refused it: nothing left. */
  find(idempotencyKey: string): Promise<ConnectorSend | null>;
  /** Records the attempt before the call; an existing row of this key is returned as it is, one refused starts again. */
  begin(send: Omit<ConnectorSend, 'platformMessageId' | 'sentAt'>): Promise<ConnectorSend>;
  /** The platform took it: its message id, once. */
  settle(idempotencyKey: string, platformMessageId: string, sentAt: Date): Promise<void>;
  /** The platform said no to its only attempt: he never had it. */
  refuse(idempotencyKey: string): Promise<void>;
  /**
   * The script steps we sent, or may have sent, in this conversation; the platform does not say of a message sent with the
   * key which step it was. `isPaid`: bought, as the conversation last said.
   */
  stepsIn(platformConversationId: string): Promise<readonly SentStep[]>;
  /** How many sends of this account were asked with the agency key since then, taken or not. */
  countByKey(since: Date): Promise<number>;
  /** Which of these platform message ids are sends of ours, in this conversation. */
  ownIds(platformConversationId: string, platformMessageIds: readonly string[]): Promise<ReadonlySet<string>>;
}

/** What the module gives an adapter besides its session: its account's send journal and her welcome's texts. */
interface ConnectorContext {
  readonly sends: SendJournal;
  /** Her welcome's texts as the agency told Impera (`fan-arrival`), beside the one the platform gives. */
  readonly welcomeTexts: () => Promise<readonly string[]>;
}

/** Builds the connector of one account from its decrypted session (`null` when none was captured). */
type ConnectorFactory = (
  account: ConnectorAccount,
  session: string | null,
  context: ConnectorContext,
) => PlatformConnector;

/** One factory per platform that has an adapter; an account whose platform has none is never polled. */
export type ConnectorRegistry = Partial<Record<Platform, ConnectorFactory>>;

/** Who wrote an event outside a conversation (`domain_events`). */
export interface EventMeta {
  readonly correlationId: string;
  readonly at: Date;
}

/** Who sent a session, and by which gesture (ADR 0147: `click` or `open`), for the audit line. */
type SessionMeta = EventMeta & { readonly userId: string | null; readonly trigger: 'click' | 'open' };

/** `platform_accounts` and the account-level events. Tenant methods run under RLS. */
export interface AccountStore {
  /** Every account the dispatcher may poll, all creators (owner role). */
  listPollable(
    platforms: readonly Platform[],
    /** With those whose session is expired, for the key's reading (ADR 0050): never polled. */
    options?: { readonly expiredToo: boolean },
  ): Promise<ConnectorAccount[]>;
  /** Unscoped lookup of an account's creator and platform, for the extension's route (owner role). */
  creatorOf(
    id: PlatformAccountId,
  ): Promise<{ readonly creatorId: CreatorId; readonly platform: Platform } | null>;
  /** Every account of a platform, all creators, with her name: the owner's « Sync » list (owner role). */
  listSyncable(platform: Platform): Promise<SyncableAccount[]>;
  get(creatorId: CreatorId, id: PlatformAccountId): Promise<ConnectorAccount | null>;
  /** The encrypted session, or `null`. */
  sessionOf(creatorId: CreatorId, id: PlatformAccountId): Promise<Buffer | null>;
  recordPoll(creatorId: CreatorId, id: PlatformAccountId, at: Date): Promise<void>;
  /**
   * Her account's first read, kept once before its first poll ingests anything (« fan repris », relecture Bilan de
   * #1117): a fan's message read by that poll is then dated before it, and his first answer already knows him resumed.
   */
  recordFirstRead(creatorId: CreatorId, id: PlatformAccountId, at: Date): Promise<void>;
  /**
   * Her bio as just read on her profile (ADR 0154), and when: an empty one is kept as empty; with it what a new
   * subscriber receives by itself, the last one kept when this read does not say it.
   */
  recordProfile(
    creatorId: CreatorId,
    id: PlatformAccountId,
    profile: CreatorProfile,
    at: Date,
  ): Promise<void>;
  /** Her bio last read on any of her accounts, the most recent read first (ADR 0154); `null`: none read or empty. */
  profileBioOf(creatorId: CreatorId): Promise<string | null>;
  recordFailure(creatorId: CreatorId, id: PlatformAccountId, state: BreakerState): Promise<void>;
  /** Sets the state and publishes `session_state_changed` in one transaction; no event when it did not change. */
  setSessionState(
    creatorId: CreatorId,
    id: PlatformAccountId,
    to: SessionState,
    meta: EventMeta,
  ): Promise<void>;
  /**
   * Stores an encrypted session, sets the state to `valid` and closes the breaker. `session_updated_at` moves only for
   * a new session: none was stored, the stored one is not `isSame`, or the state was `none` or `expired`. An identical
   * one sent again must not hide a read that is late (the Dashboard counts from the latest of the two dates).
   * `isSame` reads the stored ciphertext under the account's row lock, so two sends at once date it once. `owner`
   * (whose session it is, as the platform names her) is written beside it; `SessionOwnerConflict` when another
   * account of the platform already holds that owner, whatever its creator.
   */
  storeSession(
    creatorId: CreatorId,
    id: PlatformAccountId,
    session: {
      readonly ciphertext: Buffer;
      readonly owner: string;
      readonly isSame: (stored: Buffer) => boolean;
      /** What its expiry says now (`session-life.ts`): `warning` when it has under 2 h left. */
      readonly state: 'valid' | 'warning';
    },
    meta: SessionMeta,
  ): Promise<void>;
  /**
   * The audit line of a refused « Sync » (`connector.session_refused`): the account, the reason and who, never a value
   * of the session nor an identifier of the platform.
   */
  recordRefusedSession(
    creatorId: CreatorId,
    id: PlatformAccountId,
    reason: 'owner_conflict' | 'member_conflict' | 'auto_unpinned' | 'auto_member_unread',
    meta: SessionMeta,
  ): Promise<void>;
  publish(creatorId: CreatorId, body: EventBody, meta: EventMeta): Promise<void>;
}

/**
 * Reads a captured session's shape, platform by platform: `null` when the text is not a session of this platform, else
 * whose it is (`owner`: on Reveal, the creator's model id). Two sessions of one account must have the same owner.
 */
export type SessionShape = (raw: string) => {
  readonly owner: string;
  readonly member?: string;
  /** The session's own expiry, when it carries one we can read (Reveal: the JWT's `exp`). */
  readonly expiresAt?: Date | null;
  /** The member is read in the token itself, not only declared beside it (ADR 0147 § 4). */
  readonly memberInToken?: boolean;
} | null;

/** One reader per platform whose sessions the extension captures; a platform without one takes no session. */
export type SessionShapes = Partial<Record<Platform, SessionShape>>;

/** An account the extension may sync, as the owner's popup lists it. */
interface SyncableAccount {
  readonly id: PlatformAccountId;
  readonly platform: Platform;
  readonly handle: string;
  readonly creatorName: string;
  readonly sessionState: SessionState;
  readonly sessionUpdatedAt: Date | null;
  /**
   * The platform's id of the model the stored session speaks for (`session_owner`); for an account never synced
   * (`none`), the model the sales register links to it; `null` otherwise.
   */
  readonly modelId: string | null;
}

/** Owner-role enqueue for jobs that start outside any business transaction (the dispatcher). */
export interface AccountJobs {
  enqueuePoll(account: ConnectorAccount, runAt: Date, correlationId: string): Promise<void>;
  enqueueReconcile(account: ConnectorAccount, correlationId: string): Promise<void>;
  /** Its conversations read with the agency key; one already waiting is kept, never stacked. */
  enqueueKeyRead(account: ConnectorAccount, correlationId: string): Promise<void>;
  /** Her vault's sync on the account's queue (fiche vault-sync); a sync already waiting is kept, never stacked. */
  enqueueVaultSync(account: ConnectorAccount, correlationId: string): Promise<void>;
  /** One conversation read by its id (recette du 16/11); the same one already waiting is kept, never stacked. */
  enqueueConversationRead(
    account: ConnectorAccount,
    platformConversationId: string,
    correlationId: string,
  ): Promise<void>;
}

/** `conversations.ingestMessage`, injected by the composition root (connectors README). */
/**
 * `conversations`' hand-off of a conversation the platform no longer lets read whole (grande recette 04/12, L09-07):
 * held for a human, its open drafts dropped, never answered by the agent while it stays so. Idempotent: one already
 * held stays as it is.
 */
export type HandOffUnreadable = (input: {
  creatorId: CreatorId;
  platformAccountId: PlatformAccountId;
  platformConversationId: string;
  platformFanId: string;
  /** `null` when not even his name reads: a fan already known keeps his. */
  fanDisplayName: string | null;
  correlationId: string;
}) => Promise<void>;

export type IngestMessage = (input: {
  creatorId: CreatorId;
  platformAccountId: PlatformAccountId;
  platformConversationId: string;
  platformFanId: string;
  fanDisplayName: string;
  message: ExternalMessage;
  /**
   * A message caught up rather than just received (the account's first poll, or one older than `CATCH_UP_AFTER_HOURS`):
   * stored, never answered nor read by the models on its own. The next fresh message of his starts both (P2-02).
   */
  catchUp: boolean;
  correlationId: string;
}) => Promise<{
  isNew: boolean;
  conversationId?: ConversationId;
  /** Someone may have written in the agent's place where she answers alone: who it was is asked (ADR 0213 § 17). */
  mayStepBack?: true;
}>;

/** A conversation of one of her accounts, as the platform names it. */
export interface PlatformConversationKey {
  readonly creatorId: CreatorId;
  readonly platformAccountId: PlatformAccountId;
  readonly platformConversationId: string;
}

/** A fan of one of her accounts, as the platform names him. */
export interface PlatformFanKey {
  readonly creatorId: CreatorId;
  readonly platformAccountId: PlatformAccountId;
  readonly platformFanId: string;
}

/** What the `fans` module keeps of the team's notes and of where a fan stands on the platform (ADR 0018, avenants du 25/12/2026), injected. */
export interface FanNoteStore {
  /** Kept when changed, for the fans she already knows; returns how many were. */
  keepPlatformNotes(
    account: Pick<PlatformFanKey, 'creatorId' | 'platformAccountId'>,
    notes: readonly { readonly platformFanId: string; readonly note: string }[],
  ): Promise<number>;
  /** Where they stand on the platform (blocked, last seen), for the fans she already knows. */
  keepPresence(
    account: Pick<PlatformFanKey, 'creatorId' | 'platformAccountId'>,
    fans: readonly {
      readonly platformFanId: string;
      readonly blocked: boolean;
      readonly lastOnlineAt: Date | null;
    }[],
  ): Promise<void>;
}

/**
 * The fans' seniority as read once on the platform (« fan repris », 03/12/2026), kept by the `fans` module and injected
 * by the composition root, as `ingest` is.
 */
export interface FanSeniorityStore {
  /** His seniority was never read and he is stored: the platform is asked once per fan, ever. */
  seniorityUnread(key: PlatformFanKey): Promise<boolean>;
  /** Keeps the reading, the first time only. */
  recordSeniority(key: PlatformFanKey, seniority: SeniorityReading): Promise<void>;
}

/** What a job handler logs through; the composition root passes the job's own logger. */
export interface JobLogger {
  info(object: object, message: string): void;
  warn(object: object, message: string): void;
}

/** Seals and opens platform sessions (AES-256-GCM, bound to the account id); `null` when no key is configured. */
export interface SessionVault {
  seal(platformAccountId: PlatformAccountId, session: string): Buffer;
  open(platformAccountId: PlatformAccountId, sealed: Buffer): string;
}
