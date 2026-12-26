import type {
  CreatorId,
  Currency,
  NotificationChoices,
  NotificationKinds,
  NotificationInboxItem,
  NotificationPreferences,
  NotificationRequest,
  PushMessage,
  PushSubscriptionInput,
} from '@impera/contracts';

import type { WaitingOnHer } from './creator-moment';
import type { CreatorNotice } from './creator-notices';
import type { DeliveryTiming } from './delivery-timing';
import type { NotificationDecision } from './policy';
import type { TeamNotice } from './team-notices';

/** The server's current VAPID key pair (CR-01): made once, sealed in base, never typed by anyone (ADR 0016). */
export interface ServerKey {
  readonly id: string;
  readonly publicKey: Buffer;
  readonly privateKey: Buffer;
}

export interface ServerKeyStore {
  /** The current key, made and stored at the first call (two processes starting together keep one). */
  current(): Promise<ServerKey>;
}

/** A device of the account, as stored. */
export interface StoredSubscription {
  readonly id: string;
  readonly endpoint: string;
  readonly p256dh: string;
  readonly auth: string;
  readonly serverKeyId: string;
}

export interface SubscriptionStore {
  /** Records the device under the account; a device that was another account's moves to this one. */
  save(userId: string, input: PushSubscriptionInput, serverKeyId: string): Promise<void>;
  /** Forgets one of the account's devices; another account's endpoint is left alone. */
  remove(userId: string, endpoint: string): Promise<void>;
  /** The account's devices made with the current key (an older key's subscription cannot be sent to). */
  listFor(userId: string, serverKeyId: string): Promise<readonly StoredSubscription[]>;
  /** A dead subscription (404, 410 from its push service). */
  drop(userId: string, id: string): Promise<void>;
  touch(userId: string, id: string): Promise<void>;
}

export interface PreferencesStore {
  get(userId: string): Promise<NotificationPreferences | null>;
  put(userId: string, preferences: NotificationPreferences): Promise<void>;
  /** Her sorts on and off (ADR 0150 § 16 ter); a sort with no row is on. */
  kinds(userId: string): Promise<NotificationKinds>;
  putKinds(userId: string, kinds: NotificationKinds): Promise<void>;
}

/** What she chose of her notifications, and her pause while it runs. */
interface AccountChoices extends NotificationChoices {
  readonly pausedUntil: Date | null;
}

/** `notification_choices`, the account's own row; without one, the defaults. */
export interface ChoicesStore {
  get(userId: string): Promise<AccountChoices>;
  put(userId: string, choices: NotificationChoices): Promise<void>;
  pause(userId: string, until: Date | null): Promise<void>;
  /** She read her list: the number on her icon starts again from here. */
  inboxSeen(userId: string, at: Date): Promise<void>;
  /**
   * What she has not read since then, her sales and her morning apart; null for an account that never opened its list
   * from the app: its icon carries no number.
   */
  unread(userId: string): Promise<number | null>;
}

/** `unknown`: no answer in time; the service may have taken it, so it is not sent again (at most once). */
export type DeliveryOutcome = 'sent' | 'gone' | 'retry' | 'refused' | 'unknown';

/** Sends one encrypted message to one device; never throws (a refused connection is `retry`). */
export interface PushSender {
  send(
    subscription: StoredSubscription,
    key: ServerKey,
    message: PushMessage,
    timing: DeliveryTiming,
  ): Promise<DeliveryOutcome>;
}

/** What the rules count, read in the transaction that records the notification. */
interface DeliveryFacts {
  readonly cappedRungToday: number;
  readonly salesInBurstWindow: number;
  readonly saleRungToday: boolean;
}

/** What a notification becomes, with the very words sent: the registry keeps those, never others. */
interface Resolved {
  readonly decision: NotificationDecision;
  readonly message: PushMessage;
}

/**
 * `notification_deliveries`: once per account, reason and object (CR-01), her at-once reasons counting as one (`sameNews`). `record` writes the request and its decision
 * in one transaction, one account at a time, and asks for the recap at the end of the quiet hours when it holds it.
 */
export interface DeliveryRegistry {
  record(
    request: NotificationRequest,
    at: Date,
    localDay: string,
    resolve: (facts: DeliveryFacts) => Resolved,
  ): Promise<Resolved | 'duplicate'>;
  /**
   * Marks the account's notifications held until `at` or before as recapped; how many there were, her sales apart: her
   * morning tells those.
   */
  takeHeld(userId: string, at: Date): Promise<number>;
  /** When « Ton moment » last rang for the account; null when it never did. */
  lastMoment(userId: string): Promise<Date | null>;
  /** What already rang on its own for the account since then (« Tout de suite »), by its key: when. */
  rangAtOnce(userId: string, since: Date): Promise<ReadonlyMap<string, Date>>;
}

/**
 * « Tes notifications » (trou 9 du 21/11): the account's own, newest first, decided at `since` or after. Read under its
 * own RLS (`own_rows`), whether push is on or not: a notification is recorded even with no device to ring.
 */
export interface InboxReader {
  recent(userId: string, since: Date, limit: number): Promise<readonly NotificationInboxItem[]>;
}

/** A fresh sale to tell her (CRM-04 lot d2): her part and its currency, never who sold nor the fan. */
export interface CreatorSale {
  /** The register's line: the object of each account's notification, once per sale. */
  readonly saleId: string;
  readonly creatorMinor: number;
  readonly currency: Currency;
  /** Her creator's zone: her quiet hours and her day. */
  readonly timeZone: string;
  /** Her own accounts (role `creator`, linked to her creator alone); none yet is fine. */
  readonly accounts: readonly string[];
}

export interface CreatorSaleSource {
  /** The `sale_detected` of that id, read by the job's role; null when there is none. */
  saleOf(eventId: string): Promise<CreatorSale | null>;
}

/** All that waits on a creator, read at her moment. */
export interface HerWaiting {
  readonly waiting: Omit<WaitingOnHer, 'questions'>;
  /** When each of them came, and the keys it may have rung under on its own already. */
  readonly came: readonly { readonly at: Date; readonly keys: readonly string[] }[];
}

export interface CreatorNoticeSource {
  /**
   * What cannot wait, of the creators not archived, between `from` and `to`, read by the job's role: contents still
   * asked, orders to answer, paid or cancelled, and every paid cam that may still have to be reminded at `to`. Each with
   * her zone and accounts.
   */
  between(from: Date, to: Date): Promise<readonly CreatorNotice[]>;
  /** What waits on one creator at `at`; `since`: her last notification of a moment, for what is only told once. */
  waitingOn(creatorId: CreatorId, since: Date, at: Date): Promise<HerWaiting>;
}

export interface TeamNoticeSource {
  /** What the team and its creators did between `from` and `to`, read by the job's role, with who is told of each. */
  between(from: Date, to: Date): Promise<readonly TeamNotice[]>;
}
