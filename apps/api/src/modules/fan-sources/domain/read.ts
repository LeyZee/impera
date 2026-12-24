import type { FanSourceSettings, FanSourceSpan, FanSourcesRead } from '@impera/contracts';

import { addDays, daysBetween } from './days';
import {
  answerOf,
  BOOST_WEEKS,
  boostResults,
  fanSources,
  linkLines,
  netPerFan,
  redirectLines,
  totalFans,
  type NotedBoost,
  type RedirectDay,
  type RedirectTrail,
  type SourceLink,
  type SourceLinkDay,
  type SourceMinutes,
  type SubscriberDay,
} from './sources';

/** What a platform gives for the fans she brings over `days` (ADR 0207 § 5), plugged: the rule is the platform's. */
export interface VisibilityOf {
  readonly days: number;
  readonly bonus: (fans: number) => Omit<NonNullable<FanSourcesRead['visibility']>, 'fans'> | null;
}

export interface DayRange {
  readonly from: string;
  readonly to: string;
}

export interface SpanAsked {
  readonly days: FanSourceSpan;
  readonly today: string;
}

/** The span asked for, cut to the first day her links were read: a day before it is unknown, not quiet. */
export function spanOf(asked: SpanAsked, firstLinkDay: string | null): FanSourcesRead['span'] {
  const start = addDays(asked.today, 1 - asked.days);
  const from = firstLinkDay !== null && firstLinkDay > start ? firstLinkDay : start;
  return { days: asked.days, from, to: asked.today, covered: daysBetween(from, asked.today) };
}

/** The days to read for the subscribers: the span, and the weeks before each boost. */
export function subscriberRange(span: DayRange, boosts: readonly NotedBoost[]): DayRange {
  const first = boosts.map((boost) => addDays(boost.day, -7 * BOOST_WEEKS)).sort()[0];
  return { from: first !== undefined && first < span.from ? first : span.from, to: span.to };
}

/** What was read, over any days wide enough: each part keeps its own. */
export interface FanSourceFacts {
  readonly span: FanSourcesRead['span'];
  readonly links: readonly SourceLink[];
  readonly linkDays: readonly SourceLinkDay[];
  readonly subscribers: readonly SubscriberDay[];
  readonly trails: readonly RedirectTrail[];
  /** Of the span only. */
  readonly redirectDays: readonly RedirectDay[];
  readonly minutes: SourceMinutes;
  readonly boosts: readonly NotedBoost[];
  readonly settings: FanSourceSettings;
  readonly visibility: VisibilityOf | null;
}

function visibilityOf(facts: FanSourceFacts): FanSourcesRead['visibility'] {
  const { visibility, links, linkDays, span } = facts;
  if (visibility === null || links.length === 0) return null;
  const from = addDays(span.to, 1 - visibility.days);
  const fans = linkDays.reduce((total, day) => (day.day >= from ? total + day.newSubscribers : total), 0);
  const bonus = visibility.bonus(fans);
  return bonus === null ? null : { fans, ...bonus };
}

/** The whole screen (ADR 0207). */
export function fanSourcesRead(facts: FanSourceFacts): FanSourcesRead {
  const { span, links, settings } = facts;
  const inSpan = ({ day }: { readonly day: string }): boolean => day >= span.from && day <= span.to;
  const days = facts.linkDays.filter(inSpan);
  const redirects = { from: span.from, trails: facts.trails, days: facts.redirectDays };
  const sources = fanSources(links, days, facts.minutes, span.covered, redirects);
  const all = totalFans(facts.subscribers.filter(inSpan), sources);
  const oldest = links.map((link) => link.readAt.toISOString()).sort()[0];
  return {
    span,
    readAt: oldest ?? null,
    answer: answerOf(links, sources, settings.minimumFans),
    sources,
    totalFans: all?.total ?? null,
    unlinkedFans: all?.unlinked ?? null,
    links: linkLines(links, days),
    redirects: redirectLines(redirects),
    netPerFanMinor: netPerFan(links),
    visibility: visibilityOf(facts),
    boosts: boostResults(facts.boosts, facts.subscribers, span.to),
    settings,
  };
}
