import type { CountedScreen, ScreenUsage } from '@impera/contracts';

/** What an account opens (ADR 0201): its own, read and written in its own account only. `today` is `YYYY-MM-DD`. */
export interface ScreenUsageStore {
  /** Counts one opening today. Nothing is written when the account turned the counting off. */
  count(userId: string, screen: CountedScreen, today: string): Promise<void>;
  /** What is kept, after the days too old are deleted. */
  read(userId: string, today: string): Promise<ScreenUsage>;
  setEnabled(userId: string, enabled: boolean): Promise<void>;
  /** Deletes everything counted; the setting stays. */
  clear(userId: string): Promise<void>;
}
