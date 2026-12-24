import {
  calendarDayAt,
  MORNING_BRIEF_DAYS_BEFORE,
  type AgencyInsights,
  type LyahRange,
  type MorningBrief,
  type MorningBriefCreator,
  type SalesFeedStatus,
} from '@impera/contracts';

import { monthEnd, shiftDay } from './clock';

/** The weeks back the average of a day of the week is read on. */
export const USUAL_WEEKS = 4;

export type FeedReading = Pick<SalesFeedStatus, 'state' | 'lastReadAt'>;

/** What the Dashboard's own reads give, each for its days. */
export interface MorningFacts {
  /** Today, in the sales' time zone. */
  readonly today: string;
  readonly timeZone: string;
  /** The registers connected, one at least. */
  readonly feeds: readonly FeedReading[];
  /** From the same day of the week `USUAL_WEEKS` weeks before yesterday, to today. */
  readonly recent: Pick<AgencyInsights, 'creators' | 'days' | 'registerSince'>;
  /** Yesterday alone. */
  readonly yesterday: Pick<AgencyInsights, 'totals' | 'byCreator'>;
  /** Today's calendar month. */
  readonly month: Pick<AgencyInsights, 'days' | 'objectives'>;
  /** The agent beside the team, yesterday then since midnight. */
  readonly agentYesterday: Pick<LyahRange, 'creators'>;
  readonly agentSince: Pick<LyahRange, 'creators'>;
}

type Day = AgencyInsights['days'][number];

const EURO = 100;
const DAY_MS = 86_400_000;

/** The register read the longest ago, and whether every one was read since midnight: every sale of yesterday is there. */
export function readSince(
  feeds: readonly FeedReading[],
  today: string,
  timeZone: string,
): { readonly complete: boolean; readonly lastReadAt: string | null } {
  const never = feeds.some((feed) => feed.lastReadAt === null);
  const oldest = feeds
    .flatMap((feed) => (feed.lastReadAt === null ? [] : [feed.lastReadAt]))
    .toSorted((a, b) => Date.parse(a) - Date.parse(b))[0];
  const lastReadAt = never ? null : (oldest ?? null);
  return {
    complete: lastReadAt !== null && calendarDayAt(new Date(lastReadAt), timeZone) >= today,
    lastReadAt,
  };
}

const readingOf = (
  feeds: readonly FeedReading[],
  today: string,
  timeZone: string,
): MorningBrief['reading'] => ({
  ...readSince(feeds, today, timeZone),
  stopped: feeds.some((feed) => feed.state === 'needs_reconnect'),
});

/** The same day of the week, over the weeks the register holds: a Sunday says nothing of a Saturday. */
function usualOf(
  days: readonly Day[],
  yesterday: string,
  registerSince: string | null,
): MorningBrief['usual'] {
  if (registerSince === null) return null;
  const wanted = Array.from({ length: USUAL_WEEKS }, (_, i) => shiftDay(yesterday, -7 * (i + 1)));
  const read = days.filter((one) => wanted.includes(one.day) && one.day >= registerSince);
  if (read.length === 0) return null;
  const sum = read.reduce((total, one) => total + one.revenueMinor, 0);
  return { averageMinor: Math.round(sum / read.length), weeks: read.length };
}

/** What each day left, today counted, must bring for the month's objective, from the month at the end of yesterday. */
function paceOf({ days, objectives }: MorningFacts['month'], today: string): MorningBrief['pace'] {
  if (objectives?.objectiveMinor == null) return null;
  // As the Dashboard's gauge: only the creators with an objective count towards it.
  const counted = new Set(
    objectives.creators.filter((one) => one.objectiveMinor !== null).map((one) => one.creatorId),
  );
  const soFar = days
    .filter((one) => one.day < today)
    .flatMap((one) => one.byCreator)
    .reduce((sum, one) => sum + (counted.has(one.creatorId) ? one.revenueMinor : 0), 0);
  const left = Math.max(0, objectives.objectiveMinor - soFar);
  const daysLeft = (Date.parse(monthEnd(today)) - Date.parse(today)) / DAY_MS + 1;
  return { month: objectives.month, perDayMinor: Math.ceil(left / daysLeft / EURO) * EURO };
}

function sinceOf(
  days: readonly Day[],
  today: string,
  agent: MorningFacts['agentSince'],
): MorningBrief['since'] {
  const revenueMinor = days.find((one) => one.day === today)?.revenueMinor ?? 0;
  const active = agent.creators.filter((one) => one.ai.conversations > 0 || one.ai.sales > 0);
  if (revenueMinor === 0 && active.length === 0) return null;
  return {
    revenueMinor,
    agent: {
      conversations: active.reduce((sum, one) => sum + one.ai.conversations, 0),
      sales: active.reduce((sum, one) => sum + one.ai.sales, 0),
      creatorIds: active.map((one) => one.creatorId),
    },
  };
}

/**
 * The brief of the day before `today` (ADR 0202), from the figures the Dashboard reads, so that both always agree.
 * While yesterday is not read to its end nobody is flagged, and neither the average nor the objective is said: they
 * would judge a figure that still grows.
 */
export function morningBrief(facts: MorningFacts, silentFromDays: number | null): MorningBrief {
  const { today, timeZone, recent, yesterday } = facts;
  const day = shiftDay(today, -1);
  const reading = readingOf(facts.feeds, today, timeZone);
  const shown = recent.days.filter((one) => one.day <= day).slice(-(MORNING_BRIEF_DAYS_BEFORE + 1));
  const creators = recent.creators.map((creator): MorningBriefCreator => {
    const days = shown.map((one) => ({
      day: one.day,
      revenueMinor: one.byCreator.find((her) => her.creatorId === creator.creatorId)?.revenueMinor ?? 0,
    }));
    const hers = yesterday.byCreator.find((one) => one.creatorId === creator.creatorId);
    const sales = hers?.sales ?? 0;
    const soldDays = days.filter((one) => one.day < day && one.revenueMinor > 0).length;
    return {
      ...creator,
      revenueMinor: hers?.revenueMinor ?? 0,
      sales,
      agentSales:
        facts.agentYesterday.creators.find((one) => one.creatorId === creator.creatorId)?.ai.sales ?? 0,
      days,
      silent: reading.complete && silentFromDays !== null && sales === 0 && soldDays >= silentFromDays,
    };
  });
  return {
    day,
    timeZone,
    reading,
    totalMinor: yesterday.totals.current.revenueMinor,
    usual: reading.complete ? usualOf(recent.days, day, recent.registerSince) : null,
    pace: reading.complete ? paceOf(facts.month, today) : null,
    creators: creators.toSorted(
      (a, b) =>
        Number(b.silent) - Number(a.silent) ||
        b.revenueMinor - a.revenueMinor ||
        a.name.localeCompare(b.name, 'fr'),
    ),
    // With the reading stopped or late, « since midnight » would say zero for want of having read.
    since: reading.complete ? sinceOf(recent.days, today, facts.agentSince) : null,
  };
}
