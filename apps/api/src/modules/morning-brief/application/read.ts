import {
  calendarDayAt,
  UserIdSchema,
  type AgencyInsights,
  type AgencySpanQuery,
  type LyahRange,
  type MorningBrief,
  type UserId,
} from '@impera/contracts';

import { morningBrief, USUAL_WEEKS, type FeedReading } from '../domain/brief';
import { dayStart, hourAt, shiftDay } from '../domain/clock';
import { isReady, type MorningBriefAccount } from '../domain/settings';

/**
 * What the brief reads of the other modules, wired by the composition root through their `index.ts`: each answers
 * `null` to anyone but the owner, and the brief never reads a table of theirs.
 */
export interface MorningBriefSources {
  readonly feeds: () => Promise<readonly FeedReading[]>;
  readonly insights: (userId: UserId, asked: AgencySpanQuery) => Promise<AgencyInsights | null>;
  readonly agent: (
    userId: UserId,
    window: { readonly from: Date; readonly to: Date },
  ) => Promise<LyahRange | null>;
}

/** The registers that read, or did: without one there is no brief to give. */
export async function connectedFeeds(
  sources: Pick<MorningBriefSources, 'feeds'>,
): Promise<readonly FeedReading[]> {
  return (await sources.feeds()).filter((feed) => feed.state !== 'not_connected');
}

/** The brief waiting for this owner at `now`; null while there is none to show (nothing else is then read). */
export async function readMorningBrief(
  deps: { readonly sources: MorningBriefSources; readonly timeZone: string },
  account: MorningBriefAccount,
  accountId: string,
  now: Date,
): Promise<MorningBrief | null> {
  const { sources, timeZone } = deps;
  const today = calendarDayAt(now, timeZone);
  if (!isReady(account, today, hourAt(now, timeZone))) return null;
  const feeds = await connectedFeeds(sources);
  if (feeds.length === 0) return null;
  const userId = UserIdSchema.parse(accountId);
  const day = shiftDay(today, -1);
  const midnight = dayStart(today, timeZone);
  // One after the other: each holds one connection of the small server's pool per creator.
  const recent = await sources.insights(userId, {
    kind: 'custom',
    from: shiftDay(day, -7 * USUAL_WEEKS),
    to: today,
  });
  const yesterday = await sources.insights(userId, { kind: 'calendar', unit: 'day', at: day });
  const month = await sources.insights(userId, { kind: 'calendar', unit: 'month', at: today });
  const agentYesterday = await sources.agent(userId, { from: dayStart(day, timeZone), to: midnight });
  const agentSince = await sources.agent(userId, { from: midnight, to: now });
  if (
    recent === null ||
    yesterday === null ||
    month === null ||
    agentYesterday === null ||
    agentSince === null ||
    recent.creators.length === 0
  )
    return null;
  return morningBrief(
    { today, timeZone, feeds, recent, yesterday, month, agentYesterday, agentSince },
    account.settings.silentFromDays,
  );
}
