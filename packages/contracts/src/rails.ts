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
export type CrmSection = (typeof CRM_SECTIONS)[number];

/** What a section is called, in the CRM's menu, in a browser tab's title and in the popup. */
export const CRM_SECTION_LABELS: Readonly<Record<CrmSection, string>> = {
  '/': 'Dashboard',
  '/aujourdhui': 'Aujourd’hui',
  '/semaine': 'Semaine',
  '/lyah': 'Lyah',
  // One name for every role (navigation validée le 06/12): the fans who wait, every conversation, the alerts.
  '/suivi': 'Messages',
  '/planning': 'Planning',
  '/commissions': 'Commissions',
  '/chiffres': 'Chiffres',
  '/contenu': 'Contenu',
  '/equipe': 'Équipe',
  '/paie': 'Paie',
  '/creatrices': 'Créatrices',
  // Everything that goes out in public and the links that bring fans back (navigation validée le 06/12).
  '/publications': 'Diffusion',
  '/moi': 'Moi',
  '/reglages': 'Réglages',
};

export type RailFamily = 'chatting' | 'agency';

/**
 * Which menu an account gets: the four roles of the agency (Charles, 04/12/2026), no other. `creator` is a creator in
 * her own space (ADR 0042 § 8).
 */
export type RailKind = 'owner' | 'manager' | 'chatter' | 'creator';

export interface RailPlan {
  /** In the order of ADR 0024, each with its family when the menu has families. */
  readonly sections: readonly (readonly [CrmSection, RailFamily | null])[];
  /** Réglages, apart at the foot of the menu. */
  readonly settings: boolean;
  /** What the phone keeps on its bar first when the menu does not fit in five (ADR 0024, column « Téléphone »). */
  readonly phone: readonly CrmSection[];
  /** What the extension's popup offers, four at most, each in this menu (ADR 0066 § 6). */
  readonly shortcuts: readonly CrmSection[];
  /** A section this menu calls by another name than `CRM_SECTION_LABELS`. */
  readonly labels?: Readonly<Partial<Record<CrmSection, string>>>;
}

export const CRM_RAILS: Readonly<Record<RailKind, RailPlan>> = {
  owner: {
    // Navigation validée par Charles le 06/12: each entry answers one question, what is read daily first.
    sections: [
      ['/', null],
      // What the agent does, sells and costs: her review, her Playground, her cost (ex Entraîner, ex Consommation IA).
      ['/lyah', 'chatting'],
      // The fans who wait, every conversation, the alerts (ADR 0124 § 4, ADR 0134 § 5).
      ['/suivi', 'chatting'],
      // Her sheet holds her fans, her content and her week (ADR 0149 § 2).
      ['/creatrices', 'agency'],
      // Everything that goes out in public and her links (ADR 0181; ex Trafic).
      ['/publications', 'agency'],
      ['/equipe', 'agency'],
      ['/paie', 'agency'],
    ],
    settings: true,
    phone: ['/', '/lyah', '/suivi', '/creatrices'],
    shortcuts: ['/', '/lyah', '/suivi', '/creatrices'],
  },
  manager: {
    // His trade first: the shift, the fans who wait, his team (navigation validée le 06/12).
    sections: [
      ['/', null],
      ['/suivi', 'chatting'],
      // The Playground, on the creators of his list: he notes and corrects, the owner files (ADR 0092 § 8).
      ['/lyah', 'chatting'],
      ['/equipe', 'agency'],
      // The tabs of her sheet a manager may open (ADR 0149 § 1); the others stay the owner's.
      ['/creatrices', 'agency'],
      ['/paie', 'agency'],
      ['/moi', null],
    ],
    settings: false,
    phone: ['/', '/suivi', '/equipe', '/creatrices'],
    shortcuts: ['/', '/suivi', '/equipe', '/creatrices'],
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
  // Her three questions, in Charles's order (navigation validée le 06/12): what is expected of her (Aujourd'hui, Semaine),
  // what she drops (Contenu, CR-06 d, ADR 0055 § 8), what she makes (Gains, ex Chiffres, ex Ventes); her persona lives in Moi.
  // Five: all on the bar.
  creator: {
    sections: [
      ['/aujourdhui', null],
      ['/semaine', null],
      ['/contenu', null],
      ['/chiffres', null],
      ['/moi', null],
    ],
    settings: false,
    phone: ['/aujourdhui', '/semaine', '/contenu', '/chiffres', '/moi'],
    shortcuts: ['/aujourdhui', '/semaine', '/contenu', '/chiffres'],
    // Her word for what her sales leave her (maquette de son appli, validée par Charles le 24/12).
    labels: { '/chiffres': 'Gains' },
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
 * included, gets the chatter's, as his scope does; a creator gets her own space's. An agency account without a team
 * row is no role of its own (Charles, 04/12/2026): it gets the chatter's menu, never a supervisor's gesture, until the
 * owner gives it a team record.
 */
export function railKindOf(me: Pick<Me, 'role' | 'teamScope' | 'team'>): RailKind {
  if (me.role === 'owner') return 'owner';
  if (me.role === 'creator') return 'creator';
  if (me.teamScope === 'agency') return 'manager';
  return 'chatter';
}

/**
 * An agency account the owner has not yet given a team record: no role, no rate, no pay (recette finale 12/12, RF-50).
 * Charles, 12/12: « aujourd'hui, messages et moi lui suffisent ». Planning, Commissions, his review and his file have
 * nothing to show him until the owner files him in Équipe.
 */
export function awaitsTeamRecord(me: Pick<Me, 'role' | 'team'>): boolean {
  return me.role === 'operator' && me.team === null;
}

/** The sections such an account keeps, in its rail's order: what reaches him, the fans, his account. */
export const WITHOUT_TEAM_RECORD: readonly CrmSection[] = ['/aujourdhui', '/suivi', '/moi'];
