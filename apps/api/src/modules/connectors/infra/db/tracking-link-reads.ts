import {
  PlatformSchema,
  TrackingLinkPlacementSchema,
  type Platform,
  type TrackingLinkPlacement,
} from '@impera/contracts';
import { and, eq, schema, sql, type Transaction } from '@impera/db';

const { platformTrackingLinkDays: linkDays, platformTrackingLinks: links } = schema;

/** A tracking link with its totals since it was made (ADR 0177 § 6), and where the owner placed it. */
export interface TrackingLinkRead {
  readonly platform: Platform;
  readonly platformLinkId: string;
  readonly name: string;
  readonly createdAt: Date;
  readonly placement: TrackingLinkPlacement | null;
  readonly newSubscribers: number;
  /** In euro cents, VAT included. */
  readonly revenueInclVat: number;
  /** In euro cents; `null` when the platform did not give it. */
  readonly revenueNet: number | null;
  readonly readAt: Date;
}

/** A day with activity of a tracking link: a quiet day is absent. */
export interface TrackingLinkDayRead {
  readonly platform: Platform;
  readonly platformLinkId: string;
  readonly day: string;
  readonly clicks: number;
  readonly newSubscribers: number;
  readonly revenueInclVat: number;
  readonly revenueNet: number | null;
}

/**
 * The tracking links of the creator the caller's transaction is in (`withTenantMember`), read and placed by the owner
 * alone: the policies give and take nothing from anybody else, a manager on her list included (ADR 0177 § 6).
 */
export const trackingLinkReads = {
  links: async (tx: Transaction): Promise<TrackingLinkRead[]> => {
    const rows = await tx
      .select({
        platform: links.platform,
        platformLinkId: links.platformLinkId,
        name: links.name,
        createdAt: links.linkCreatedAt,
        placement: links.placement,
        newSubscribers: links.newSubscribers,
        revenueInclVat: links.revenueInclVat,
        revenueNet: links.revenueNet,
        readAt: links.readAt,
      })
      .from(links)
      .orderBy(links.name, links.platformLinkId);
    return rows.map((row) => ({
      ...row,
      platform: PlatformSchema.parse(row.platform),
      placement: TrackingLinkPlacementSchema.nullable().parse(row.placement),
    }));
  },

  /** Their days from `from` to `to` included, in order. */
  days: async (
    tx: Transaction,
    range: { readonly from: string; readonly to: string },
  ): Promise<TrackingLinkDayRead[]> => {
    const rows = await tx
      .select({
        platform: linkDays.platform,
        platformLinkId: linkDays.platformLinkId,
        day: linkDays.day,
        clicks: linkDays.clicks,
        newSubscribers: linkDays.newSubscribers,
        revenueInclVat: linkDays.revenueInclVat,
        revenueNet: linkDays.revenueNet,
      })
      .from(linkDays)
      .where(sql`${linkDays.day} between ${range.from} and ${range.to}`)
      .orderBy(linkDays.day, linkDays.platformLinkId);
    return rows.map((row) => ({ ...row, platform: PlatformSchema.parse(row.platform) }));
  },

  /** The first day any of them has: before it nothing was read, which is not a quiet day. */
  firstDay: async (tx: Transaction): Promise<string | null> => {
    const [row] = await tx.select({ day: linkDays.day }).from(linkDays).orderBy(linkDays.day).limit(1);
    return row?.day ?? null;
  },

  /** Where the link is, or nowhere; false when she has no such link. */
  place: async (
    tx: Transaction,
    link: { readonly platform: Platform; readonly platformLinkId: string },
    placement: TrackingLinkPlacement | null,
  ): Promise<boolean> => {
    const written = await tx
      .update(links)
      .set({ placement })
      .where(and(eq(links.platform, link.platform), eq(links.platformLinkId, link.platformLinkId)))
      .returning({ id: links.platformLinkId });
    return written.length > 0;
  },
};
