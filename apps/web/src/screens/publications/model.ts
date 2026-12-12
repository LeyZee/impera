import type {
  Publication,
  PublicationKind,
  PublicationNetwork,
  PublicationsToday,
  PublicationsVerdict,
} from '@impera/contracts';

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

/** « Ce soir », « Aujourd’hui », « Demain », « Samedi 6 décembre »: where a publication sits in À faire, in the reader's day. */
export function groupOf(at: string, zone: string, now: Date): string {
  const today = dayOf(now, zone);
  const day = dayOf(at, zone);
  if (day === today) return minuteOf(at, zone) >= 18 * 60 ? 'Ce soir' : 'Aujourd’hui';
  if (day === addDays(today, 1)) return 'Demain';
  return capital(longDay(day));
}

/** The publications in their groups, in order. */
export function grouped(
  publications: readonly Publication[],
  zone: string,
  now: Date,
): { readonly label: string; readonly publications: readonly Publication[] }[] {
  const groups: { label: string; publications: Publication[] }[] = [];
  for (const publication of publications) {
    const label = groupOf(publication.at, zone, now);
    const last = groups.at(-1);
    if (last?.label === label) last.publications.push(publication);
    else groups.push({ label, publications: [publication] });
  }
  return groups;
}

const count = (n: number, one: string, many: string): string => `${String(n)} ${n === 1 ? one : many}`;

export interface VerdictWords {
  /** `calm`: grey, nothing to judge (nothing wired, nothing planned): never green over an empty day (RF-11). */
  readonly tone: 'bad' | 'warn' | 'ok' | 'calm';
  readonly text: string;
  readonly sub: string | null;
}

/**
 * The verdict at the top of À faire in words (decided by the server, ADR 0181), in the reader's hour. The participle
 * never follows its object: the sentence reads the same for a post and a story.
 */
export function verdictWords(view: PublicationsToday, zone: string): VerdictWords {
  const verdict: PublicationsVerdict = view.verdict;
  const focus = [...view.toReview, ...view.today].find((one) => one.id === verdict.focusId);
  const others = verdict.toReview - 1;
  const othersLine =
    others > 0
      ? `${count(others, 'autre publication', 'autres publications')} à relire d’ici demain soir.`
      : null;
  switch (verdict.reason) {
    case 'leaves_soon_unread':
      return {
        tone: 'bad',
        text:
          focus === undefined
            ? 'Une publication part bientôt sans relecture.'
            : `Personne n’a encore relu ${nounOf(focus)} de ${focus.creatorName}, qui part à ${clockAt(focus.at, zone)}.`,
        sub: ['Sans relecture, la publication part quand même à son heure.', othersLine]
          .filter(Boolean)
          .join(' '),
      };
    case 'failed':
      return {
        tone: 'bad',
        text:
          focus === undefined
            ? 'Une publication n’a pas pu partir aujourd’hui.'
            : `${capital(nounOf(focus))} de ${focus.creatorName} de ${clockAt(focus.at, zone)} n’a pas pu partir.`,
        sub: focus?.reason ?? null,
      };
    case 'unread_ahead':
      return {
        tone: 'warn',
        text: `${count(verdict.toReview, 'publication', 'publications')} à relire d’ici demain soir.`,
        sub:
          focus === undefined
            ? null
            : `La première part à ${clockAt(focus.at, zone)}. Sans relecture, chacune part quand même à son heure.`,
      };
    case 'skipped':
      return {
        tone: 'warn',
        text:
          focus === undefined
            ? 'Une publication n’est pas partie aujourd’hui.'
            : `Rien n’est parti pour ${nounOf(focus)} de ${focus.creatorName} de ${clockAt(focus.at, zone)}.`,
        sub: focus?.reason ?? null,
      };
    case 'all_read':
      // Green says something is ready (recette finale 12/12, RF-11): with no publication wired, or none planned, the
      // verdict says so in grey; the line under the screen names the networks still to wire.
      if (view.upcoming.length === 0)
        return view.networks.some((one) => one.wired)
          ? { tone: 'calm', text: 'Rien de prévu d’ici demain soir.', sub: null }
          : { tone: 'calm', text: 'Aucune publication n’est encore branchée.', sub: null };
      return {
        tone: 'ok',
        text: 'Tout est prêt jusqu’à demain soir.',
        sub:
          view.upcoming.length === 1
            ? 'Rien à relire. 1 publication part seule, déjà relue.'
            : `Rien à relire. ${String(view.upcoming.length)} publications partent seules, déjà relues.`,
      };
  }
}

/** The networks not wired yet, said in one line under the screen: never an empty block per network. */
export function notWiredLine(networks: PublicationsToday['networks']): string | null {
  const names = networks.filter((one) => !one.wired).map((one) => NETWORK_NAME[one.network]);
  if (names.length === 0) return null;
  if (names.length === 1) return `${names[0] ?? ''} arrive ici dès que sa publication est branchée.`;
  return `${names.slice(0, -1).join(', ')} et ${names.at(-1) ?? ''} arrivent ici dès que leur publication est branchée.`;
}

/** The days of a week, Monday first. */
export const daysOf = (monday: string): string[] => Array.from({ length: 7 }, (_, i) => addDays(monday, i));
