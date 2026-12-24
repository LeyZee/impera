import {
  RedirectLinkIdSchema,
  RedirectTrailEndSchema,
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
  /** In the zone asked for; null while nothing was read. */
  readonly firstDay: string | null;
}

/** The clicks of a redirect link on a day, robots left out. */
export interface RedirectDay {
  readonly id: RedirectLinkId;
  readonly day: string;
  readonly clicks: number;
}

/**
 * Where her redirect links lead (ADR 0206 § 7), in the caller's `withTenantMember` of the creator: read under the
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
        kind: links.leadsTo,
        platform: links.trackingPlatform,
        platformLinkId: links.trackingLinkId,
        firstDay: sql<string | null>`to_char(min(${hours.hour}) at time zone ${timeZone}, 'YYYY-MM-DD')`,
      })
      .from(links)
      .leftJoin(hours, eq(hours.linkId, links.id))
      .groupBy(links.id)
      .orderBy(links.name);
    return rows.map(({ id, name, enabled, relays, kind, platform, platformLinkId, firstDay }) => ({
      id: RedirectLinkIdSchema.parse(id),
      name,
      enabled,
      relays: relays === true,
      leadsTo:
        kind === null
          ? null
          : RedirectTrailEndSchema.parse(
              platform === null ? { kind } : { kind, link: { platform, platformLinkId } },
            ),
      firstDay,
    }));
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
    const read = tx.$with('read').as(
      tx
        .select({
          linkId: hours.linkId,
          clicks: sql<number>`case when ${links.direct} then ${hours.pageviews} else ${hours.clicks} end`.as(
            'clicks',
          ),
          day,
        })
        .from(hours)
        .innerJoin(links, eq(links.id, hours.linkId))
        // The hours of a day of the zone, from its midnight to the next one's.
        .where(
          sql`${hours.hour} >= ${range.from}::date::timestamp at time zone ${timeZone} and ${hours.hour} < (${range.to}::date + 1)::timestamp at time zone ${timeZone}`,
        ),
    );
    const rows = await tx
      .with(read)
      .select({ id: read.linkId, day: read.day, clicks: sql<number>`sum(${read.clicks})::int` })
      .from(read)
      .groupBy(read.linkId, read.day)
      .orderBy(read.day, read.linkId);
    return rows.map((row) => ({ ...row, id: RedirectLinkIdSchema.parse(row.id) }));
  },
};
