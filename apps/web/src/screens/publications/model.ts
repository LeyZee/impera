import type { Publication, PublicationKind, PublicationNetwork, PublicationsToday } from '@impera/contracts';

import { addDays, clockAt, dayOf, longDay, minuteOf } from '@/scheduling/time';

/** A network's name, beside its tile (the tile never carries a meaning alone: Design, 03/12). */
export const NETWORK_NAME: Readonly<Record<PublicationNetwork, string>> = {
  reveal: 'Reveal',
  instagram: 'Instagram',
  x: 'X',
  telegram: 'Telegram',
};

/** What it is on its network, after its name: « Telegram · canal ». */
export const KIND_NAME: Readonly<Record<PublicationKind, string>> = {
  feed: 'feed abonnés',
  feed_video: 'feed vidéo',
  story: 'story',
  mass_dm: 'Mass DM',
  post: 'post',
  carousel: 'carrousel',
  reel: 'reel',
  channel_post: 'canal',
};

/** « Telegram · canal », « Reveal · story », « X »: a post of X is X alone. */
export function placeOf(publication: Pick<Publication, 'network' | 'kind'>): string {
  if (publication.network === 'x' && publication.kind === 'post') return NETWORK_NAME.x;
  return `${NETWORK_NAME[publication.network]} · ${KIND_NAME[publication.kind]}`;
}

/** The thing itself, in a sentence: « le post Telegram », « la story Reveal ». */
const NOUN: Readonly<Record<PublicationKind, string>> = {
  feed: 'le post du feed',
  feed_video: 'la vidéo du feed',
  story: 'la story',
  mass_dm: 'le Mass DM',
  post: 'le post',
  carousel: 'le carrousel',
  reel: 'le reel',
  channel_post: 'le post',
};
export const nounOf = (publication: Pick<Publication, 'network' | 'kind'>): string =>
  `${NOUN[publication.kind]} ${NETWORK_NAME[publication.network]}`;

const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

/** « ce soir 21 h », « demain 9 h », « samedi 6 décembre 18 h »: when a publication leaves, in the reader's day. */
export function whenOf(at: string, zone: string, now: Date): string {
  const today = dayOf(now, zone);
  const day = dayOf(at, zone);
  const named =
    day === today
      ? minuteOf(at, zone) >= 18 * 60
        ? 'ce soir'
        : 'aujourd’hui'
      : day === addDays(today, 1)
        ? 'demain'
        : longDay(day);
  return `${named} ${clockAt(at, zone)}`;
}

/** « 3 publications partent d’ici demain soir »: the answer of À publier. */
export const toReadLine = (n: number): string =>
  n === 1 ? 'Une publication part d’ici demain soir' : `${String(n)} publications partent d’ici demain soir`;

/**
 * What did not leave today, said above what is to read; null when all went out. Read in today's own list, never in the
 * verdict alone: the verdict names one thing, and a publication to read soon there hides one the network refused.
 */
export function troubleOf(
  view: PublicationsToday,
  zone: string,
): { readonly tone: 'danger' | 'warn'; readonly text: string; readonly reason: string | null } | null {
  const of = (state: 'failed' | 'skipped') => view.today.filter((one) => one.state === state);
  const failed = of('failed');
  const skipped = of('skipped');
  const { reason } = view.verdict;
  const refused = failed.length > 0 || (reason === 'failed' && skipped.length === 0);
  if (!refused && skipped.length === 0 && reason !== 'skipped') return null;
  const held = refused ? failed : skipped;
  const tone = refused ? 'danger' : 'warn';
  const [first] = held;
  if (first === undefined)
    return {
      tone,
      text: refused
        ? 'Une publication n’a pas pu partir aujourd’hui.'
        : 'Une publication n’est pas partie aujourd’hui.',
      reason: null,
    };
  // Several: how many, and their reason when it is the same for all.
  if (held.length > 1)
    return {
      tone,
      text: `${String(held.length)} publications ${refused ? 'n’ont pas pu partir' : 'ne sont pas parties'} aujourd’hui.`,
      reason: held.every((one) => one.reason === first.reason) ? first.reason : null,
    };
  const which = `${nounOf(first)} de ${first.creatorName} de ${clockAt(first.at, zone)}`;
  return {
    tone,
    text: refused ? `${capital(which)} n’a pas pu partir.` : `Rien n’est parti pour ${which}.`,
    reason: first.reason,
  };
}

/** Nothing to read, in one sentence: no network wired, nothing planned, or all of it read already (RF-11). */
export function nothingToReadLine(view: PublicationsToday): string {
  if (!view.networks.some((one) => one.wired)) return 'Aucune publication n’est encore branchée';
  const read = view.upcoming.length;
  if (read === 0) return 'Rien ne part d’ici demain soir';
  return `Tout est relu jusqu’à demain soir, ${read === 1 ? 'une publication part seule' : `${String(read)} publications partent seules`}`;
}

/** The networks not wired yet, said in one line under the screen: never an empty block per network. */
export function notWiredLine(networks: PublicationsToday['networks']): string | null {
  const names = networks
    .filter((one) => !one.wired && one.network !== 'reveal')
    .map((one) => NETWORK_NAME[one.network]);
  if (names.length === 0) return null;
  if (names.length === 1) return `${names[0] ?? ''} arrive ici dès que sa publication est branchée.`;
  return `${names.slice(0, -1).join(', ')} et ${names.at(-1) ?? ''} arrivent ici dès que leur publication est branchée.`;
}

/** How the week stands, in one line: « 14 publications, 4 déjà parties ». */
export function weekLine(publications: readonly Publication[]): string {
  const n = publications.length;
  const gone = publications.filter((one) => one.state === 'sent').length;
  const total = `${String(n)} ${n > 1 ? 'publications' : 'publication'}`;
  if (gone === 0) return total;
  return gone === n
    ? `${total}, ${n > 1 ? 'toutes parties' : 'déjà partie'}`
    : `${total}, ${String(gone)} déjà ${gone > 1 ? 'parties' : 'partie'}`;
}

/** The days of a week, Monday first. */
export const daysOf = (monday: string): string[] => Array.from({ length: 7 }, (_, i) => addDays(monday, i));
