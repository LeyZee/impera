import {
  CRM_RAILS,
  CRM_SECTION_LABELS,
  CRM_SECTIONS,
  awaitsTeamRecord,
  crmSectionLabel,
  railKindOf,
  type CrmSection,
  type Me,
  type RailFamily,
  type RailKind,
  WITHOUT_TEAM_RECORD,
} from '@impera/contracts';

import type { NavIconName } from './NavIcon';

/**
 * The rail of each role (ADR 0024): who sees which section, in which order, and what the phone keeps on its bar. A
 * pure function of `/v1/me`, so « Voir comme » (EQ-19) only has to hand it another `Me`. The server's refusals stay
 * the real barrier; this only keeps everyone from landing on a screen that is not theirs.
 */

/** Every section a rail can hold, by its address: the table shared with the extension (ADR 0066 § 6). */
export const SECTIONS = CRM_SECTIONS;
export type Section = CrmSection;

/** The sections whose screen exists: a tab appears only then, never empty nor greyed out (ADR 0024). */
export const READY_SECTIONS = [
  '/',
  '/aujourdhui',
  '/semaine',
  '/lyah',
  '/suivi',
  '/planning',
  '/commissions',
  '/chiffres',
  '/contenu',
  '/equipe',
  '/paie',
  '/creatrices',
  '/publications',
  '/moi',
  '/reglages',
] as const;
export type ReadySection = (typeof READY_SECTIONS)[number];

export type Family = RailFamily;

export const FAMILY_LABELS: Readonly<Record<Family, string>> = { chatting: 'Chatting', agency: 'Agence' };

export interface NavItem {
  readonly to: ReadySection;
  readonly label: string;
  readonly icon: NavIconName;
  readonly family: Family | null;
}

const ICONS: Readonly<Record<Section, NavIconName>> = {
  '/': 'dashboard',
  '/aujourdhui': 'today',
  // Each entry its own icon (navigation validée le 06/12): her week is a checked list, not the shifts' calendar.
  '/semaine': 'week',
  '/lyah': 'lyah',
  '/suivi': 'tracking',
  '/planning': 'planning',
  '/commissions': 'pay',
  // Her figures are no pay: a rising curve, not the Dashboard's bars.
  '/chiffres': 'figures',
  '/contenu': 'content',
  '/equipe': 'team',
  '/paie': 'pay',
  '/creatrices': 'creators',
  '/publications': 'publish',
  '/moi': 'me',
  '/reglages': 'settings',
};

const itemOf = (section: Section): { readonly label: string; readonly icon: NavIconName } => ({
  label: CRM_SECTION_LABELS[section],
  icon: ICONS[section],
});

export { railKindOf, type RailKind };

/** The phone shows five places at most: four sections and « Plus » once there are more. */
const PHONE_SLOTS = 5;

/** A rail laid out over any sections, ready or not: the rules alone, so they can be tested ahead of the screens. */
export interface RailLayout {
  readonly sections: readonly (readonly [Section, Family | null])[];
  readonly settings: boolean;
  /** The families that get a heading: those with two tabs or more, so a lone tab is not titled. */
  readonly headed: ReadonlySet<Family>;
  /** On the phone, the sections that go under « Plus »; empty when everything fits on the bar. */
  readonly more: ReadonlySet<Section>;
}

export function layoutRail(kind: RailKind, ready: (section: Section) => boolean): RailLayout {
  const plan = CRM_RAILS[kind];
  const sections = plan.sections.filter(([to]) => ready(to));
  const settings = plan.settings && ready('/reglages');
  const all: Section[] = sections.map(([to]) => to);
  if (settings) all.push('/reglages');

  const counts = new Map<Family, number>();
  for (const [, family] of sections) if (family !== null) counts.set(family, (counts.get(family) ?? 0) + 1);
  const headed = new Set([...counts].filter(([, count]) => count > 1).map(([family]) => family));

  const more = new Set<Section>();
  if (all.length > PHONE_SLOTS) {
    const kept = [
      ...all.filter((to) => plan.phone.includes(to)),
      ...all.filter((to) => !plan.phone.includes(to)),
    ];
    const bar = new Set(kept.slice(0, PHONE_SLOTS - 1));
    for (const to of all) if (!bar.has(to)) more.add(to);
  }
  return { sections, settings, headed, more };
}

export function isReady(section: Section): section is ReadySection {
  return READY_SECTIONS.some((ready) => ready === section);
}

export interface Rail {
  readonly kind: RailKind;
  /** The rail's tabs, in order, without Réglages. */
  readonly items: readonly NavItem[];
  readonly settings: NavItem | null;
  /** Where a signed-in account lands, and where a forbidden address sends it back: its first tab. */
  readonly home: ReadySection;
  readonly headed: ReadonlySet<Family>;
  /** On the phone, the tabs under « Plus ». */
  readonly more: ReadonlySet<ReadySection>;
  /**
   * Whether the phone's bar ends with « Plus »: only when tabs overflow, or when the rail has no Moi to hold the
   * appearance, the notifications and the way out (D-03: then they live in Moi › Préférences, never twice).
   */
  readonly phoneMenu: boolean;
}

/** The rail of the signed-in account, with the screens that exist today. */
export function railOf(me: Me): Rail {
  const kind = railKindOf(me);
  // An account without a team record keeps Aujourd'hui, Messages and Moi only (recette finale 12/12, RF-50).
  const kept = awaitsTeamRecord(me) ? WITHOUT_TEAM_RECORD : null;
  const layout = layoutRail(kind, (section) => isReady(section) && (kept === null || kept.includes(section)));
  const item = (to: ReadySection, family: Family | null): NavItem => ({
    to,
    family,
    ...itemOf(to),
    label: crmSectionLabel(kind, to),
  });
  const items: NavItem[] = [];
  for (const [to, family] of layout.sections) if (isReady(to)) items.push(item(to, family));
  const settings = layout.settings ? item('/reglages', null) : null;
  return {
    kind,
    items,
    settings,
    home: items[0]?.to ?? '/suivi',
    headed: layout.headed,
    more: new Set([...layout.more].filter(isReady)),
    phoneMenu: layout.more.size > 0 || !items.some((one) => one.to === '/moi'),
  };
}

/** The section an address belongs to, whatever the screen inside it; `null` outside every section. */
export function sectionOf(pathname: string): Section | null {
  const first = `/${pathname.split('/')[1] ?? ''}`;
  return SECTIONS.find((section) => section === first) ?? null;
}

/** « Ta semaine », the owner's weekly review (ADR 0194): no entry of its own in the rail, a card of the Aperçu. */
export const WEEKLY_REVIEW_PATH = '/la-semaine';

/**
 * The person's guide (« Aide »), outside every tab since the names of 06/12: the owner's, a manager's, a chatter's or a
 * creator's by the rail's kind, reached from the account's menu and from Moi › Compte.
 */
export const HELP_PATH = '/aide';

/** Pages outside the rail that Moi › Préférences leads to (recette 11/11, CHA-26, CRE-28). */
const OFF_RAIL_OF_MOI: ReadonlySet<string> = new Set([
  '/notifications',
  HELP_PATH,
  '/aide/installer',
  '/aide/extension',
  '/extension/lier',
]);

/** The guides (recette visuelle 16/11, T9): under Moi for whoever has it, under Réglages for the owner. */
const GUIDES: ReadonlySet<string> = new Set([
  HELP_PATH,
  '/aide/installer',
  '/aide/extension',
  '/extension/lier',
  '/aide/reveal',
]);

/**
 * The tab lit for an address of no section: Moi for those pages, when the rail holds it; Réglages for a guide on a rail
 * without Moi that holds Réglages (the owner's); the tab a page is entered from; none otherwise. Lit only: the route guard and the stage keep
 * `sectionOf`.
 */
export function offRailSectionOf(pathname: string, rail: Rail): Section | null {
  const path = pathname.replace(/\/+$/u, '');
  if (OFF_RAIL_OF_MOI.has(path) && canOpen(rail, '/moi')) return '/moi';
  if (GUIDES.has(path) && !canOpen(rail, '/moi') && canOpen(rail, '/reglages')) return '/reglages';
  // Her fans' orders are entered from her week, whose address moved without them (navigation du 06/12).
  if (path.startsWith('/agenda/') && canOpen(rail, '/semaine')) return '/semaine';
  // « Ta semaine » is entered from the Dashboard's Aperçu (ADR 0194 § 5): the Dashboard stays lit.
  if (path === WEEKLY_REVIEW_PATH) return '/';
  // A release is entered from Diffusion by the owner, from the Dashboard's « À toi » by a manager (ADR 0205 § 3).
  if (RELEASE_PAGE.test(path)) return canOpen(rail, '/publications') ? '/publications' : '/';
  return null;
}

/** What a section is called, in the rail and in the tab's title. */
export function sectionLabel(section: Section): string {
  return CRM_SECTION_LABELS[section];
}

/** « au Dashboard », « à Aujourd’hui »: where a way back leads, in a sentence. */
export function toSection(section: Section): string {
  return section === '/' ? `au ${sectionLabel(section)}` : `à ${sectionLabel(section)}`;
}

/** What a section is called on this rail: its own label (Suivi is « À répondre » for the agency), else its name. */
export function railLabel(rail: Rail, section: Section): string {
  return rail.items.find((item) => item.to === section)?.label ?? sectionLabel(section);
}

/**
 * The screens inside a section, by address: the names of their sub-tabs, and of the browser tab's title, which says
 * « Rapports · Équipe » so that Équipe › Rapports and Équipe › Planning read apart (NAV-12).
 */
const SCREENS = {
  '/chiffres/fans': 'Fans',
  '/contenu/coffre': 'Mon coffre',
  '/publications/a-faire': 'À publier',
  '/publications/semaine': 'Calendrier',
  '/publications/liens': 'Sources',
  '/publications/essayer': 'Essayer un post',
  '/creatrices/structures': 'Structures',
  // The agency's Messages open on « À répondre »; its conversations are « Toutes » (noms validés le 06/12). A chatter's
  // Messages open on his conversations, « À répondre » for him too.
  '/suivi': 'À répondre',
  '/suivi/conversations': 'Toutes',
  '/suivi/fans': 'Fans',
  '/suivi/alertes': 'Alertes',
  '/equipe/planning': 'Planning',
  '/equipe/rapports': 'Rapports',
  '/equipe/membres': 'Membres',
  '/equipe/reveal': 'Comptes Reveal',
  '/equipe/annonces': 'Annonces',
  '/paie/quinzaine': 'Quinzaine',
  '/paie/releves': 'Relevés',
  '/paie/primes-malus': 'Primes et malus',
  '/paie/objectifs': 'Objectifs',
  '/paie/factures': 'Factures',
  '/paie/exports': 'Exports',
  // « Playground », the team's word: « Chatting » names only the menu's family (Charles, 04/12, L07-07).
  '/lyah/apercu': 'Aperçu',
  '/lyah/a-relire': 'À relire',
  '/lyah/playground': 'Playground',
  '/lyah/cout': 'Coût',
  '/commissions/factures': 'Factures',
  '/moi/profil': 'Profil',
  '/moi/bilan': 'Mon bilan',
  '/moi/trophees': 'Trophées',
  '/moi/dossier': 'Dossier',
  '/moi/liens': 'Liens',
  '/moi/factures': 'Mes factures',
  '/moi/calendrier': 'Calendrier',
  '/moi/compte': 'Compte',
  '/reglages/modeles-ia': 'Modèles et budget',
  '/reglages/ventes': 'Plateformes',
  '/reglages/agents-connectes': 'Assistants connectés',
  '/reglages/alertes': 'Qui prévenir',
  '/reglages/telegram': 'Bots Telegram',
  '/reglages/regles-de-paie': 'Règles de paie',
  '/reglages/facturation': 'Facturation',
  '/reglages/sauvegardes': 'Sauvegardes',
  '/reglages/securite': 'Sécurité',
} as const;
export type ScreenPath = keyof typeof SCREENS;

/**
 * Where an account finds its own sessions and backup codes (SEC-04), from its menu: the owner in Réglages, a manager or
 * a chatter or a creator in Moi; a page outside the rail for a menu without Moi.
 */
export const ACCOUNT_SECURITY = '/compte/securite';
export function securityPathOf(me: Me): '/reglages/securite' | '/moi/compte' | typeof ACCOUNT_SECURITY {
  if (me.role === 'owner') return '/reglages/securite';
  return canOpen(railOf(me), '/moi') ? '/moi/compte' : ACCOUNT_SECURITY;
}

/** The name of a screen inside its section, for its sub-tab. */
export const screenLabel = (to: ScreenPath): string => SCREENS[to];

const SCREEN_NAMES: ReadonlySet<string> = new Set(Object.values(SCREENS));

/** Whether a title is a sub-tab's name: a screen that titles itself by its tab (L07-06), not by its section. */
export const isScreenName = (title: string): boolean => SCREEN_NAMES.has(title);

const SCREEN_TITLES: ReadonlyMap<string, string> = new Map(Object.entries(SCREENS));

/** Pages outside the rail: help and the account's notifications (CR-01), its security (SEC-04). */
const OFF_RAIL_TITLES: ReadonlyMap<string, string> = new Map([
  ['/aide/installer', 'Installer Impera'],
  ['/aide/extension', 'Installer l’extension'],
  ['/extension/lier', 'Relier l’extension'],
  ['/aide/reveal', 'Reconnecter Reveal'],
  ['/notifications', 'Notifications'],
  [HELP_PATH, 'Aide'],
  [WEEKLY_REVIEW_PATH, 'Ta semaine'],
  [ACCOUNT_SECURITY, 'Sécurité'],
]);

/** A release's own page, and the one that schedules it; the counts read them by their pattern. */
const RELEASE_PAGE = /^\/sorties\/[^/]+(\/programmer)?$/u;
const releaseTitle = (path: string): string | undefined => {
  const page = RELEASE_PAGE.exec(path);
  if (page === null) return undefined;
  return page[1] === undefined ? 'Sortie' : 'Programmer dans Reveal';
};

const MEMBER_FILE = /^\/equipe\/membres\/[^/]+\/dossier$/u;

/**
 * The browser tab's title: the screen, its section, then the app; « Page introuvable » outside every screen. The
 * section is said as the menu says it (`label`, « À répondre » for the agency, L07-05).
 */
export function documentTitle(pathname: string, section: Section | null, label?: string): string {
  const bare = pathname.replace(/\/+$/u, '');
  const offRail = OFF_RAIL_TITLES.get(bare) ?? releaseTitle(bare);
  if (offRail !== undefined) return `${offRail} · Impera`;
  if (section === null) return 'Page introuvable · Impera';
  const path = pathname.replace(/\/+$/u, '');
  // A section's own page is no screen of its own: « Suivi · Impera », not « Conversations · Suivi ».
  // A member's file has an id in its address: « Dossier · Équipe », as Moi › Dossier reads « Dossier · Moi » (EXT-04).
  const screen =
    path === section
      ? undefined
      : (SCREEN_TITLES.get(path) ?? (MEMBER_FILE.test(path) ? 'Dossier' : undefined));
  return `${screen === undefined ? '' : `${screen} · `}${label ?? sectionLabel(section)} · Impera`;
}

/**
 * The browser tab's title on a creator's sheet: its tab and her name before Créatrices, so that the history and two
 * open sheets read apart (NAV-06). Set by the sheet itself, which alone knows her name.
 */
export function creatorSheetTitle(sheet: { readonly tab: string; readonly name: string } | null): string {
  const list = documentTitle('/creatrices', '/creatrices');
  return sheet === null ? list : `${sheet.tab} · ${sheet.name} · ${list}`;
}

/** Whether the rail holds the section: what the route guard asks before every screen. */
export function canOpen(rail: Rail, section: Section): boolean {
  return [...rail.items, ...(rail.settings === null ? [] : [rail.settings])].some(({ to }) => to === section);
}
