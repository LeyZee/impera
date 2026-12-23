import { calendarDayAt, type PushMessage } from '@impera/contracts';

import { MORNING_BRIEF_MESSAGE, morningBriefKey } from '../domain/announce';
import { hourAt } from '../domain/clock';
import { isRinging } from '../domain/settings';
import type { MorningBriefStore } from '../infra/db/store';

import { connectedFeeds, type MorningBriefSources } from './read';

/** Tells the owners `to` keeps, each once per `objectKey`; returns how many were asked. */
export type AnnounceBrief = (
  notice: {
    readonly objectKey: string;
    readonly message: PushMessage;
    readonly to: (userId: string) => Promise<boolean>;
  },
  at: Date,
) => Promise<number>;

export type MorningBriefRun =
  /** Push is off on this server: the card alone says it. */
  | { readonly kind: 'push_off' }
  | { readonly kind: 'no_register' }
  | { readonly kind: 'rung'; readonly asked: number };

/**
 * `morning_brief.announce`, each hour (ADR 0202 § 1): « Ton point du matin est prêt » to each owner who turned it on
 * and whose hour has come. Replayable: once per account and morning. Late sales never hold it: the card says so.
 */
export async function announceMorningBrief(
  deps: {
    readonly store: MorningBriefStore;
    readonly sources: MorningBriefSources;
    readonly timeZone: string;
    readonly announce: AnnounceBrief | null;
  },
  now: Date,
): Promise<MorningBriefRun> {
  if (deps.announce === null) return { kind: 'push_off' };
  if ((await connectedFeeds(deps.sources)).length === 0) return { kind: 'no_register' };
  const today = calendarDayAt(now, deps.timeZone);
  const hour = hourAt(now, deps.timeZone);
  const asked = await deps.announce(
    {
      objectKey: morningBriefKey(today),
      message: MORNING_BRIEF_MESSAGE,
      to: async (userId) => isRinging(await deps.store.account(userId), today, hour),
    },
    now,
  );
  return { kind: 'rung', asked };
}
