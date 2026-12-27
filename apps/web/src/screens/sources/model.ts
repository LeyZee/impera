import type {
  FanBoost,
  FanLane,
  FanSourceLink,
  FanSourceRedirect,
  FanSourcesRead,
  LinkPlacement,
  TrackingLinkPlacement,
} from '@impera/contracts';

import {
  counted,
  exactEuros,
  frNumber,
  listed,
  NET_COLOUR,
  NET_OF,
  PLACE_NAME,
  PLACE_SAID,
  PLACE_SHORT,
  plainDay,
  ratioSentence,
  ratioWords,
  SOURCE_NAME,
  UNLINKED_COLOUR,
  wholeEuros,
  type Net,
} from './words';

import type { RiverFlow } from '@/shell/figures/river/geometry';
import type { TipContent } from '@/shell/figures/tip';

/**
 * What Diffusion › Sources says (maquette validée par Charles le 24/12, ADR 0206), from the server's read alone. Pure:
 * every title, ratio and warning is computed here, over the span on screen, and nothing is guessed.
 */

/** A figure over the river, as the lane under the hand reads it: null when nobody can know it. */
export interface Figure {
  readonly value: string | null;
  readonly note: string;
}

export interface LaneView extends RiverFlow {
  readonly net: Net | null;
  readonly colour: string;
  readonly name: string;
  /** The same inside a sentence (« les stories Instagram »). */
  readonly said: string;
  readonly from: { readonly label: string; readonly note: string } | null;
  readonly to: { readonly count: string; readonly value: string; readonly note: string | null } | null;
  readonly figures: readonly [Figure, Figure, Figure, Figure];
  readonly tips: { readonly before: TipContent; readonly after: TipContent };
  readonly source: TrackingLinkPlacement | null;
  readonly flowsInto?: string | undefined;
  /** Her clicks out of her visits, over the same days; for the table and the findings. */
  readonly visits: number | null;
  readonly clicks: number | null;
}

const NONE: Figure = { value: null, note: '' };
export const UNLINKED = 'unlinked';
const HUB = 'telegram';

const total = (values: readonly (number | null)[]): number | null => {
  const known = values.filter((value) => value !== null);
  return known.length === 0 ? null : known.reduce((sum, value) => sum + value, 0);
};
/** A sum that misses a part is no sum: null when one is not known. */
const whole = (values: readonly (number | null)[]): number | null =>
  values.includes(null) ? null : total(values);

/** What leaves her channel: past it nobody tells which network a fan came from. */
const leavesHub = (lane: FanLane): boolean =>
  lane.end === 'platform' &&
  lane.source === 'telegram' &&
  lane.places.every((place) => place === 'telegram_channel');

const nameOf = (lane: FanLane): string =>
  lane.places.length > 0
    ? listed(lane.places.map((place) => PLACE_NAME[place]))
    : lane.source === null
      ? 'Autre lien'
      : SOURCE_NAME[lane.source];

const saidOf = (lane: FanLane): string =>
  lane.places.length > 0 ? listed(lane.places.map((place) => PLACE_SAID[place])) : nameOf(lane);

const shortOf = (lane: FanLane): string =>
  lane.places.length > 0
    ? listed([...new Set(lane.places.map((place) => PLACE_SHORT[place]))])
    : nameOf(lane);

const SOURCE_NET: Readonly<Record<TrackingLinkPlacement, Net>> = {
  instagram: 'instagram',
  x: 'x',
  telegram: 'telegram',
  tiktok: 'tiktok',
  reddit: 'reddit',
  other: 'other',
};

/** Its network's: the places' when they agree, the source's otherwise. */
function netOf(lane: FanLane): Net {
  const nets = [...new Set(lane.places.map((place) => NET_OF[place]))];
  const [only] = nets;
  if (only !== undefined && nets.length === 1) return only;
  return lane.source === null ? 'other' : SOURCE_NET[lane.source];
}

/** « depuis le 12 décembre » when its visits were not read from the first day of the span. */
const sinceNote = (lane: FanLane, from: string): string | null =>
  lane.readFrom === null || lane.readFrom === from ? null : `depuis le ${plainDay(lane.readFrom)}`;

const money = (cents: number | null): string => (cents === null ? '–' : wholeEuros(cents));
const eachFan = (cents: number | null): string | null =>
  cents === null ? null : `${exactEuros(cents)} par fan depuis le début`;

function through(lane: FanLane, key: string, read: FanSourcesRead): LaneView {
  const net = netOf(lane);
  const name = nameOf(lane);
  const arrived = lane.arrived ?? 0;
  const fans = lane.fans ?? 0;
  const since = sinceNote(lane, read.span.from);
  const { visits, clicks } = lane;
  const visited =
    visits === null
      ? 'visites pas comptées'
      : visits === 0
        ? 'aucune visite'
        : [counted(visits, 'visite'), since].filter(Boolean).join(' ');
  const became = ratioWords(fans, arrived);
  return {
    key,
    kind: 'through',
    net,
    colour: NET_COLOUR[net],
    name,
    said: saidOf(lane),
    source: lane.source,
    visits,
    clicks,
    start: visits,
    onward: null,
    middle: arrived,
    end: fans,
    from: { label: shortOf(lane), note: visited },
    to: { count: frNumber(fans), value: money(lane.netMinor), note: eachFan(lane.netPerFanMinor) },
    figures: [
      visits === null ? { value: null, note: 'pas de page suivie' } : { value: frNumber(visits), note: name },
      {
        value: frNumber(arrived),
        note:
          visits === null || lane.arrivedSinceRead === null
            ? ''
            : (ratioWords(lane.arrivedSinceRead, visits) ?? ''),
      },
      { value: frNumber(fans), note: became ?? '' },
      {
        value: lane.netMinor === null ? null : wholeEuros(lane.netMinor),
        note: eachFan(lane.netPerFanMinor) ?? '',
      },
    ],
    tips: {
      before:
        visits === null
          ? {
              title: name,
              text: 'Visites pas comptées',
              rows: [['Arrivés sur Reveal', frNumber(arrived)]],
              aside: 'Ce lien n’est suivi que par Reveal : personne ne compte ceux qui le voient.',
            }
          : {
              title: name,
              text: ratioSentence(clicks ?? 0, visits, 'clique', 'cliquent') ?? visited,
              rows: [
                ['Visites', frNumber(visits)],
                ['Clics', frNumber(clicks ?? 0)],
                ['Arrivés sur Reveal', frNumber(lane.arrivedSinceRead ?? arrived)],
              ],
              ...(since !== null && { aside: `Compté ${since}.` }),
            },
      after: {
        title: name,
        text:
          ratioSentence(fans, arrived, 'devient fan', 'deviennent fans') ??
          counted(fans, 'nouveau fan', 'nouveaux fans'),
        rows: [
          ['Arrivés sur Reveal', frNumber(arrived)],
          ['Nouveaux fans', frNumber(fans)],
          ...(lane.netMinor === null ? [] : [['Net', exactEuros(lane.netMinor)] as const]),
          ...(lane.netPerFanMinor === null
            ? []
            : [['Un fan, depuis le début', exactEuros(lane.netPerFanMinor)] as const]),
        ],
      },
    },
  };
}

/**
 * Who came into her channel by the invitations of these places, as a row. None while one of them is not counted, or
 * counted from another day than the others: a sum that misses a part is no sum.
 */
function enteredRow(
  read: FanSourcesRead,
  places: readonly LinkPlacement[],
): readonly (readonly [string, string])[] {
  const counts = (read.channelArrivals ?? []).filter(({ place }) => places.includes(place));
  const [first] = counts;
  if (
    first === undefined ||
    counts.length < new Set(places).size ||
    counts.some(({ from }) => from !== first.from)
  )
    return [];
  return [
    [
      first.from > read.span.from
        ? `Entrés dans le canal depuis le ${plainDay(first.from)}`
        : 'Entrés dans le canal',
      frNumber(counts.reduce((sum, { joined }) => sum + joined, 0)),
    ],
  ];
}

/** The networks that can lead to her channel, whether a link of hers does yet or not. */
const DOORS: readonly LinkPlacement[] = ['x', 'threads', 'tiktok'];

/** A way into her channel; `entered` is null while it has no invitation of its own. */
export interface Door {
  readonly place: LinkPlacement;
  readonly address: string | null;
  readonly entered: number | null;
  /** The first day counted, when it is not the span's. */
  readonly since: string | null;
}

/** Every way into her channel, those counted first, the most entered at the top. */
export function doorsOf(read: FanSourcesRead): Door[] {
  const invited = (read.channelArrivals ?? []).map(({ place, address, from, joined }) => ({
    place,
    address,
    entered: joined,
    since: from > read.span.from ? from : null,
  }));
  const pouring = read.lanes.filter((lane) => lane.end === 'telegram').flatMap((lane) => lane.places);
  const others = [...new Set([...pouring, ...DOORS])].filter(
    (place) => !invited.some((one) => one.place === place),
  );
  return [
    ...invited.sort((a, b) => b.entered - a.entered),
    ...others.map((place) => ({ place, address: null, entered: null, since: null })),
  ];
}

/** Her channel's way out: every one of its tracking links together, as nothing tells them apart further up. */
function outOf(lanes: readonly FanLane[], pouring: readonly FanLane[], read: FanSourcesRead): LaneView {
  const arrived = total(lanes.map((lane) => lane.arrived)) ?? 0;
  const fans = total(lanes.map((lane) => lane.fans)) ?? 0;
  const net = whole(lanes.map((lane) => lane.netMinor));
  const each = read.sources.find((one) => one.source === 'telegram')?.life.netPerFanMinor ?? null;
  const came = total(pouring.map((lane) => lane.clicks));
  const name = 'Canal Telegram';
  return {
    key: HUB,
    kind: 'out',
    net: 'telegram',
    colour: NET_COLOUR.telegram,
    name,
    said: 'le canal Telegram',
    source: 'telegram',
    visits: whole(lanes.map((lane) => lane.visits)),
    clicks: whole(lanes.map((lane) => lane.clicks)),
    start: null,
    onward: null,
    middle: arrived,
    end: fans,
    from: null,
    to: { count: frNumber(fans), value: money(net), note: eachFan(each) },
    figures: [
      { value: null, note: 'Pas de page ici, un canal' },
      { value: frNumber(arrived), note: 'depuis le canal' },
      { value: frNumber(fans), note: ratioWords(fans, arrived) ?? '' },
      { value: net === null ? null : wholeEuros(net), note: eachFan(each) ?? '' },
    ],
    tips: {
      before: {
        title: name,
        text: `${counted(arrived, 'arrivée')} sur Reveal`,
        rows: [
          ...(came === null ? [] : [['Clics vers le canal', frNumber(came)] as const]),
          ...enteredRow(
            read,
            pouring.flatMap((lane) => lane.places),
          ),
        ],
        aside: 'Les anciens du canal cliquent aussi : ce ne sont pas que des nouveaux.',
      },
      after: {
        title: name,
        text:
          ratioSentence(fans, arrived, 'devient fan', 'deviennent fans') ??
          counted(fans, 'nouveau fan', 'nouveaux fans'),
        rows: [
          ['Arrivés sur Reveal', frNumber(arrived)],
          ['Nouveaux fans', frNumber(fans)],
          ...(net === null ? [] : [['Net', exactEuros(net)] as const]),
          ...(each === null ? [] : [['Un fan, depuis le début', exactEuros(each)] as const]),
        ],
      },
    },
  };
}

/** A lane that ends in her channel, or out of sight. */
function short(lane: FanLane, key: string, read: FanSourcesRead, reachesHub: boolean): LaneView {
  const net = netOf(lane);
  const name = nameOf(lane);
  const pours = lane.end === 'telegram';
  const { visits, clicks } = lane;
  const since = sinceNote(lane, read.span.from);
  const visited =
    visits === null
      ? 'pas encore lu'
      : visits === 0
        ? 'aucune visite'
        : [counted(visits, 'visite'), since].filter(Boolean).join(' ');
  const tip: TipContent = {
    title: name,
    text: (visits === null ? null : ratioSentence(clicks ?? 0, visits, 'clique', 'cliquent')) ?? visited,
    ...(visits !== null && {
      rows: [
        ['Visites', frNumber(visits)],
        [pours ? 'Clics vers le canal' : 'Clics', frNumber(clicks ?? 0)],
        ...(pours ? enteredRow(read, lane.places) : []),
      ],
    }),
    aside: pours
      ? 'Après, ils sont mélangés aux autres dans le canal. Impera ne devine pas la suite.'
      : lane.end === 'several'
        ? 'Sa page mène à plusieurs liens : on ne sait pas lequel ils ont pris.'
        : 'On perd la trace ici : ce lien ne mène à aucun de ses liens de suivi.',
  };
  return {
    key,
    kind: pours ? 'in' : 'lost',
    net,
    colour: NET_COLOUR[net],
    name,
    said: saidOf(lane),
    source: null,
    visits,
    clicks,
    start: visits,
    onward: clicks,
    middle: 0,
    end: 0,
    from: { label: shortOf(lane), note: visited },
    to: null,
    figures: [
      visits === null ? { value: null, note: 'pas encore lu' } : { value: frNumber(visits), note: name },
      { value: null, note: pours ? 'mélangés dans le canal' : 'trace perdue' },
      NONE,
      { value: null, note: pours ? 'avec Telegram' : '' },
    ],
    tips: { before: tip, after: tip },
    ...(pours && reachesHub && { flowsInto: HUB }),
  };
}

function unlinked(fans: number): LaneView {
  const tip: TipContent = {
    title: 'Sans lien de suivi',
    text: counted(fans, 'fan'),
    aside:
      'Venus de Reveal lui-même, ou d’un lien que tu ne suis pas. Reveal ne dit pas ce qu’ils rapportent.',
  };
  return {
    key: UNLINKED,
    kind: 'rest',
    net: null,
    colour: UNLINKED_COLOUR,
    name: 'Sans lien de suivi',
    said: 'sans lien de suivi',
    source: null,
    visits: null,
    clicks: null,
    start: null,
    onward: null,
    middle: 0,
    end: fans,
    from: null,
    to: { count: frNumber(fans), value: 'sans lien de suivi', note: null },
    figures: [
      NONE,
      NONE,
      { value: frNumber(fans), note: 'sans lien de suivi' },
      { value: null, note: 'Reveal ne dit pas combien' },
    ],
    tips: { before: tip, after: tip },
  };
}

/** The lanes of the river: those that reach the platform, her channel, those whose trace is lost, then the unlinked. */
export function laneViews(read: FanSourcesRead): LaneView[] {
  const out = read.lanes.filter(leavesHub);
  const pouring = read.lanes.filter((lane) => lane.end === 'telegram');
  const lanes = read.lanes
    .filter((lane) => !leavesHub(lane))
    .map((lane, i) => {
      const key = `${lane.end}:${lane.source ?? ''}:${lane.places.join('+')}:${String(i)}`;
      return lane.end === 'platform' ? through(lane, key, read) : short(lane, key, read, out.length > 0);
    });
  return [
    ...lanes.filter((lane) => lane.kind !== 'lost'),
    ...(out.length > 0 ? [outOf(out, pouring, read)] : []),
    ...lanes.filter((lane) => lane.kind === 'lost'),
    ...(read.unlinkedFans === null || read.unlinkedFans === 0 ? [] : [unlinked(read.unlinkedFans)]),
  ];
}

/** Her channel, where some lanes pour; null when neither a lane nor a tracking link passes through it. */
export function hubView(lanes: readonly LaneView[]): { readonly note: string } | null {
  const pouring = lanes.filter((lane) => lane.kind === 'in');
  if (pouring.length === 0 && !lanes.some((lane) => lane.kind === 'out')) return null;
  const came = total(pouring.map((lane) => lane.clicks));
  return {
    note:
      came === null
        ? 'aucun lien n’y mène'
        : `${counted(came, 'clic')} y mènent`.replace('clic y mènent', 'clic y mène'),
  };
}

export interface Heads {
  readonly visits: number | null;
  readonly arrived: number | null;
  readonly fans: number | null;
  readonly net: number | null;
  /** The visits were not read from the first day of the span. */
  readonly visitsSince: string | null;
}

/** The four totals, over the lanes that can say. */
export function headsOf(read: FanSourcesRead, lanes: readonly LaneView[]): Heads {
  const pages = read.lanes.filter((lane) => !leavesHub(lane));
  const reached = read.lanes.filter((lane) => lane.end === 'platform');
  const late = pages
    .map((lane) => lane.readFrom)
    .filter((day) => day !== null && day > read.span.from)
    .sort()
    .at(-1);
  return {
    visits: total(lanes.filter((lane) => lane.kind !== 'out').map((lane) => lane.visits)),
    arrived: total(reached.map((lane) => lane.arrived)),
    fans: read.totalFans ?? total(reached.map((lane) => lane.fans)),
    net: reached.length === 0 ? null : whole(reached.map((lane) => lane.netMinor)),
    visitsSince: late ?? null,
  };
}

/** What the card opens with, and the gesture that settles what is missing. */
export interface Verdict {
  readonly label: string;
  readonly title: string;
  /** The best's figure, in ink before the sentence. */
  readonly strong: string | null;
  readonly text: string;
  readonly ask: 'place' | 'minimum' | 'hours' | null;
  /** The words of its gesture: a button when nothing can be answered without it, a quiet link otherwise. */
  readonly gesture: string | null;
  readonly quiet: boolean;
}

/** « Telegram et les réseaux qui y mènent »: its money counts theirs, and so do its hours. */
const withFeeders = (source: TrackingLinkPlacement, read: FanSourcesRead): string =>
  source === 'telegram' && read.lanes.some((lane) => lane.end === 'telegram')
    ? 'Telegram et les réseaux qui y mènent'
    : SOURCE_NAME[source];

export function verdictOf(read: FanSourcesRead): Verdict {
  const { answer, span, sources } = read;
  const over = `sur ${String(span.covered)} jours`;
  const plain = (
    title: string,
    text: string,
    ask: Verdict['ask'] = null,
    gesture: string | null = null,
    quiet = false,
  ): Verdict => ({
    label: `D’où viennent ses fans, ${over}`,
    title,
    strong: null,
    text,
    ask,
    gesture,
    quiet,
  });
  switch (answer.state) {
    case 'no_links':
      return plain(
        'Aucun lien de suivi pour l’instant',
        'Crée-les dans Reveal, un par réseau : Impera les lit tout seul.',
      );
    case 'unplaced':
      return plain(
        'Il manque où sont posés ses liens',
        'Dis-le une fois, Impera compte le reste.',
        'place',
        'Placer ses liens',
      );
    case 'single': {
      const [only] = sources;
      return plain(
        only === undefined ? 'Une seule source suivie' : `Tout vient de ${SOURCE_NAME[only.source]}`,
        'Il faut un deuxième réseau suivi pour comparer.',
      );
    }
    case 'minimum_missing':
      return plain(
        'Il manque un réglage pour comparer',
        'Dis à partir de combien de fans une source se compare : un seul gros achat fausserait tout.',
        'minimum',
        'Régler le minimum',
      );
    case 'too_early':
      return plain(
        'Pas encore assez de fans pour comparer',
        `${counted(
          sources.reduce((sum, one) => sum + one.fans, 0),
          'fan venu',
          'fans venus',
        )} de ses liens. Un seul gros achat fausserait tout.`,
        'minimum',
        'Changer le minimum',
        true,
      );
    case 'net_missing':
      return plain(
        'L’argent n’est pas encore tout lu',
        'Reveal n’a pas donné le net de chaque jour. La comparaison reviendra.',
      );
    case 'hours_missing':
      return {
        ...plain(
          'Il manque tes heures',
          'Note-les une fois, Impera te dira où mettre la suivante.',
          'hours',
          'Noter tes heures',
        ),
        label: `Net par heure passée, ${over}`,
      };
    case 'ready': {
      const [best, second] = answer.ranking;
      const hourly = (source: TrackingLinkPlacement | undefined): number =>
        sources.find((one) => one.source === source)?.netPerHourMinor ?? 0;
      const [first, next] = [hourly(best), hourly(second)];
      const say = wholeEuros(first) === wholeEuros(next) ? exactEuros : wholeEuros;
      return {
        label: `Net par heure passée, ${over}`,
        title:
          best === undefined
            ? 'Rien à comparer'
            : first === next
              ? 'Égalité entre ses sources'
              : `${SOURCE_NAME[best]} rapporte le plus`,
        strong: say(first),
        text: `l’heure, contre ${say(next)} pour ${second === undefined ? 'les autres' : withFeeders(second, read)}.`,
        ask: 'hours',
        gesture: 'Tes heures',
        quiet: true,
      };
    }
  }
}

/** How sure a share is, from how many it was read on (Wilson's interval, 95 %). */
export function shareBounds(part: number, all: number): { readonly low: number; readonly high: number } {
  if (all <= 0) return { low: 0, high: 1 };
  const z = 1.96;
  const share = Math.min(1, part / all);
  const under = 1 + (z * z) / all;
  const middle = (share + (z * z) / (2 * all)) / under;
  const spread = (z / under) * Math.sqrt((share * (1 - share)) / all + (z * z) / (4 * all * all));
  return { low: Math.max(0, middle - spread), high: Math.min(1, middle + spread) };
}

export type Finding =
  | { readonly kind: 'lost'; readonly redirect: FanSourceRedirect; readonly clicks: number }
  | { readonly kind: 'unplaced'; readonly link: FanSourceLink }
  | { readonly kind: 'weak'; readonly lane: LaneView; readonly best: LaneView }
  | { readonly kind: 'unused'; readonly redirect: FanSourceRedirect };

/** A lane whose visitors were counted before a button they could press. */
const measured = (lane: LaneView): lane is LaneView & { visits: number; clicks: number } =>
  lane.kind !== 'out' && lane.visits !== null && lane.visits > 0 && lane.clicks !== null;

/**
 * What to settle, the surest and dearest first: clicks nobody follows, fans whose link has no place, a page people
 * leave, a link nobody uses. A page is « weak » only when its share of clicks is under half the best one's whatever the
 * luck of the draw: with few visits, nothing is said.
 */
export function findingsOf(read: FanSourcesRead, lanes: readonly LaneView[]): Finding[] {
  const lost = read.redirects
    .filter(({ enabled, leadsTo }) => enabled && (leadsTo?.kind === 'unknown' || leadsTo?.kind === 'several'))
    .flatMap((redirect): Finding[] => {
      const clicks = redirect.read?.clicks ?? 0;
      return clicks > 0 ? [{ kind: 'lost', redirect, clicks }] : [];
    });
  const unplaced = read.links
    .filter((link) => link.placement === null && link.fans > 0)
    .sort((a, b) => b.fans - a.fans)
    .map((link): Finding => ({ kind: 'unplaced', link }));
  const pages = lanes.filter(measured);
  const [best] = [...pages].sort(
    (a, b) => shareBounds(b.clicks, b.visits).low - shareBounds(a.clicks, a.visits).low,
  );
  const weak =
    best === undefined
      ? []
      : pages
          .filter(
            (lane) =>
              shareBounds(lane.clicks, lane.visits).high * 2 < shareBounds(best.clicks, best.visits).low,
          )
          .sort((a, b) => b.visits - b.clicks - (a.visits - a.clicks))
          .map((lane): Finding => ({ kind: 'weak', lane, best }));
  const visited = read.redirects.some(({ read: its }) => (its?.visits ?? 0) > 0);
  const unused = visited
    ? read.redirects
        .filter(({ enabled, placement, read: its }) => enabled && placement !== null && its?.visits === 0)
        .map((redirect): Finding => ({ kind: 'unused', redirect }))
    : [];
  return [...lost, ...unplaced, ...weak, ...unused];
}

/** Her tracking links no redirect link leads to: where a lost one can lead. */
export function freeLinks(read: FanSourcesRead): FanSourceLink[] {
  const led = new Set(
    read.redirects.flatMap(({ leadsTo }) =>
      leadsTo?.kind === 'tracking_link' ? [`${leadsTo.link.platform}:${leadsTo.link.platformLinkId}`] : [],
    ),
  );
  return read.links.filter((link) => !led.has(`${link.platform}:${link.platformLinkId}`));
}

/** From this share on, the two counts say the same: a page closed before it loads makes the rest. */
const AGREES = 0.9;

export interface Agreement {
  readonly percent: number;
  readonly clicks: number;
  readonly arrived: number;
  readonly agrees: boolean;
}

/** Her redirect links' clicks against the platform's arrivals, over the same days; null while nothing compares. */
export function agreementOf(read: FanSourcesRead): Agreement | null {
  const both = read.lanes.filter(
    (lane) => lane.end === 'platform' && lane.clicks !== null && lane.arrivedSinceRead !== null,
  );
  const clicks = total(both.map((lane) => lane.clicks)) ?? 0;
  const arrived = total(both.map((lane) => lane.arrivedSinceRead)) ?? 0;
  if (clicks === 0 || arrived === 0) return null;
  const share = Math.min(clicks, arrived) / Math.max(clicks, arrived);
  // Rounded down: « 100 % » is said of two equal counts only.
  return { percent: Math.floor(share * 100), clicks, arrived, agrees: share >= AGREES };
}

/** The platform is read every hour: past this, something is stuck and the figures are old. */
const LATE_MS = 3 * 60 * 60_000;
export const isLate = (readAt: string | null, now: Date): boolean =>
  readAt !== null && now.getTime() - Date.parse(readAt) > LATE_MS;

/** Boosts to come and under way first, the nearest first; then those over, the latest first. */
export function boostsOf(
  boosts: readonly FanBoost[],
  today: string,
): {
  readonly ahead: readonly FanBoost[];
  readonly over: readonly FanBoost[];
} {
  return {
    ahead: boosts.filter((boost) => boost.day >= today).sort((a, b) => a.day.localeCompare(b.day)),
    over: boosts.filter((boost) => boost.day < today).sort((a, b) => b.day.localeCompare(a.day)),
  };
}

/** The three hours in a row they click the most, as « 20 h à 23 h »; null without enough of them. */
export function clickPeak(
  hours: readonly number[],
  minimum: number | null,
): { readonly from: number; readonly to: number } | null {
  const all = hours.reduce((sum, count) => sum + count, 0);
  if (hours.length !== 24 || minimum === null || all < minimum) return null;
  const window = (from: number): number =>
    (hours[from] ?? 0) + (hours[(from + 1) % 24] ?? 0) + (hours[(from + 2) % 24] ?? 0);
  const best = hours.reduce((top, _, hour) => (window(hour) > window(top) ? hour : top), 0);
  // An even day has no peak: three hours out of 24 hold an eighth of it.
  return window(best) * 4 > all ? { from: best, to: (best + 3) % 24 } : null;
}

const WEEKDAY = ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche'] as const;

/** A source's fans by day of the week, Monday first, over each one's own count of days. */
export function weekdayMeans(read: FanSourcesRead, source: TrackingLinkPlacement): number[] {
  const sums = Array.from({ length: 7 }, () => ({ fans: 0, days: 0 }));
  for (const day of read.days) {
    // Today is under way: it would read as a quiet day.
    if (day.day === read.span.to) continue;
    const its = sums[(new Date(`${day.day}T12:00:00Z`).getUTCDay() + 6) % 7];
    if (its === undefined) continue;
    its.days += 1;
    its.fans += day.sources.find((one) => one.source === source)?.fans ?? 0;
  }
  return sums.map(({ fans, days }) => (days === 0 ? 0 : fans / days));
}

/** « le week-end », « le dimanche »; null while no day stands clear of the next, or too few fans came. */
export function weekdayPeak(means: readonly number[], fans: number, minimum: number | null): string | null {
  if (minimum === null || fans < minimum) return null;
  const ranked = means.map((mean, day) => ({ mean, day })).sort((a, b) => b.mean - a.mean);
  const [first, second, third] = ranked;
  if (first === undefined || second === undefined || third === undefined) return null;
  const mean = means.reduce((sum, one) => sum + one, 0) / 7;
  // A day level with the next one is not « surtout » anything.
  const clear = (one: { readonly mean: number }, next: { readonly mean: number }) =>
    one.mean * 10 >= next.mean * 11;
  if (Math.min(first.day, second.day) === 5 && Math.max(first.day, second.day) === 6 && clear(second, third))
    return second.mean * 4 > mean * 5 ? 'le week-end' : null;
  const name = WEEKDAY[first.day];
  return first.mean * 4 > mean * 5 && clear(first, second) && name !== undefined ? `le ${name}` : null;
}

/** The places that pour into her channel, as a sentence lists them; null when none does. */
export function feedersOf(read: FanSourcesRead): string | null {
  const places = [
    ...new Set(
      read.lanes
        .filter((lane) => lane.end === 'telegram')
        .flatMap((lane): readonly LinkPlacement[] => lane.places),
    ),
  ];
  return places.length === 0 ? null : listed([...places.map((place) => PLACE_SHORT[place]), 'le canal']);
}
