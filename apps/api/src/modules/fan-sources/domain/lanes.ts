import type {
  FanChanges,
  FanDay,
  FanLane,
  FanSourcesRead,
  LinkPlacement,
  TrackingLinkPlacement,
} from '@impera/contracts';

import { addDays } from './days';
import {
  groupedBy,
  keyOf,
  later,
  netOf,
  perFan,
  sum,
  trackingKeyOf,
  type RedirectDay,
  type RedirectTrail,
  type SourceLink,
  type SourceLinkDay,
  type SubscriberDay,
} from './sources';

/**
 * The whole way from a post to the money (ADR 0206 § 8), pure. A visitor is counted once: her visits at the first link
 * of hers, her clicks at the last one. Nothing is split: what cannot be told apart stays one lane.
 */

/** The network a place belongs to, among the sources the owner compares. */
const SOURCE_OF: Readonly<Record<LinkPlacement, TrackingLinkPlacement>> = {
  bio: 'instagram',
  story_highlight: 'instagram',
  story_daily: 'instagram',
  x: 'x',
  threads: 'other',
  tiktok: 'tiktok',
  telegram_channel: 'telegram',
  other_network: 'other',
};

/** A link opens a lane unless another of hers sends it its visitors. A link without a place opens none. */
const opens = (trail: RedirectTrail): boolean => !trail.fed && trail.placement !== null;

/** Whoever clicks in her channel came to it from another of her pages, or long ago: she visits none for the first time. */
const enters = (trail: RedirectTrail): boolean => opens(trail) && trail.placement !== 'telegram_channel';

const placesOf = (trails: readonly RedirectTrail[]): LinkPlacement[] =>
  [...new Set(trails.flatMap(({ placement, fed }) => (placement === null || fed ? [] : [placement])))].sort();

/**
 * Her tracking links, each one the owner did not place taking the network of the redirect links that lead to it, when
 * they agree: nothing to note by hand where the way says it.
 */
export function placedLinks(links: readonly SourceLink[], trails: readonly RedirectTrail[]): SourceLink[] {
  return links.map((link) => {
    if (link.placement !== null) return link;
    const its = trails.filter((trail) => trackingKeyOf(trail) === keyOf(link));
    const [only, ...others] = new Set(placesOf(its).map((place) => SOURCE_OF[place]));
    return only === undefined || others.length > 0 ? link : { ...link, placement: only };
  });
}

export interface LaneFacts {
  readonly from: string;
  readonly links: readonly SourceLink[];
  readonly linkDays: readonly SourceLinkDay[];
  readonly trails: readonly RedirectTrail[];
  readonly redirectDays: readonly RedirectDay[];
}

/** The first day of the span every link of `trails` was read; null without a link, or while one is not read. */
function readFrom(from: string, trails: readonly RedirectTrail[]): string | null {
  let start = from;
  for (const { firstDay } of trails) {
    if (firstDay === null) return null;
    start = later(start, firstDay);
  }
  return trails.length === 0 ? null : start;
}

function tunnelOf(
  trails: readonly RedirectTrail[],
  { from, redirectDays }: LaneFacts,
): Pick<FanLane, 'readFrom' | 'visits' | 'clicks'> {
  const start = readFrom(from, trails);
  if (start === null) return { readFrom: null, visits: null, clicks: null };
  const days = redirectDays.filter((day) => day.day >= start);
  const first = new Set(trails.filter(opens).map((trail) => trail.id));
  const last = new Set(trails.filter((trail) => !trail.relays).map((trail) => trail.id));
  return {
    readFrom: start,
    visits: sum(days.filter((day) => first.has(day.id)).map((day) => day.visits)),
    clicks: sum(days.filter((day) => last.has(day.id)).map((day) => day.clicks)),
  };
}

/** The lanes of the span; those that end at the platform first, most fans first, then the most visits. */
export function fanLanes(facts: LaneFacts): FanLane[] {
  const { links, linkDays, trails } = facts;
  const leading = groupedBy(
    trails.filter((trail) => trackingKeyOf(trail) !== null),
    trackingKeyOf,
  );
  const reached = links.flatMap((link) =>
    link.placement === null ? [] : [{ link, source: link.placement, trails: leading.get(keyOf(link)) ?? [] }],
  );
  const platform = [
    ...groupedBy(reached, (one) => `${one.source}:${placesOf(one.trails).join('+')}`).values(),
  ].flatMap((group): FanLane[] => {
    const [first] = group;
    if (first === undefined) return [];
    const keys = new Set(group.map((one) => keyOf(one.link)));
    const days = linkDays.filter((day) => keys.has(keyOf(day)));
    // One tracking link without a redirect link before it: a part of the visits would pass for the whole.
    const whole = group.every((one) => one.trails.length > 0);
    const tunnel = tunnelOf(whole ? group.flatMap((one) => one.trails) : [], facts);
    const start = tunnel.readFrom;
    const since = start === null ? null : days.filter((day) => day.day >= start);
    const hers = group.map((one) => one.link);
    return [
      {
        end: 'platform',
        places: placesOf(first.trails),
        source: first.source,
        ...tunnel,
        arrived: sum(days.map((day) => day.clicks)),
        arrivedSinceRead: since === null ? null : sum(since.map((day) => day.clicks)),
        fans: sum(days.map((day) => day.newSubscribers)),
        fansSinceRead: since === null ? null : sum(since.map((day) => day.newSubscribers)),
        netMinor: netOf(days),
        netPerFanMinor: perFan(netOf(hers), sum(hers.map((link) => link.newSubscribers))),
      },
    ];
  });
  // Elsewhere, by where it starts: a link that is fed is part of the lane that feeds it.
  const elsewhere = trails.flatMap((trail) => {
    const end = trail.leadsTo?.kind;
    if (end === undefined || end === 'tracking_link' || trail.placement === null || trail.fed) return [];
    return [{ end, place: trail.placement, trail }];
  });
  const lost = [...groupedBy(elsewhere, (one) => `${one.end}:${one.place}`).values()].flatMap(
    (group): FanLane[] => {
      const [first] = group;
      if (first === undefined) return [];
      return [
        {
          end: first.end,
          places: [first.place],
          source: null,
          ...tunnelOf(
            // Where it starts is where its clicks are read too: the link it feeds may be fed by others.
            group.map((one) => ({ ...one.trail, relays: false })),
            facts,
          ),
          arrived: null,
          arrivedSinceRead: null,
          fans: null,
          fansSinceRead: null,
          netMinor: null,
          netPerFanMinor: null,
        },
      ];
    },
  );
  return [
    ...platform.sort((a, b) => (b.fans ?? 0) - (a.fans ?? 0) || (b.visits ?? 0) - (a.visits ?? 0)),
    ...lost.sort((a, b) => (b.visits ?? 0) - (a.visits ?? 0)),
  ];
}

/** Every day of the span, a quiet one included: her sources' fans and net, and the visits by place. */
export function fanDays(
  span: Pick<FanSourcesRead['span'], 'from' | 'covered'>,
  facts: Omit<LaneFacts, 'from'> & { readonly subscribers: readonly SubscriberDay[] },
): FanDay[] {
  const sourceOf = new Map(facts.links.map((link) => [keyOf(link), link.placement]));
  const placeOf = new Map(facts.trails.filter(enters).map((trail) => [trail.id, trail.placement]));
  const linkDays = groupedBy(facts.linkDays, (day) => day.day);
  const visitDays = groupedBy(facts.redirectDays, (day) => day.day);
  const subscribers = groupedBy(facts.subscribers, (day) => day.day);
  return Array.from({ length: span.covered }, (_, i) => {
    const day = addDays(span.from, i);
    const all = subscribers.get(day);
    return {
      day,
      fans: all === undefined ? null : sum(all.map((one) => one.newSubscribers)),
      sources: [...groupedBy(linkDays.get(day) ?? [], (one) => sourceOf.get(keyOf(one)) ?? null)].flatMap(
        ([source, its]) =>
          source === null
            ? []
            : [{ source, fans: sum(its.map((one) => one.newSubscribers)), netMinor: netOf(its) }],
      ),
      visits: [...groupedBy(visitDays.get(day) ?? [], (one) => placeOf.get(one.id) ?? null)].flatMap(
        ([place, its]) => (place === null ? [] : [{ place, visits: sum(its.map((one) => one.visits)) }]),
      ),
    };
  });
}

/** The days the changes compare: the whole days of the span, and as many before them. Null without a whole span. */
export function comparedDays(
  span: FanSourcesRead['span'],
): { readonly before: string; readonly from: string; readonly until: string } | null {
  const whole = span.covered - 1;
  if (span.covered < span.days) return null;
  return { before: addDays(span.from, -whole), from: span.from, until: span.to };
}

const percent = (now: number | null, before: number | null): number | null =>
  now === null || before === null || before === 0 ? null : Math.round(((now - before) / before) * 100);

/** The span against the days before it, today left out of both: a day under way would read as a fall. */
export function fanChanges(
  span: FanSourcesRead['span'],
  facts: Omit<LaneFacts, 'from'> & {
    readonly subscribers: readonly SubscriberDay[];
    readonly firstLinkDay: string | null;
  },
): FanChanges {
  const compared = comparedDays(span);
  if (compared === null) return { visits: null, arrived: null, fans: null, net: null };
  const { before, from, until } = compared;
  const now = ({ day }: { readonly day: string }): boolean => day >= from && day < until;
  const past = ({ day }: { readonly day: string }): boolean => day >= before && day < from;
  const placed = new Set(facts.links.filter((link) => link.placement !== null).map(keyOf));
  const its = facts.linkDays.filter((day) => placed.has(keyOf(day)));
  const linksRead = facts.firstLinkDay !== null && facts.firstLinkDay <= before;
  const first = facts.trails.filter(enters);
  const ids = new Set(first.map((trail) => trail.id));
  const visits = facts.redirectDays.filter((day) => ids.has(day.id));
  const visitsRead =
    first.length > 0 && first.every(({ firstDay }) => firstDay !== null && firstDay <= before);
  const subscribed = facts.subscribers.filter(past);
  return {
    visits: visitsRead
      ? percent(
          sum(visits.filter(now).map((day) => day.visits)),
          sum(visits.filter(past).map((day) => day.visits)),
        )
      : null,
    arrived: linksRead
      ? percent(sum(its.filter(now).map((day) => day.clicks)), sum(its.filter(past).map((day) => day.clicks)))
      : null,
    // A day the platform did not give is missing, not quiet.
    fans:
      new Set(subscribed.map((day) => day.day)).size === span.covered - 1
        ? percent(
            sum(facts.subscribers.filter(now).map((day) => day.newSubscribers)),
            sum(subscribed.map((day) => day.newSubscribers)),
          )
        : null,
    net: linksRead ? percent(netOf(its.filter(now)), netOf(its.filter(past))) : null,
  };
}
