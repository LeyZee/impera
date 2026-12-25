import { calendarDayAt, type CreatorMorning, type NotificationRequest } from '@impera/contracts';

import { readSince } from '../domain/brief';
import { hourAt } from '../domain/clock';
import {
  creatorMorning,
  creatorMorningMessage,
  DISCREET_MORNING,
  morningRange,
  type CreatorMorningFacts,
} from '../domain/creator-morning';
import { creatorRing, isCreatorReady, type CreatorMorningAccount } from '../domain/settings';
import type { CreatorMorningStore } from '../infra/db/creator-store';

import { connectedFeeds, type MorningBriefSources } from './read';

/** What her morning reads of the other modules, each in her own account. */
export interface CreatorMorningSources {
  readonly feeds: MorningBriefSources['feeds'];
  readonly sales: (
    userId: string,
    range: { readonly from: string; readonly to: string },
  ) => Promise<Pick<CreatorMorningFacts, 'since' | 'rows'>>;
  /** Her story of the day is asked, and not done yet. */
  readonly storyWaits: (userId: string, now: Date) => Promise<boolean>;
}

export interface CreatorMorningDeps {
  readonly store: CreatorMorningStore;
  readonly sources: CreatorMorningSources;
  /** The zone the sales' days are counted in, the platforms'. */
  readonly timeZone: string;
}

/** Her morning on yesterday, read now; null without a register, or before her first sale. */
async function morningOf(
  deps: CreatorMorningDeps,
  userId: string,
  now: Date,
): Promise<CreatorMorning | null> {
  const { sources, timeZone } = deps;
  const feeds = await connectedFeeds(sources);
  if (feeds.length === 0) return null;
  const today = calendarDayAt(now, timeZone);
  return creatorMorning({
    today,
    ...readSince(feeds, today, timeZone),
    ...(await sources.sales(userId, morningRange(today))),
  });
}

/** What her clock says, in her zone: her hour is hers. */
const clockOf = (
  account: CreatorMorningAccount,
  now: Date,
): { readonly today: string; readonly hour: number } => ({
  today: calendarDayAt(now, account.timeZone),
  hour: hourAt(now, account.timeZone),
});

/** Her card at `now`; null while there is none to show. */
export async function readCreatorMorning(
  deps: CreatorMorningDeps,
  userId: string,
  now: Date,
): Promise<CreatorMorning | null> {
  const account = await deps.store.account(userId);
  const { today, hour } = clockOf(account, now);
  return isCreatorReady(account, today, hour) ? morningOf(deps, userId, now) : null;
}

export type CreatorMorningRun =
  /** Push is off on this server: the card alone says it. */
  | { readonly kind: 'push_off' }
  | {
      readonly kind: 'rung';
      readonly asked: number;
      /** Nothing to say: no sale, nothing waiting. */
      readonly quiet: number;
      /** Yesterday's sales not all read: the next hour asks again. */
      readonly waiting: number;
      readonly failed: number;
    };

/**
 * `morning_brief.announce_creators`, each hour: her morning to each creator whose hour has come, in her own zone.
 * Replayable: once per account and morning. While yesterday is still being read it waits for the next run, and says so
 * only at the last one. One account that fails leaves the others their morning.
 */
export async function announceCreatorMornings(
  deps: CreatorMorningDeps & {
    readonly notify: ((request: NotificationRequest, at: Date) => Promise<unknown>) | null;
    readonly onFailure: (error: unknown) => void;
  },
  now: Date,
): Promise<CreatorMorningRun> {
  const { store, sources, notify } = deps;
  if (notify === null) return { kind: 'push_off' };
  const run = { asked: 0, quiet: 0, waiting: 0, failed: 0 };
  for (const userId of await store.creatorAccounts()) {
    try {
      const account = await store.account(userId);
      const { today, hour } = clockOf(account, now);
      const ring = creatorRing(account, today, hour);
      if (ring === 'no') continue;
      const morning = await morningOf(deps, userId, now);
      if (morning !== null && !morning.complete && ring !== 'last') {
        run.waiting += 1;
        continue;
      }
      const message =
        morning === null
          ? null
          : creatorMorningMessage(morning, {
              storyWaits: await sources.storyWaits(userId, now),
              now,
              timeZone: account.timeZone,
            });
      if (message === null) {
        run.quiet += 1;
        continue;
      }
      await notify(
        {
          userId,
          reason: 'creator_morning',
          objectKey: `creator_morning:${today}`,
          timeZone: account.timeZone,
          message,
          discreet: DISCREET_MORNING,
        },
        now,
      );
      run.asked += 1;
    } catch (error) {
      run.failed += 1;
      deps.onFailure(error);
    }
  }
  return { kind: 'rung', ...run };
}
