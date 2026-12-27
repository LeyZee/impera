import type { Transaction } from '@impera/db';

import { anyPerfectDay, bestStreakOf, streakRunOf, type StreakPause } from '../../domain/streak';

import { herDayRecords, zoneOf } from './agenda-store';

/** What the creator's game reads of her agenda (ADR 0107 § 1 and § 3): her day streak, its best, a perfect day. */
export interface CreatorDaysForGame {
  /** Her today, in her zone. */
  readonly today: string;
  readonly current: number;
  readonly best: number;
  /** The last milestone her streak reached, the next one, and the missed day it was forgiven. */
  readonly milestone: number | null;
  readonly next: number | null;
  readonly pause: StreakPause | null;
  readonly perfectDay: boolean;
}

/**
 * Her days as the game counts them, in the game's own job or read: the module owns her agenda, the game gets this
 * function through the module's `index.ts`, never the tables. On the admin connection, bounded to her creator; nothing
 * is written.
 */
export async function creatorDaysForGameUnscoped(
  tx: Transaction,
  creatorId: string,
  now: Date,
): Promise<CreatorDaysForGame> {
  const zone = await zoneOf(tx, creatorId);
  const { today, records } = await herDayRecords(tx, zone, now, creatorId);
  const { streak, pause } = streakRunOf(records, today);
  return {
    today,
    current: streak.days,
    milestone: streak.milestone,
    next: streak.next,
    pause,
    best: bestStreakOf(records, today),
    perfectDay: anyPerfectDay(records),
  };
}
