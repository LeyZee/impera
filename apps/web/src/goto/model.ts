import {
  viewAsRefusal,
  type CreatorSummary,
  type FanGotoItem,
  type Me,
  type TeamMember,
} from '@impera/contracts';

import { gotoPlaces, type GotoPlace } from './places';

import type { NavItem } from '@/shell/nav';

/**
 * « Aller à… » (L07-19, maquette validée le 04/12): what the palette proposes for what is typed. Pure: the screen gives
 * what it read (her creators, the team, the rail's pages, the fans the server found) and gets the groups to show.
 * Nothing here widens what an account reads: every list comes from an endpoint that already applies its rules, and
 * « Voir comme » rows are kept only where `viewAsRefusal` lets the viewer in (absent otherwise, never greyed).
 */

export type GotoKind = 'creator' | 'fan' | 'member' | 'page' | 'viewAs';

export interface GotoRow {
  /** Unique across the palette. */
  readonly key: string;
  readonly kind: GotoKind;
  readonly label: string;
  /** The second line, in faint ink; `null` for none. */
  readonly detail: string | null;
  /** The address it opens; a « Voir comme » row opens its confirmation instead. */
  readonly href: string | null;
  /** The member a « Voir comme » row opens. */
  readonly memberId: string | null;
  /** The page's own icon in the rail. */
  readonly page: NavItem | null;
}

export interface GotoGroup {
  readonly kind: GotoKind | 'recent';
  readonly title: string;
  readonly rows: readonly GotoRow[];
  /** All the rows found, of which `rows` are the first ones shown. */
  readonly total: number;
}

/** How many rows a group shows before « Voir les N ». */
export const GOTO_ROWS_SHOWN = 3;
/** How many recents a device keeps. */
export const GOTO_RECENTS_KEPT = 5;

const TITLES: Readonly<Record<GotoKind, string>> = {
  creator: 'Créatrices',
  fan: 'Fans',
  member: 'Équipe',
  page: 'Pages',
  viewAs: 'Voir comme',
};

/** Lower case, without accents: « Élodie » is found by « elo ». */
export function folded(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .trim();
}

/** Whether a name answers what is typed; a name starting with it comes before one that only holds it. */
function rank(name: string, typed: string): number | null {
  const at = folded(name).indexOf(typed);
  if (at < 0) return null;
  return at === 0 ? 0 : 1;
}

function matching<T>(items: readonly T[], name: (item: T) => string, typed: string): T[] {
  return items
    .map((item) => ({ item, rank: rank(name(item), typed) }))
    .filter((one): one is { item: T; rank: number } => one.rank !== null)
    .sort((a, b) => a.rank - b.rank)
    .map(({ item }) => item);
}

const query = (params: Readonly<Record<string, string>>): string => new URLSearchParams(params).toString();

export const creatorRow = (creator: CreatorSummary): GotoRow => ({
  key: `creator:${creator.id}`,
  kind: 'creator',
  label: creator.displayName,
  detail: 'Sa fiche',
  href: `/creatrices?${query({ creatrice: creator.id })}`,
  memberId: null,
  page: null,
});

const ROLE_NAMES = { chatter: 'Chatteur', manager: 'Manager' } as const;

export const memberRow = (member: TeamMember): GotoRow => ({
  key: `member:${member.id}`,
  kind: 'member',
  label: member.displayName,
  detail: ROLE_NAMES[member.teamRole],
  href: `/equipe/membres?${query(
    member.teamRole === 'manager' ? { onglet: 'managers', membre: member.id } : { membre: member.id },
  )}`,
  memberId: null,
  page: null,
});

export const pageRow = (item: NavItem): GotoRow => ({
  key: `page:${item.to}`,
  kind: 'page',
  label: item.label,
  detail: null,
  href: item.to,
  memberId: null,
  page: item,
});

const placeRow = (place: GotoPlace): GotoRow => ({
  key: place.key,
  kind: 'page',
  label: place.label,
  detail: place.detail,
  href: place.href,
  memberId: null,
  page: place.page,
});

/** From this many letters, a page also answers to its other words: one or two would bring up half the app. */
const WORDS_FROM = 3;

/**
 * The pages for what is typed: the menu's entries, then the screens inside them, by name first (one that starts with it
 * before one that holds it), then those that answer to another word (« facture », « taux »).
 */
function pageRows(typed: string, sources: GotoSources): GotoRow[] {
  const places = gotoPlaces(sources.viewer, sources.pages, sources.creators);
  const named = matching([...sources.pages.map(pageRow), ...places.map(placeRow)], (row) => row.label, typed);
  if (typed.length < WORDS_FROM) return named;
  const found = new Set(named.map((row) => row.key));
  const answering = places.filter(
    (place) => !found.has(place.key) && place.words.some((word) => folded(word).startsWith(typed)),
  );
  return [...named, ...answering.map(placeRow)];
}

/** A fan opens on her conversation when there is one, otherwise on the creator's fans. */
function fanRow(fan: FanGotoItem, creators: readonly CreatorSummary[]): GotoRow {
  const creator = creators.find((one) => one.id === fan.creatorId)?.displayName;
  return {
    key: `fan:${fan.fanId}`,
    kind: 'fan',
    label: fan.displayName,
    detail: creator === undefined ? null : `Fan de ${creator}`,
    href:
      fan.conversationId === null
        ? `/creatrices?${query({ onglet: 'fans', creatrice: fan.creatorId })}`
        : `/suivi/conversations?${query({ conversation: fan.conversationId, creatrice: fan.creatorId })}`,
    memberId: null,
    page: null,
  };
}

/** The members whose screen this account may see, in the server's own rule. */
export function viewableMembers(viewer: Me, members: readonly TeamMember[]): TeamMember[] {
  return members.filter(
    (member) =>
      viewAsRefusal({
        viewer: { userId: viewer.id, scope: viewer.teamScope, creatorIds: viewer.creatorIds },
        target: {
          userId: member.userId,
          role: 'operator',
          team: { role: member.teamRole, status: member.status },
          creatorIds: member.creatorIds,
        },
      }) === null,
  );
}

function group(kind: GotoKind, rows: readonly GotoRow[], open: boolean): GotoGroup | null {
  if (rows.length === 0) return null;
  return {
    kind,
    title: TITLES[kind],
    rows: open ? rows : rows.slice(0, GOTO_ROWS_SHOWN),
    total: rows.length,
  };
}

export interface GotoSources {
  readonly viewer: Me;
  readonly creators: readonly CreatorSummary[];
  readonly members: readonly TeamMember[];
  readonly pages: readonly NavItem[];
  /** The fans the server found for what is typed (a few per creator); empty below its minimum length. */
  readonly fans: readonly FanGotoItem[];
  readonly recents: readonly GotoRow[];
}

/** The groups for what is typed, in the order of the maquette; with nothing typed, the recents, then the pages. */
export function gotoGroups(
  typedRaw: string,
  sources: GotoSources,
  opened: ReadonlySet<GotoKind> = new Set(),
): GotoGroup[] {
  const typed = folded(typedRaw);
  if (typed === '') {
    const recents: GotoGroup | null =
      sources.recents.length === 0
        ? null
        : { kind: 'recent', title: 'Récents', rows: sources.recents, total: sources.recents.length };
    const pages = group('page', sources.pages.map(pageRow), true);
    return [recents, pages].filter((one): one is GotoGroup => one !== null);
  }
  const viewAs = matching(viewableMembers(sources.viewer, sources.members), (m) => m.displayName, typed).map(
    (member): GotoRow => ({
      key: `viewAs:${member.id}`,
      kind: 'viewAs',
      label: `Voir comme ${member.displayName}`,
      detail: 'Lecture seule, écrit au journal de Sécurité',
      href: null,
      memberId: member.id,
      page: null,
    }),
  );
  return [
    group(
      'creator',
      matching(sources.creators, (c) => c.displayName, typed).map(creatorRow),
      opened.has('creator'),
    ),
    group(
      'fan',
      sources.fans.map((fan) => fanRow(fan, sources.creators)),
      opened.has('fan'),
    ),
    group(
      'member',
      matching(sources.members, (m) => m.displayName, typed).map(memberRow),
      opened.has('member'),
    ),
    group('page', pageRows(typed, sources), opened.has('page')),
    group('viewAs', viewAs, opened.has('viewAs')),
  ].filter((one): one is GotoGroup => one !== null);
}

/** The rows in the order the arrows walk them. */
export const flatRows = (groups: readonly GotoGroup[]): GotoRow[] => groups.flatMap((one) => one.rows);
