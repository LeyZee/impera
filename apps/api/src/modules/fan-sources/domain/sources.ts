import type {
  FanBoost,
  FanBoostBody,
  FanBoostId,
  FanSource,
  FanSourceAnswer,
  FanSourceLink,
  FanSourceRedirect,
  LinkPlacement,
  Platform,
  RedirectLinkId,
  RedirectTrailEnd,
  TrackingLinkPlacement,
} from '@impera/contracts';

import { addDays } from './days';

/**
 * « D'où viennent les fans » (ADR 0206), pure: what her tracking links, the platform's days and the owner's notes say
 * together. Every amount is in euro cents; an amount the platform did not give stays unknown, never 0.
 */

/** A tracking link with its totals since it was made. */
export interface SourceLink {
  readonly platform: Platform;
  readonly platformLinkId: string;
  readonly name: string;
  readonly createdAt: Date;
  readonly placement: TrackingLinkPlacement | null;
  readonly newSubscribers: number;
  readonly revenueInclVat: number;
  readonly revenueNet: number | null;
  readonly readAt: Date;
}

/** A day with activity of a link. */
export interface SourceLinkDay {
  readonly platform: Platform;
  readonly platformLinkId: string;
  readonly day: string;
  readonly clicks: number;
  readonly newSubscribers: number;
  readonly revenueInclVat: number;
  readonly revenueNet: number | null;
}

/** A day of all her new subscribers, wherever they came from. */
export interface SubscriberDay {
  readonly day: string;
  readonly newSubscribers: number;
}

export interface NotedBoost extends FanBoostBody {
  readonly id: FanBoostId;
}

/** A redirect link of hers, where it leads, and the first day it was read. */
export interface RedirectTrail {
  readonly id: RedirectLinkId;
  readonly name: string;
  readonly enabled: boolean;
  readonly leadsTo: RedirectTrailEnd | null;
  /** It sends its visitors through another link of hers: its clicks are not those that reach the end. */
  readonly relays: boolean;
  /** Another link of hers sends it its visitors: they were counted there. */
  readonly fed: boolean;
  readonly placement: LinkPlacement | null;
  readonly firstDay: string | null;
}

/** What a redirect link counted on a day, robots left out. */
export interface RedirectDay {
  readonly id: RedirectLinkId;
  readonly day: string;
  readonly visits: number;
  readonly clicks: number;
}

/** Her redirect links and their days over the span, which starts at `from`. */
export interface Redirects {
  readonly from: string;
  readonly trails: readonly RedirectTrail[];
  readonly days: readonly RedirectDay[];
  readonly hours: readonly RedirectHour[];
}

/** The clicks of a redirect link at an hour of the day (0 to 23), over the span. */
export interface RedirectHour {
  readonly id: RedirectLinkId;
  readonly hour: number;
  readonly clicks: number;
}

export type SourceMinutes = ReadonlyMap<TrackingLinkPlacement, number>;

export const keyOf = (link: { readonly platform: string; readonly platformLinkId: string }): string =>
  `${link.platform}:${link.platformLinkId}`;

export const sum = (values: readonly number[]): number => values.reduce((total, value) => total + value, 0);

export function groupedBy<T, K>(items: readonly T[], keyOfItem: (item: T) => K): Map<K, T[]> {
  const groups = new Map<K, T[]>();
  for (const item of items) {
    const group = groups.get(keyOfItem(item));
    if (group === undefined) groups.set(keyOfItem(item), [item]);
    else group.push(item);
  }
  return groups;
}

/** The net of several lines: unknown as soon as one with an amount has none. A line without an amount has a net of 0. */
export function netOf(
  lines: readonly { readonly revenueInclVat: number; readonly revenueNet: number | null }[],
): number | null {
  let total = 0;
  for (const line of lines) {
    if (line.revenueNet === null && line.revenueInclVat > 0) return null;
    total += line.revenueNet ?? 0;
  }
  return total;
}

export function perFan(net: number | null, fans: number): number | null {
  return net === null || fans === 0 ? null : Math.round(net / fans);
}

export const later = (a: string, b: string): string => (a > b ? a : b);

/** The tracking link a redirect link leads to, by its key. */
export const trackingKeyOf = ({ leadsTo }: RedirectTrail): string | null =>
  leadsTo?.kind === 'tracking_link' ? keyOf(leadsTo.link) : null;

/** Her redirect links as the screen lists them. */
export function redirectLines({ from, trails, days }: Redirects): FanSourceRedirect[] {
  return trails.map(({ id, name, enabled, placement, leadsTo, firstDay }) => ({
    id,
    name,
    enabled,
    placement,
    leadsTo,
    read:
      firstDay === null
        ? null
        : {
            from: later(from, firstDay),
            visits: sum(days.filter((day) => day.id === id).map((day) => day.visits)),
            clicks: sum(days.filter((day) => day.id === id).map((day) => day.clicks)),
          },
  }));
}

/** When they click: the links whose clicks reach the source's tracking links, by hour of the day. */
function clicksByHour(
  links: readonly SourceLink[],
  { trails, hours }: Pick<Redirects, 'trails' | 'hours'>,
): number[] | null {
  const keys = new Set(links.map(keyOf));
  const ids = new Set(
    trails.flatMap((trail) => {
      const key = trackingKeyOf(trail);
      return key !== null && keys.has(key) && !trail.relays && trail.firstDay !== null ? [trail.id] : [];
    }),
  );
  if (ids.size === 0) return null;
  const its = hours.filter((one) => ids.has(one.id));
  return Array.from({ length: 24 }, (_, hour) =>
    sum(its.filter((one) => one.hour === hour).map((one) => one.clicks)),
  );
}

/** Each place that has a link of hers, most fans first. `covered` is how many days of the span were read. */
export function fanSources(
  links: readonly SourceLink[],
  days: readonly SourceLinkDay[],
  minutes: SourceMinutes,
  covered: number,
  redirects: Redirects,
): FanSource[] {
  return [...groupedBy(links, (link) => link.placement)]
    .flatMap(([source, hers]): FanSource[] => {
      if (source === null) return [];
      const keys = new Set(hers.map(keyOf));
      const its = days.filter((day) => keys.has(keyOf(day)));
      const net = netOf(its);
      const noted = minutes.get(source) ?? null;
      const lifeFans = sum(hers.map((link) => link.newSubscribers));
      const lifeNet = netOf(hers);
      return [
        {
          source,
          fans: sum(its.map((day) => day.newSubscribers)),
          clicks: sum(its.map((day) => day.clicks)),
          netMinor: net,
          minutesPerWeek: noted,
          netPerHourMinor:
            net === null || noted === null || covered === 0
              ? null
              : Math.round(net / (((noted / 60) * covered) / 7)),
          life: { fans: lifeFans, netMinor: lifeNet, netPerFanMinor: perFan(lifeNet, lifeFans) },
          clicksByHour: clicksByHour(hers, redirects),
        },
      ];
    })
    .sort((a, b) => b.fans - a.fans || b.life.fans - a.life.fans || a.source.localeCompare(b.source));
}

/**
 * Which source is worth the next hour, or the first thing missing to say it (ADR 0206 § 2). Every source with enough
 * fans must have its hours and its net: naming a winner while one of them is unknown would be a guess.
 */
export function answerOf(
  links: readonly SourceLink[],
  sources: readonly FanSource[],
  minimumFans: number | null,
): FanSourceAnswer {
  if (links.length === 0) return { state: 'no_links' };
  if (sources.length === 0) return { state: 'unplaced' };
  if (sources.length === 1) return { state: 'single' };
  if (minimumFans === null) return { state: 'minimum_missing' };
  const enough = sources.filter((one) => one.fans >= minimumFans);
  if (enough.length < 2) return { state: 'too_early' };
  if (enough.some((one) => one.netMinor === null)) return { state: 'net_missing' };
  const silent = enough.filter((one) => one.minutesPerWeek === null);
  if (silent.length > 0) return { state: 'hours_missing', sources: silent.map((one) => one.source) };
  return {
    state: 'ready',
    ranking: [...enough]
      .sort((a, b) => (b.netPerHourMinor ?? 0) - (a.netPerHourMinor ?? 0))
      .map((one) => one.source),
  };
}

/** Her links as the screen lists them: those without a place first, they ask for one, then the most fans. */
export function linkLines(links: readonly SourceLink[], days: readonly SourceLinkDay[]): FanSourceLink[] {
  const fans = new Map<string, number>();
  for (const day of days) fans.set(keyOf(day), (fans.get(keyOf(day)) ?? 0) + day.newSubscribers);
  return links
    .map((link) => ({
      platform: link.platform,
      platformLinkId: link.platformLinkId,
      name: link.name,
      createdAt: link.createdAt.toISOString(),
      placement: link.placement,
      fans: fans.get(keyOf(link)) ?? 0,
      lifeFans: link.newSubscribers,
    }))
    .sort((a, b) => Number(a.placement !== null) - Number(b.placement !== null) || b.lifeFans - a.lifeFans);
}

/** What a fan of her placed links brought since they were made, on average. */
export function netPerFan(links: readonly SourceLink[]): number | null {
  const placed = links.filter((link) => link.placement !== null);
  return perFan(netOf(placed), sum(placed.map((link) => link.newSubscribers)));
}

/**
 * All her new subscribers over the days, and those no placed link explains. Null when no day was read. A day the
 * platform's own count misses leaves it under the fans of her links: the total is never below them (recette 24/12).
 */
export function totalFans(
  days: readonly SubscriberDay[],
  sources: readonly FanSource[],
): { readonly total: number; readonly unlinked: number } | null {
  if (days.length === 0) return null;
  const linked = sum(sources.map((one) => one.fans));
  const total = Math.max(linked, sum(days.map((day) => day.newSubscribers)));
  return { total, unlinked: total - linked };
}

/** How many same days of the week before a boost it is compared with. */
export const BOOST_WEEKS = 4;

/**
 * Each boost and what its day brought more than usual (ADR 0206 § 6): its fans less the average of the four same days
 * of the week before, leaving out those not read and those boosted too. No result before its day is over.
 */
export function boostResults(
  boosts: readonly NotedBoost[],
  days: readonly SubscriberDay[],
  today: string,
): FanBoost[] {
  const fans = new Map<string, number>();
  for (const day of days) fans.set(day.day, (fans.get(day.day) ?? 0) + day.newSubscribers);
  const boosted = new Set(boosts.map((boost) => boost.day));
  return boosts.map((boost) => {
    const its = boost.day < today ? fans.get(boost.day) : undefined;
    const before = Array.from({ length: BOOST_WEEKS }, (_, week) => addDays(boost.day, -7 * (week + 1)))
      .filter((day) => !boosted.has(day))
      .flatMap((day) => fans.get(day) ?? []);
    if (its === undefined || before.length === 0) return { ...boost, result: null };
    const usual = Math.round(sum(before) / before.length);
    const extra = its - usual;
    return {
      ...boost,
      result: {
        fans: its,
        usualFans: usual,
        weeks: before.length,
        extraFans: extra,
        costPerFanMinor: extra > 0 ? Math.round(boost.paidMinor / extra) : null,
      },
    };
  });
}
