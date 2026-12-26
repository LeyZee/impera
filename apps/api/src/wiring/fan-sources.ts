import {
  dailyStatsOf,
  salesFeedTimeZone,
  trackingLinkReads,
  visibilityBonus,
  visibilityDays,
} from '../modules/connectors';
import { createFanSourcesModule, type FanSourcesModule } from '../modules/fan-sources';
import { redirectTrailReads } from '../modules/redirect-links';
import type { TelegramModule } from '../modules/telegram';

import type { Routes, Shared } from './shared';

/** The one platform whose tracking links are read (ADR 0177 § 6). */
const PLATFORM = 'reveal';

/** « D'où viennent les fans » (ADR 0206): her tracking links and days, read through `connectors`, and her redirect links, under their policies. */
export function wireFanSources(
  shared: Shared,
  telegram: Pick<TelegramModule, 'channelArrivals'> | null,
): {
  readonly module: FanSourcesModule;
  readonly routes: readonly Routes[];
} {
  const days = visibilityDays(PLATFORM);
  const timeZone = salesFeedTimeZone(PLATFORM) ?? 'Europe/Paris';
  const module = createFanSourcesModule({
    db: shared.db,
    requireRole: shared.requireRole,
    timeZone,
    channelArrivals: async (creatorId, { from, to }) =>
      (await telegram?.channelArrivals(creatorId, { from, to, timeZone })) ?? null,
    visibility: days === null ? null : { days, bonus: (fans) => visibilityBonus(PLATFORM, fans) },
    reads: {
      links: trackingLinkReads.links,
      linkDays: trackingLinkReads.days,
      firstLinkDay: trackingLinkReads.firstDay,
      place: trackingLinkReads.place,
      subscriberDays: dailyStatsOf,
      trails: (tx) => redirectTrailReads.trails(tx, timeZone),
      redirectDays: (tx, range) => redirectTrailReads.days(tx, range, timeZone),
      redirectHours: (tx, range) => redirectTrailReads.hoursOfDay(tx, range, timeZone),
    },
  });
  return { module, routes: [module.routes] };
}
