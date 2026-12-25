import {
  FanBoostIdSchema,
  newId,
  RedirectLinkIdSchema,
  type FanSourcesRead,
  type TrackingLinkPlacement,
} from '@impera/contracts';

import { fanSourcesRead, spanOf, type FanSourceFacts } from '../read';
import type { NotedBoost, RedirectTrail, SourceLink, SourceLinkDay } from '../sources';

/** Every link, figure and setting here is invented. */
export const TODAY = '2030-06-30';
const READ_AT = new Date('2030-06-30T08:00:00.000Z');

export const link = (
  platformLinkId: string,
  placement: TrackingLinkPlacement | null,
  values: Partial<SourceLink> = {},
): SourceLink => ({
  platform: 'reveal',
  platformLinkId,
  name: platformLinkId,
  createdAt: new Date('2030-01-01T00:00:00.000Z'),
  placement,
  newSubscribers: 100,
  revenueInclVat: 20_000,
  revenueNet: 10_000,
  readAt: READ_AT,
  ...values,
});

export const linkDay = (
  platformLinkId: string,
  day: string,
  newSubscribers: number,
  revenueNet: number | null,
  values: Partial<SourceLinkDay> = {},
): SourceLinkDay => ({
  platform: 'reveal',
  platformLinkId,
  day,
  clicks: newSubscribers * 4,
  newSubscribers,
  revenueInclVat: 5000,
  revenueNet,
  ...values,
});

export const trail = (
  leadsTo: string | null,
  firstDay: string | null,
  values: Partial<RedirectTrail> = {},
): RedirectTrail => ({
  id: newId(RedirectLinkIdSchema),
  name: 'Lien inventé',
  enabled: true,
  leadsTo:
    leadsTo === null
      ? { kind: 'telegram' }
      : { kind: 'tracking_link', link: { platform: 'reveal', platformLinkId: leadsTo } },
  relays: false,
  fed: false,
  placement: 'bio',
  firstDay,
  ...values,
});

export const boost = (day: string, paidMinor = 3000): NotedBoost => ({
  id: newId(FanBoostIdSchema),
  kind: 'feed',
  day,
  paidMinor,
});

export const read = (facts: Partial<FanSourceFacts>): FanSourcesRead =>
  fanSourcesRead({
    span: spanOf({ days: 7, today: TODAY }, null),
    links: [link('a', 'instagram'), link('b', 'x')],
    linkDays: [linkDay('a', '2030-06-28', 20, 7000), linkDay('b', '2030-06-28', 10, 6000)],
    subscribers: [{ day: '2030-06-28', newSubscribers: 45 }],
    trails: [],
    redirectDays: [],
    redirectHours: [],
    channelArrivals: null,
    firstLinkDay: null,
    minutes: new Map([
      ['instagram', 420],
      ['x', 60],
    ]),
    boosts: [],
    settings: { minimumFans: 5, lastPublicPostOn: null, discover: null },
    visibility: null,
    ...facts,
  });
