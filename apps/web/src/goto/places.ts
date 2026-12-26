import type { CreatorSummary, Me } from '@impera/contracts';

import { creatorsSearch, sheetsFor, type CreatorSheet } from '@/creators/search';
import {
  HELP_PATH,
  screenLabel,
  securityPathOf,
  WEEKLY_REVIEW_PATH,
  type NavItem,
  type ReadySection,
  type ScreenPath,
} from '@/shell/nav';

/**
 * The screens « Aller à… » finds beyond the menu's own entries: the tabs inside a section, Réglages' pages, the tabs of
 * a creator's sheet and the pages outside the menu (audit des dashboards, 21/12: « facture » or « persona » answered
 * nothing). Each with the words one types for it when they are not its name. Pure, and never wider than the account:
 * a section its menu does not hold, a page of the owner's or a sheet it cannot open is absent, as the route guards.
 */
export interface GotoPlace {
  readonly key: string;
  readonly label: string;
  /** Where it is: its section, or the creator whose sheet it opens. */
  readonly detail: string | null;
  readonly href: string;
  /** What else it answers to, whole words; a start of one is enough. */
  readonly words: readonly string[];
  /** The menu's entry it sits under, for its icon; `null` outside the menu. */
  readonly page: NavItem | null;
}

interface Screen {
  readonly to: ScreenPath;
  readonly words: readonly string[];
  /** The route sends anyone but the owner away. */
  readonly ownerOnly?: true;
}

const SCREENS_OF: Readonly<Partial<Record<ReadySection, readonly Screen[]>>> = {
  '/lyah': [
    { to: '/lyah/apercu', words: [], ownerOnly: true },
    { to: '/lyah/a-relire', words: ['corrections', 'coupures', 'brouillons'], ownerOnly: true },
    { to: '/lyah/playground', words: ['entraîner', 'essayer', 'tester'] },
    { to: '/lyah/cout', words: ['consommation', 'dépenses', 'crédits', 'tokens'], ownerOnly: true },
  ],
  '/suivi': [
    { to: '/suivi/conversations', words: ['conversations', 'historique'] },
    { to: '/suivi/alertes', words: ['urgences'] },
  ],
  '/publications': [
    { to: '/publications/a-faire', words: ['publications', 'posts'], ownerOnly: true },
    { to: '/publications/semaine', words: ['publications', 'planning'], ownerOnly: true },
    { to: '/publications/liens', words: ['trafic', 'abonnés', 'clics', 'liens'], ownerOnly: true },
    { to: '/publications/essayer', words: ['légende', 'canal'], ownerOnly: true },
  ],
  '/equipe': [
    { to: '/equipe/planning', words: ['shifts', 'horaires', 'calendrier'] },
    { to: '/equipe/rapports', words: ['shifts'] },
    { to: '/equipe/membres', words: ['chatteurs', 'managers', 'inviter'] },
    { to: '/equipe/reveal', words: ['pseudos'] },
    { to: '/equipe/annonces', words: ['messages'] },
  ],
  '/paie': [
    { to: '/paie/quinzaine', words: ['commissions', 'salaires'] },
    { to: '/paie/releves', words: ['salaires', 'virements'] },
    { to: '/paie/primes-malus', words: ['bonus'] },
    { to: '/paie/objectifs', words: ['primes'] },
    { to: '/paie/factures', words: ['paiements'] },
    { to: '/paie/exports', words: ['comptabilité', 'csv'], ownerOnly: true },
  ],
  '/moi': [
    { to: '/moi/bilan', words: [] },
    { to: '/moi/dossier', words: ['profil'] },
    { to: '/moi/factures', words: [] },
    { to: '/moi/compte', words: ['préférences', 'apparence', 'thème'] },
  ],
  '/reglages': [
    { to: '/reglages/ventes', words: ['ventes', 'reveal', 'connexions'], ownerOnly: true },
    { to: '/reglages/telegram', words: ['groupes'], ownerOnly: true },
    { to: '/reglages/modeles-ia', words: ['ia', 'clés', 'api', 'crédits', 'plafond'], ownerOnly: true },
    { to: '/reglages/agents-connectes', words: ['mcp', 'agents', 'claude'], ownerOnly: true },
    { to: '/reglages/regles-de-paie', words: ['commissions', 'taux', 'pourcentages'], ownerOnly: true },
    { to: '/reglages/facturation', words: ['factures', 'logo', 'iban'], ownerOnly: true },
    { to: '/reglages/alertes', words: ['alertes', 'notifications', 'seuils'], ownerOnly: true },
    { to: '/reglages/sauvegardes', words: ['backups'], ownerOnly: true },
    { to: '/reglages/securite', words: ['journal', 'accès'], ownerOnly: true },
  ],
};

/** The parts of a creator's sheet one goes to by name, in the order of its tabs. */
const SHEETS: readonly {
  readonly sheet: CreatorSheet;
  readonly label: string;
  readonly words: readonly string[];
}[] = [
  { sheet: 'fans', label: 'Fans', words: ['abonnés'] },
  {
    sheet: 'hours',
    label: 'Réglages de Lyah',
    words: ['heures', 'stratégies', 'horaires', 'prix', 'tarifs'],
  },
  { sheet: 'content', label: 'Contenu déposé', words: ['médias', 'photos', 'vidéos', 'dépôts'] },
  { sheet: 'vault', label: 'Coffre', words: ['médias', 'photos', 'vidéos'] },
  { sheet: 'scripts', label: 'Scripts', words: ['ppv', 'sextos'] },
  { sheet: 'custom', label: 'Commandes', words: ['cam', 'sur-mesure', 'prix', 'tarifs'] },
  { sheet: 'agenda', label: 'Semaine', words: ['agenda', 'planning', 'tournage'] },
  { sheet: 'persona', label: 'Persona', words: ['voix', 'personnalité', 'limites'] },
  { sheet: 'rate', label: 'Part de l’agence', words: ['pourcentage', 'taux', 'commission'] },
  { sheet: 'alerts', label: 'Mots surveillés', words: ['alertes'] },
];

const MANAGER_AGENCY: ReadonlySet<ScreenPath> = new Set(['/equipe/reveal', '/moi/factures']);

/** Every place this account may open beyond its menu's entries, Réglages' and the sections' in the menu's order. */
export function gotoPlaces(
  viewer: Me,
  pages: readonly NavItem[],
  creators: readonly CreatorSummary[],
): readonly GotoPlace[] {
  const owner = viewer.role === 'owner';
  const agency = owner || viewer.teamScope === 'agency';
  const screens = pages.flatMap((page) =>
    (SCREENS_OF[page.to] ?? [])
      .filter((one) => (one.ownerOnly !== true || owner) && (agency || !MANAGER_AGENCY.has(one.to)))
      .map((one): GotoPlace => ({
        key: `page:${one.to}`,
        label: screenLabel(one.to),
        detail: page.label,
        href: one.to,
        words: one.words,
        page,
      })),
  );
  const sheets = sheetsFor(viewer);
  const creatorsPage = pages.find((page) => page.to === '/creatrices');
  const hers =
    creatorsPage === undefined
      ? []
      : SHEETS.filter((one) => sheets.includes(one.sheet)).flatMap((one) =>
          creators.map((creator): GotoPlace => ({
            key: `page:sheet:${one.sheet}:${creator.id}`,
            label: one.label,
            detail: creator.displayName,
            href: `/creatrices?${new URLSearchParams({ ...creatorsSearch(one.sheet, creator.id) }).toString()}`,
            words: one.words,
            page: creatorsPage,
          })),
        );
  const outside = (label: string, href: string, words: readonly string[]): GotoPlace => ({
    key: `page:${href}`,
    label,
    detail: null,
    href,
    words,
    page: null,
  });
  return [
    ...screens,
    ...hers,
    ...(owner ? [outside('Ta semaine', WEEKLY_REVIEW_PATH, ['bilan', 'hebdo', 'priorités', 'lundi'])] : []),
    outside('Notifications', '/notifications', []),
    outside('Aide', HELP_PATH, ['guide', 'mode d’emploi']),
    {
      ...outside('Mot de passe et appareils', securityPathOf(viewer), [
        'sécurité',
        'sessions',
        'codes',
        'double',
      ]),
      key: 'page:password',
    },
  ];
}
