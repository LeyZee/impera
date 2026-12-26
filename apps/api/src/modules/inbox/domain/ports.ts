import type { AiSession, BackupStatus, InboxSnooze, SalesFeedStatus } from '@impera/contracts';

/** The lines an account put aside (ADR 0188 § 4): its own, read and written in its own account only. */
export interface SnoozeStore {
  /** Its lines still aside at `now`. */
  list(userId: string, now: Date): Promise<InboxSnooze[]>;
  /** Puts the line aside until `until`; again moves the time. Lines whose time is past are cleared on the way. */
  put(userId: string, key: string, until: Date, now: Date): Promise<InboxSnooze>;
  /** Back in the list now; a line not aside changes nothing. */
  remove(userId: string, key: string): Promise<void>;
}

/**
 * What « À toi » reads from the other modules (ADR 0188, lot 2), handed over by the composition root: this module stays
 * a leaf. Each read is the one its own screen makes, in the reader's account.
 */
export interface InboxSources {
  /** The nightly export's state (module `backups`). */
  backup(): Promise<BackupStatus>;
  /** Each platform's sales read (module `connectors`). */
  salesFeeds(): Promise<readonly SalesFeedStatus[]>;
  /** Each AI account's platform session (module `connectors`). */
  aiSessions(): Promise<readonly AiSession[]>;
}
