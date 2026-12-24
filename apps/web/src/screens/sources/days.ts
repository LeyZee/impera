import type { FanBoost, FanSourcesRead, Publication } from '@impera/contracts';
import { niceTicks } from '@impera/design-system';

import {
  BOOST_NAME,
  counted,
  exactEuros,
  frNumber,
  longDay,
  NET_COLOUR,
  NET_OF,
  plainDay,
  SOURCE_NAME,
  UNLINKED_COLOUR,
  type Net,
} from './words';

import { shortEuros } from '@/screens/dashboard/agency/view';

/** Day by day (or week by week past a month): her fans, their net or the visits, one stack per step. Pure. */

export const WHATS = [
  { id: 'fans', label: 'Fans' },
  { id: 'money', label: 'Argent' },
  { id: 'visits', label: 'Visites' },
] as const;
export type What = (typeof WHATS)[number]['id'];

export interface Series {
  readonly key: string;
  readonly name: string;
  readonly colour: string;
  /** Nobody knows where these come from. */
  readonly hatched: boolean;
}

export type Mark =
  | { readonly kind: 'post'; readonly network: Publication['network']; readonly words: string }
  | { readonly kind: 'boost'; readonly words: string };

export interface DayStep {
  readonly key: string;
  readonly label: string;
  readonly title: string;
  /** One value per series, in their order. */
  readonly values: readonly number[];
  readonly total: number;
  /** The platform did not give all of it. */
  readonly partial: boolean;
  /** How many days it holds when it is cut short: it reads low without being so. */
  readonly short: number | null;
  readonly marks: readonly Mark[];
}

export interface DaysChart {
  readonly title: string;
  readonly note: string;
  readonly series: readonly Series[];
  readonly steps: readonly DayStep[];
  readonly ticks: readonly { readonly value: number; readonly text: string }[];
  readonly top: number;
  readonly mean: number;
  readonly say: (value: number) => string;
}

const NET_NAME: Readonly<Record<Net, string>> = {
  instagram: 'Instagram',
  x: 'X',
  threads: 'Threads',
  tiktok: 'TikTok',
  telegram: 'Telegram',
  reddit: 'Reddit',
  other: 'Autre réseau',
};
/** Always in this order: a network keeps its place in every stack. */
const NETS: readonly Net[] = ['instagram', 'x', 'threads', 'tiktok', 'telegram', 'reddit', 'other'];
const NETWORK_NAME: Readonly<Record<Publication['network'], string>> = {
  reveal: 'Reveal',
  instagram: 'Instagram',
  x: 'X',
  telegram: 'Telegram',
};

const UNLINKED = 'unlinked';
/** Past a month, a day's column is too thin to read: a week each. */
const DAYS_AT_MOST = 31;

type Day = FanSourcesRead['days'][number];

function seriesOf(read: FanSourcesRead, what: What): Series[] {
  if (what === 'visits') {
    const nets = new Set(read.days.flatMap((day) => day.visits.map(({ place }) => NET_OF[place])));
    return NETS.filter((net) => nets.has(net)).map((net) => ({
      key: net,
      name: NET_NAME[net],
      colour: NET_COLOUR[net],
      hatched: false,
    }));
  }
  const placed = read.sources.map(({ source }) => ({
    key: source,
    name: SOURCE_NAME[source],
    colour: NET_COLOUR[source],
    hatched: false,
  }));
  return what === 'money' || read.unlinkedFans === null || read.unlinkedFans === 0
    ? placed
    : [...placed, { key: UNLINKED, name: 'Sans lien', colour: UNLINKED_COLOUR, hatched: true }];
}

function valueOf(day: Day, what: What, key: string): number {
  if (what === 'visits')
    return day.visits
      .filter(({ place }) => NET_OF[place] === key)
      .reduce((sum, { visits }) => sum + visits, 0);
  if (key === UNLINKED)
    return day.fans === null
      ? 0
      : Math.max(0, day.fans - day.sources.reduce((sum, one) => sum + one.fans, 0));
  const its = day.sources.find(({ source }) => source === key);
  return what === 'fans' ? (its?.fans ?? 0) : Math.max(0, its?.netMinor ?? 0);
}

const isPartial = (day: Day, what: What): boolean =>
  what === 'fans' ? day.fans === null : what === 'money' && day.sources.some((one) => one.netMinor === null);

const WEEKDAY = new Intl.DateTimeFormat('fr-FR', { timeZone: 'UTC', weekday: 'short' });

function labelOf(day: string, sinceEnd: number, weeks: boolean, count: number, narrow: boolean): string {
  const at = new Date(`${day}T12:00:00Z`);
  if (weeks)
    return narrow && sinceEnd % 3 !== 0 ? '' : `${String(at.getUTCDate())}/${String(at.getUTCMonth() + 1)}`;
  if (count <= 7) return WEEKDAY.format(at).replace('.', '');
  return sinceEnd % 5 === 0 ? String(at.getUTCDate()) : '';
}

function marksOf(
  days: readonly string[],
  published: readonly Publication[],
  boosts: readonly FanBoost[],
): Mark[] {
  const within = new Set(days);
  const out = published.filter(({ day }) => within.has(day));
  const networks = [...new Set(out.map(({ network }) => network))];
  return [
    ...boosts
      .filter(({ day }) => within.has(day))
      .map((boost): Mark => ({ kind: 'boost', words: `Boost ${BOOST_NAME[boost.kind]}` })),
    ...networks.map((network): Mark => {
      const count = out.filter((one) => one.network === network).length;
      return {
        kind: 'post',
        network,
        words:
          count === 1 ? `1 post ${NETWORK_NAME[network]}` : `${String(count)} posts ${NETWORK_NAME[network]}`,
      };
    }),
  ];
}

export function daysChart(
  read: FanSourcesRead,
  what: What,
  published: readonly Publication[],
  narrow: boolean,
): DaysChart {
  const weeks = read.days.length > DAYS_AT_MOST;
  const size = weeks ? 7 : 1;
  const series = seriesOf(read, what);
  // From the last day back: the oldest week is the one cut short.
  const groups: Day[][] = [];
  for (let end = read.days.length; end > 0; end -= size)
    groups.unshift(read.days.slice(Math.max(0, end - size), end));
  const steps = groups.flatMap((days, i): DayStep[] => {
    const [first] = days;
    if (first === undefined) return [];
    const values = series.map(({ key }) => days.reduce((sum, day) => sum + valueOf(day, what, key), 0));
    return [
      {
        key: first.day,
        label: labelOf(first.day, groups.length - 1 - i, weeks, groups.length, narrow),
        title: weeks ? `Semaine du ${plainDay(first.day)}` : longDay(first.day),
        values,
        total: values.reduce((sum, value) => sum + value, 0),
        partial: days.some((day) => isPartial(day, what)),
        short: days.length < size ? days.length : null,
        marks: marksOf(
          days.map(({ day }) => day),
          published,
          read.boosts,
        ),
      },
    ];
  });
  const most = Math.max(...steps.map(({ total }) => total), 1);
  const scale = niceTicks(what === 'money' ? most / 100 : most, 3).map((tick) =>
    what === 'money' ? tick * 100 : tick,
  );
  // Half a fan does not exist: a small count's axis keeps its whole steps.
  const ticks = what === 'money' ? scale : scale.filter(Number.isInteger);
  // The last step is under way: it would pull the average down.
  const over = steps.slice(0, -1).filter(({ partial, short }) => !partial && short === null);
  const cut = steps.find(({ short }) => short !== null)?.short ?? null;
  const marks = steps.flatMap((step) => step.marks);
  const under = weeks ? 'une semaine' : 'un jour';
  return {
    title: weeks ? 'Semaine par semaine' : 'Jour par jour',
    note: [
      ...(what === 'money' ? ['Net, venu de ses liens'] : []),
      ...(what === 'visits' ? ['Sur ses pages, robots reconnus retirés'] : []),
      ...(marks.length === 0
        ? []
        : [
            marks.every(({ kind }) => kind === 'boost')
              ? `Sous ${under}, un boost`
              : `Sous ${under}, ce qui est sorti`,
          ]),
      ...(cut === null ? [] : [`La première semaine n’a que ${counted(cut, 'jour')}`]),
    ].join('. '),
    series,
    steps,
    ticks: ticks
      .filter((tick) => tick > 0)
      .map((value) => ({ value, text: what === 'money' ? shortEuros(value) : frNumber(value) })),
    top: Math.max(scale.at(-1) ?? 1, 1),
    mean: over.length === 0 ? 0 : over.reduce((sum, { total }) => sum + total, 0) / over.length,
    say: what === 'money' ? exactEuros : (value) => frNumber(value),
  };
}
