import {
  FanBoostIdSchema,
  FanSourcesReadSchema,
  RedirectLinkIdSchema,
  type FanDay,
  type FanLane,
  type FanSourceRedirect,
  type FanSourcesRead,
} from '@impera/contracts';

import { addDays } from '@/scheduling/time';

/** An invented creator's month (ADR 0010), every figure made up. Tests and captures only. */
export const TODAY = '2026-11-30';
export const NOW = new Date('2026-11-30T14:12:00.000Z');

const boostId = (n: number) => FanBoostIdSchema.parse(`00000000-0000-4000-8000-0000000b000${String(n)}`);
const redirectId = (n: number) =>
  RedirectLinkIdSchema.parse(`00000000-0000-4000-8000-0000000c000${String(n)}`);

export const lane = (over: Partial<FanLane>): FanLane => ({
  end: 'platform',
  places: ['bio'],
  source: 'instagram',
  readFrom: '2026-11-01',
  visits: 3_000,
  clicks: 1_500,
  arrived: 1_440,
  arrivedSinceRead: 1_440,
  fans: 420,
  fansSinceRead: 420,
  netMinor: 51_200,
  netPerFanMinor: 118,
  ...over,
});

const pouring = (over: Partial<FanLane>): FanLane =>
  lane({
    end: 'telegram',
    source: null,
    arrived: null,
    arrivedSinceRead: null,
    fans: null,
    fansSinceRead: null,
    netMinor: null,
    netPerFanMinor: null,
    ...over,
  });

const redirect = (n: number, over: Partial<FanSourceRedirect>): FanSourceRedirect => ({
  id: redirectId(n),
  name: 'Bio',
  enabled: true,
  placement: 'bio',
  leadsTo: { kind: 'tracking_link', link: { platform: 'reveal', platformLinkId: 'bio' } },
  read: { from: '2026-11-01', visits: 3_000, clicks: 1_500 },
  ...over,
});

/** A gentle wave, its bumps where a post went out: the same at every run. */
const wave = (i: number, base: number, seed: number): number =>
  Math.round(base * (1 + 0.35 * Math.sin(i * 1.7 + seed) + (i % 9 === seed % 9 ? 0.7 : 0)));

const days = Array.from({ length: 30 }, (_, i): FanDay => {
  const [instagram, telegram, unlinked] = [wave(i, 18, 3), wave(i, 3, 5), wave(i, 8, 1)];
  return {
    day: addDays('2026-11-01', i),
    fans: instagram + telegram + unlinked,
    sources: [
      { source: 'instagram', fans: instagram, netMinor: instagram * 121 },
      { source: 'telegram', fans: telegram, netMinor: telegram * 283 },
    ],
    visits: [
      { place: 'bio', visits: wave(i, 100, 3) },
      { place: 'story_daily', visits: wave(i, 18, 4) },
      { place: 'x', visits: wave(i, 26, 6) },
      { place: 'threads', visits: wave(i, 12, 2) },
    ],
  };
});

const evenings = Array.from({ length: 24 }, (_, hour) => (hour < 7 ? 6 : hour > 19 && hour < 23 ? 190 : 50));

export const MONTH: FanSourcesRead = FanSourcesReadSchema.parse({
  span: { days: 30, from: '2026-11-01', to: TODAY, covered: 30 },
  readAt: '2026-11-30T14:00:00.000Z',
  answer: { state: 'ready', ranking: ['instagram', 'telegram'] },
  sources: [
    {
      source: 'instagram',
      fans: 520,
      clicks: 1_790,
      netMinor: 63_400,
      minutesPerWeek: 480,
      netPerHourMinor: 1_849,
      life: { fans: 1_930, netMinor: 233_530, netPerFanMinor: 121 },
      clicksByHour: evenings,
    },
    {
      source: 'telegram',
      fans: 88,
      clicks: 310,
      netMinor: 24_900,
      minutesPerWeek: 360,
      netPerHourMinor: 968,
      life: { fans: 480, netMinor: 135_840, netPerFanMinor: 283 },
      clicksByHour: evenings.map((clicks) => Math.round(clicks / 5)),
    },
  ],
  lanes: [
    lane({}),
    lane({
      places: ['story_daily'],
      visits: 540,
      clicks: 362,
      arrived: 350,
      arrivedSinceRead: 350,
      fans: 100,
      fansSinceRead: 100,
      netMinor: 12_200,
      netPerFanMinor: 113,
    }),
    lane({
      places: ['telegram_channel'],
      source: 'telegram',
      visits: 318,
      clicks: 318,
      arrived: 310,
      arrivedSinceRead: 310,
      fans: 88,
      fansSinceRead: 88,
      netMinor: 24_900,
      netPerFanMinor: 283,
    }),
    pouring({ places: ['x'], visits: 780, clicks: 84 }),
    pouring({ places: ['threads'], visits: 360, clicks: 140 }),
  ],
  days,
  channelArrivals: [
    { place: 'x', address: 'https://t.me/+exemple-x', from: '2026-11-01', joined: 61 },
    { place: 'threads', address: 'https://t.me/+exemple-threads', from: '2026-11-12', joined: 97 },
  ],
  changes: { visits: 9, arrived: 12, fans: 14, net: -4 },
  totalFans: 868,
  unlinkedFans: 260,
  links: [
    ['bio', 'Bio', 'instagram', 420, 1_500],
    ['stories', 'Stories', 'instagram', 100, 430],
    ['canal', 'Canal', 'telegram', 88, 480],
  ].map(([platformLinkId, name, placement, fans, lifeFans]) => ({
    platform: 'reveal',
    platformLinkId,
    name,
    createdAt: '2026-06-01T09:00:00.000Z',
    placement,
    fans,
    lifeFans,
  })),
  redirects: [
    redirect(1, {}),
    redirect(2, {
      name: 'Stories',
      placement: 'story_daily',
      leadsTo: { kind: 'tracking_link', link: { platform: 'reveal', platformLinkId: 'stories' } },
      read: { from: '2026-11-01', visits: 540, clicks: 362 },
    }),
    redirect(3, {
      name: 'Profil X',
      placement: 'x',
      leadsTo: { kind: 'telegram' },
      read: { from: '2026-11-01', visits: 780, clicks: 84 },
    }),
    redirect(4, {
      name: 'Profil Threads',
      placement: 'threads',
      leadsTo: { kind: 'telegram' },
      read: { from: '2026-11-01', visits: 360, clicks: 140 },
    }),
    redirect(5, {
      name: 'Page TikTok',
      placement: 'tiktok',
      leadsTo: { kind: 'telegram' },
      read: { from: '2026-11-01', visits: 0, clicks: 0 },
    }),
  ],
  netPerFanMinor: 153,
  visibility: { fans: 608, percent: 50, maxPercent: 50, fansToNext: null, nextPercent: null, fansForMax: 50 },
  boosts: [
    { id: boostId(1), kind: 'stories', day: '2026-12-03', paidMinor: 1_300, result: null },
    {
      id: boostId(2),
      kind: 'discover',
      day: '2026-11-27',
      paidMinor: 2_600,
      result: { fans: 41, usualFans: 30, weeks: 4, extraFans: 11, costPerFanMinor: 236 },
    },
    {
      id: boostId(3),
      kind: 'feed',
      day: '2026-11-13',
      paidMinor: 3_300,
      result: { fans: 71, usualFans: 28, weeks: 4, extraFans: 43, costPerFanMinor: 77 },
    },
  ],
  settings: {
    minimumFans: 40,
    lastPublicPostOn: '2026-11-19',
    discover: { rank: 17, day: '2026-11-24' },
  },
});
