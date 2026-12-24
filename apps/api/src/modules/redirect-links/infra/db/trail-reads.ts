import {
  LinkPlacementSchema,
  RedirectLinkIdSchema,
  RedirectTrailEndSchema,
  type LinkPlacement,
  type RedirectLinkId,
  type RedirectTrailEnd,
} from '@impera/contracts';
import { eq, schema, sql, type Transaction } from '@impera/db';

const { redirectLinkHours: hours, redirectLinks: links } = schema;

/** A redirect link of hers, where it leads, and the first day its hours were read. */
export interface RedirectTrail {
  readonly id: RedirectLinkId;
  readonly name: string;
  readonly enabled: boolean;
  readonly leadsTo: RedirectTrailEnd | null;
  /** It sends its visitors through another link of hers, whose clicks are the ones that reach the end. */
  readonly relays: boolean;
  /** Another link of hers sends it its visitors. */
  readonly fed: boolean;
  /** Null until the agency says where it is placed. */
  readonly placement: LinkPlacement | null;
  /** In the zone asked for; null while nothing was read. */
  readonly firstDay: string | null;
}

/** What a redirect link counted on a day, robots left out. */
export interface RedirectDay {
  readonly id: RedirectLinkId;
  readonly day: string;
  readonly visits: number;
  readonly clicks: number;
}

/** The clicks of a redirect link at an hour of the day, 0 to 23, over the days asked for. */
export interface RedirectHour {
  readonly id: RedirectLinkId;
  readonly hour: number;
  readonly clicks: number;
}

/** A direct link has no button: its visits are its clicks. */
const clicksOf = sql<number>`case when ${links.direct} then ${hours.pageviews} else ${hours.clicks} end`.as(
  'clicks',
);

/** The hours of the days of the zone, from the first one's midnight to that after the last. */
const within = (
  range: { readonly from: string; readonly to: string },
  timeZone: string,
): ReturnType<typeof sql> =>
  sql`${hours.hour} >= ${range.from}::date::timestamp at time zone ${timeZone} and ${hours.hour} < (${range.to}::date + 1)::timestamp at time zone ${timeZone}`;

/**
 * Where her redirect links lead (ADR 0207 § 7), in the caller's `withTenantMember` of the creator: read under the
 * team's policies, written by the hourly job alone.
 */
export const redirectTrailReads = {
  trails: async (tx: Transaction, timeZone: string): Promise<RedirectTrail[]> => {
    const rows = await tx
      .select({
        id: links.id,
        name: links.name,
        enabled: links.enabled,
        relays: links.relays,
        fed: links.fed,
        placement: links.placement,
        kind: links.leadsTo,
        platform: links.trackingPlatform,
        platformLinkId: links.trackingLinkId,
        firstDay: sql<string | null>`to_char(min(${hours.hour}) at time zone ${timeZone}, 'YYYY-MM-DD')`,
      })
      .from(links)
      .leftJoin(hours, eq(hours.linkId, links.id))
      .groupBy(links.id)
      .orderBy(links.name);
    return rows.map(
      ({ id, name, enabled, relays, fed, placement, kind, platform, platformLinkId, firstDay }) => ({
        id: RedirectLinkIdSchema.parse(id),
        name,
        enabled,
        relays: relays === true,
        fed: fed === true,
        placement: LinkPlacementSchema.nullable().parse(placement),
        leadsTo:
          kind === null
            ? null
            : RedirectTrailEndSchema.parse(
                platform === null ? { kind } : { kind, link: { platform, platformLinkId } },
              ),
        firstDay,
      }),
    );
  },

  /**
   * Their days from `from` to `to` included, each in `timeZone`. A direct link has no button: its visits, robots left
   * out, are its clicks.
   */
  days: async (
    tx: Transaction,
    range: { readonly from: string; readonly to: string },
    timeZone: string,
  ): Promise<RedirectDay[]> => {
    const day = sql<string>`to_char(${hours.hour} at time zone ${timeZone}, 'YYYY-MM-DD')`.as('day');
    const read = tx
      .$with('read')
      .as(
        tx
          .select({ linkId: hours.linkId, visits: hours.pageviews, clicks: clicksOf, day })
          .from(hours)
          .innerJoin(links, eq(links.id, hours.linkId))
          .where(within(range, timeZone)),
      );
    const rows = await tx
      .with(read)
      .select({
        id: read.linkId,
        day: read.day,
        visits: sql<number>`sum(${read.visits})::int`,
        clicks: sql<number>`sum(${read.clicks})::int`,
      })
      .from(read)
      .groupBy(read.linkId, read.day)
      .orderBy(read.day, read.linkId);
    return rows.map((row) => ({ ...row, id: RedirectLinkIdSchema.parse(row.id) }));
  },

  /** Their clicks by hour of the day in `timeZone`, over the days from `from` to `to` included; a quiet hour is absent. */
  hoursOfDay: async (
    tx: Transaction,
    range: { readonly from: string; readonly to: string },
    timeZone: string,
  ): Promise<RedirectHour[]> => {
    const read = tx.$with('read').as(
      tx
        .select({
          linkId: hours.linkId,
          clicks: clicksOf,
          hour: sql<number>`extract(hour from ${hours.hour} at time zone ${timeZone})::int`.as('hour_of_day'),
        })
        .from(hours)
        .innerJoin(links, eq(links.id, hours.linkId))
        .where(within(range, timeZone)),
    );
    const rows = await tx
      .with(read)
      .select({ id: read.linkId, hour: read.hour, clicks: sql<number>`sum(${read.clicks})::int` })
      .from(read)
      .groupBy(read.linkId, read.hour)
      .having(sql`sum(${read.clicks}) > 0`)
      .orderBy(read.hour, read.linkId);
    return rows.map((row) => ({ ...row, id: RedirectLinkIdSchema.parse(row.id) }));
  },
};
