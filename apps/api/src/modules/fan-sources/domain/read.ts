import type { FanSourceSettings, FanSourceSpan, FanSourcesRead } from '@impera/contracts';

import { addDays, daysBetween } from './days';
import { comparedDays, fanChanges, fanDays, fanLanes, placedLinks } from './lanes';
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
  type RedirectHour,
  type RedirectTrail,
  type SourceLink,
  type SourceLinkDay,
  type SourceMinutes,
  type SubscriberDay,
} from './sources';

/** What a platform gives for the fans she brings over `days` (ADR 0206 § 5), plugged: the rule is the platform's. */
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

/** The span and the days before it that it is compared with. */
export function comparedRange(span: FanSourcesRead['span']): DayRange {
  return { from: comparedDays(span)?.before ?? span.from, to: span.to };
}

/** The days to read for the subscribers: the span, the days before it, and the weeks before each boost. */
export function subscriberRange(span: FanSourcesRead['span'], boosts: readonly NotedBoost[]): DayRange {
  const { from, to } = comparedRange(span);
  const first = boosts.map((boost) => addDays(boost.day, -7 * BOOST_WEEKS)).sort()[0];
  return { from: first !== undefined && first < from ? first : from, to };
}

/** What was read, over any days wide enough: each part keeps its own. */
export interface FanSourceFacts {
  readonly span: FanSourcesRead['span'];
  readonly links: readonly SourceLink[];
  readonly linkDays: readonly SourceLinkDay[];
  readonly subscribers: readonly SubscriberDay[];
  readonly trails: readonly RedirectTrail[];
  readonly redirectDays: readonly RedirectDay[];
  /** Of the span only. */
  readonly redirectHours: readonly RedirectHour[];
  /** Null when she has no Telegram channel. */
  readonly channelArrivals: readonly NonNullable<FanSourcesRead['channelArrivals']>[number][] | null;
  readonly firstLinkDay: string | null;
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

/** The whole screen (ADR 0206). */
export function fanSourcesRead(facts: FanSourceFacts): FanSourcesRead {
  const { span, settings, trails } = facts;
  const links = placedLinks(facts.links, trails);
  const inSpan = ({ day }: { readonly day: string }): boolean => day >= span.from && day <= span.to;
  const days = facts.linkDays.filter(inSpan);
  const redirectDays = facts.redirectDays.filter(inSpan);
  const subscribers = facts.subscribers.filter(inSpan);
  const redirects = { from: span.from, trails, days: redirectDays, hours: facts.redirectHours };
  const sources = fanSources(links, days, facts.minutes, span.covered, redirects);
  const all = totalFans(subscribers, sources);
  const oldest = links.map((link) => link.readAt.toISOString()).sort()[0];
  return {
    span,
    readAt: oldest ?? null,
    answer: answerOf(links, sources, settings.minimumFans),
    sources,
    lanes: fanLanes({ from: span.from, links, linkDays: days, trails, redirectDays }),
    days: fanDays(span, { links, linkDays: days, trails, redirectDays, subscribers }),
    channelArrivals: facts.channelArrivals === null ? null : [...facts.channelArrivals],
    changes: fanChanges(span, { ...facts, links }),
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
