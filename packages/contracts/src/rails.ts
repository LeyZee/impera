import type { Me } from './team';

/**
 * The table of the CRM's menus (ADR 0024, ADR 0066 § 6), shared by the CRM and the extension: every section a menu
 * can hold, the menu of each role and what its phone keeps on its bar, and the shortcuts the popup offers. One table,
 * so that a screen added to a role's menu is offered by the popup in the same PR, and a shortcut never opens a screen
 * that refuses. The server's refusals stay the real barrier; this only keeps everyone on the screens that are theirs.
 */

/** Every section a menu can hold, by its address (French, like the routes). */
export const CRM_SECTIONS = [
  '/',
  '/aujourdhui',
  '/agenda',
  '/suivi',
  '/entrainer',
  '/planning',
  '/commissions',
  '/ventes',
  '/contenu',
  '/equipe',
  '/paie',
  '/trafic',
  '/creatrices',
  '/publications',
  '/moi',
  '/reglages',
] as const;
export type CrmSection = (typeof CRM_SECTIONS)[number];

/** What a section is called, in the CRM's menu, in a browser tab's title and in the popup. */
export const CRM_SECTION_LABELS: Readonly<Record<CrmSection, string>> = {
  '/': 'Dashboard',
  '/aujourdhui': 'Aujourd’hui',
  '/agenda': 'Agenda',
  '/suivi': 'Suivi',
  '/entrainer': 'Entraîner',
  '/planning': 'Planning',
  '/commissions': 'Commissions',
  '/ventes': 'Ventes',
  '/contenu': 'Contenu',
  '/equipe': 'Équipe',
  '/paie': 'Paie',
  '/trafic': 'Trafic',
  '/creatrices': 'Créatrices',
  '/publications': 'Publications',
  '/moi': 'Moi',
  '/reglages': 'Réglages',
};

export type RailFamily = 'chatting' | 'agency';

/**
 * Which menu an account gets. `operator` is today's operator: no team row, so no team tab. `creator` is a creator in
 * her own space (ADR 0042 § 8).
 */
export type RailKind = 'owner' | 'manager' | 'chatter' | 'operator' | 'creator';

export interface RailPlan {
  /** In the order of ADR 0024, each with its family when the menu has families. */
  readonly sections: readonly (readonly [CrmSection, RailFamily | null])[];
  /** Réglages, apart at the foot of the menu. */
  readonly settings: boolean;
  /** What the phone keeps on its bar first when the menu does not fit in five (ADR 0024, column « Téléphone »). */
  readonly phone: readonly CrmSection[];
  /** What the extension's popup offers, four at most, each in this menu (ADR 0066 § 6). */
  readonly shortcuts: readonly CrmSection[];
  /** A section this menu calls by another name than `CRM_SECTION_LABELS` (Suivi is « À répondre » for the agency). */
  readonly labels?: Readonly<Partial<Record<CrmSection, string>>>;
}

/**
 * Suivi for the owner and an active manager (écran des fans, maquette validée le 27/11): its first screen is « À
 * répondre », the fans who wait or have no agent across every creator they follow. A chatter keeps « Suivi ».
 */
const AGENCY_LABELS = { '/suivi': 'À répondre' } as const;

export const CRM_RAILS: Readonly<Record<RailKind, RailPlan>> = {
  owner: {
    sections: [
      ['/', null],
      // Every fan of a creator (ADR 0124 § 4) is a sub-tab of Suivi, no section of its own (ADR 0134 § 5).
      ['/suivi', 'chatting'],
      ['/entrainer', 'chatting'],
      // Créatrices first: her sheet holds her scripts and her vault, two clicks away (ADR 0149 § 2).
      ['/creatrices', 'agency'],
      // Everything that goes out in public, every network on one screen (ADR 0179): beside her sheet, before the team.
      ['/publications', 'agency'],
      ['/equipe', 'agency'],
      ['/paie', 'agency'],
      // What brings fans: her redirect links first (ADR 0134 § 5, ADR 0149 § 2), out of her sheet's seven tabs.
      ['/trafic', 'agency'],
    ],
    settings: true,
    // Publications takes Équipe's place on the bar: X's comments are posted from the phone (ADR 0179); Équipe under Plus.
    phone: ['/', '/suivi', '/creatrices', '/publications'],
    shortcuts: ['/', '/suivi', '/equipe', '/creatrices'],
    labels: AGENCY_LABELS,
  },
  manager: {
    sections: [
      ['/', null],
      ['/suivi', 'chatting'],
      // The Playground, on the creators of his list: he notes and corrects, the owner files (ADR 0092 § 8).
      ['/entrainer', 'chatting'],
      // The tabs of her sheet a manager may open (ADR 0149 § 1); the others stay the owner's.
      ['/creatrices', 'agency'],
      ['/equipe', 'agency'],
      ['/paie', 'agency'],
      // The agency's screen, the owner's and the manager's (ADR 0121 § 4): a manager reads her links there.
      ['/trafic', 'agency'],
      ['/moi', null],
    ],
    settings: false,
    phone: ['/', '/suivi', '/creatrices', '/equipe'],
    shortcuts: ['/', '/suivi', '/equipe', '/paie'],
    labels: AGENCY_LABELS,
  },
  chatter: {
    sections: [
      ['/aujourdhui', null],
      ['/suivi', null],
      ['/planning', null],
      ['/commissions', null],
      ['/moi', null],
    ],
    settings: false,
    phone: ['/aujourdhui', '/suivi', '/planning', '/commissions'],
    shortcuts: ['/aujourdhui', '/suivi', '/planning', '/commissions'],
  },
  // No Entraîner for an operator nor a creator: the playground is the owner's alone on the server
  // (`requireRole('owner')`), and a tab never leads to a screen that can only refuse. Nor Réglages: every page of it
  // is the owner's, and the appearance lives in the account's menu (NAV-03, NAV-18).
  operator: {
    sections: [
      ['/', null],
      ['/suivi', 'chatting'],
      ['/creatrices', 'agency'],
    ],
    settings: false,
    phone: ['/', '/suivi', '/creatrices'],
    shortcuts: ['/', '/suivi', '/creatrices'],
  },
  // Agenda holds her tasks and dispos (CR-05); Ventes her fans first, then her earnings and her sales (CR-04); Contenu
  // what she is asked for and what she drops (CR-06 d, ADR 0055 § 8); her persona lives in Moi. Five: all on the bar.
  creator: {
    sections: [
      ['/aujourdhui', null],
      ['/agenda', null],
      ['/ventes', null],
      ['/contenu', null],
      ['/moi', null],
    ],
    settings: false,
    phone: ['/aujourdhui', '/agenda', '/ventes', '/contenu', '/moi'],
    shortcuts: ['/aujourdhui', '/agenda', '/ventes', '/moi'],
  },
};

/** What a menu calls a section: its own word when it has one, the shared one otherwise. */
export function crmSectionLabel(kind: RailKind, section: CrmSection): string {
  return CRM_RAILS[kind].labels?.[section] ?? CRM_SECTION_LABELS[section];
}

/** The popup shows four shortcuts at most (ADR 0066 § 6). */
export const POPUP_SHORTCUTS_MAX = 4;

/**
 * The owner gets his menu; a manager gets his while his scope is `agency`; any other team member, a manager on leave
 * included, gets the chatter's, as his scope does. An operator without a team row keeps today's menu; a creator gets
 * her own space's.
 */
export function railKindOf(me: Pick<Me, 'role' | 'teamScope' | 'team'>): RailKind {
  if (me.role === 'owner') return 'owner';
  if (me.role === 'creator') return 'creator';
  if (me.teamScope === 'agency') return 'manager';
  if (me.team !== null) return 'chatter';
  return 'operator';
}
