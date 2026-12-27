import type { Platform, PlatformTrackingLink, PlatformTrackingLinkDay } from '@impera/contracts';

/**
 * The platform's tracking links of a creator account and their days (ADR 0177 § 6), pure: the rows kept of an answer.
 * A link is attributed to a place by the owner, never by its name; nothing here guesses one. Totals only, never a fan.
 */

/** A model linked to a creator account (ADR 0050 § 3), as the daily photo reads it: only those are kept. */
interface AccountOfModel {
  readonly platformAccountId: string;
  readonly creatorId: string;
}

/** A tracking link of a creator account, with its totals since it was made. */
export interface TrackingLinkRow {
  readonly platform: Platform;
  readonly platformAccountId: string;
  readonly creatorId: string;
  readonly platformLinkId: string;
  readonly name: string;
  readonly url: string | null;
  readonly createdAt: Date;
  readonly clicks: number;
  readonly newSubscribers: number;
  readonly paidSubscribers: number;
  /** In euro cents (ADR 0011). */
  readonly revenueInclVat: number;
  /** In euro cents, without VAT nor commission; `null` when the platform did not give it. */
  readonly revenueNet: number | null;
}

/** One day of a tracking link with activity: a quiet day is not written (the platform leaves it out). */
export interface TrackingLinkDayRow {
  readonly platform: Platform;
  readonly platformAccountId: string;
  readonly creatorId: string;
  readonly platformLinkId: string;
  readonly day: string;
  readonly clicks: number;
  readonly newSubscribers: number;
  /** In euro cents (ADR 0011). */
  readonly revenueInclVat: number;
  /** In euro cents, without VAT nor commission; `null` when the platform did not give it. */
  readonly revenueNet: number | null;
}

/** The links of an answer: a model with no link to a creator account is left out, as for the daily photo. */
export function trackingLinkRows(
  platform: Platform,
  links: readonly PlatformTrackingLink[],
  accounts: ReadonlyMap<string, AccountOfModel>,
): TrackingLinkRow[] {
  return links.flatMap((link) => {
    const account = accounts.get(link.platformModelId);
    if (account === undefined) return [];
    return [
      {
        platform,
        platformAccountId: account.platformAccountId,
        creatorId: account.creatorId,
        platformLinkId: link.platformLinkId,
        name: link.name,
        url: link.url,
        createdAt: new Date(link.createdAt),
        clicks: link.clicks,
        newSubscribers: link.newSubscribers,
        paidSubscribers: link.paidSubscribers,
        revenueInclVat: link.revenueInclVat,
        revenueNet: link.revenueNet,
      },
    ];
  });
}

/**
 * The days of an answer, kept only for a link of the same reading: a day always lands under a link already written,
 * and a model with no link to a creator account is left out.
 */
export function trackingLinkDayRows(
  platform: Platform,
  days: readonly PlatformTrackingLinkDay[],
  links: readonly TrackingLinkRow[],
): TrackingLinkDayRow[] {
  const known = new Map(links.map((link) => [link.platformLinkId, link]));
  return days.flatMap((day) => {
    const link = known.get(day.platformLinkId);
    if (link === undefined) return [];
    return [
      {
        platform,
        platformAccountId: link.platformAccountId,
        creatorId: link.creatorId,
        platformLinkId: day.platformLinkId,
        day: day.date,
        clicks: day.clicks,
        newSubscribers: day.newSubscribers,
        revenueInclVat: day.revenueInclVat,
        revenueNet: day.revenueNet,
      },
    ];
  });
}
