import type { InboxSnooze } from '@impera/contracts';

/** The lines an account put aside (ADR 0188 § 4): its own, read and written in its own account only. */
export interface SnoozeStore {
  /** Its lines still aside at `now`. */
  list(userId: string, now: Date): Promise<InboxSnooze[]>;
  /** Puts the line aside until `until`; again moves the time. Lines whose time is past are cleared on the way. */
  put(userId: string, key: string, until: Date, now: Date): Promise<InboxSnooze>;
  /** Back in the list now; a line not aside changes nothing. */
  remove(userId: string, key: string): Promise<void>;
}
