import {
  CreatorIdSchema,
  PreparedScriptIdSchema,
  type CreatorId,
  type Me,
  type PreparedScriptId,
} from '@impera/contracts';
import { useSyncExternalStore } from 'react';

import { isDay } from '@/screens/dashboard/agency/period';

/**
 * The tab of a creator's sheet, the view inside it and the creator picked, in the address
 * (`?onglet=contenu&vue=coffre&creatrice=<id>`), so that a link, a reload or a step back lands on the same view of the
 * same creator (lessons of #217 and of the recette 28/10). Seven tabs since the navigation of 06/12 (« ok maquette
 * fiche », Charles, 12/12): Aperçu, Fans, Lyah, Contenu, Semaine, Persona, Compte; the addresses of the tabs before
 * them are read by `legacyCreatorsSearch` and redirected.
 */
export interface CreatorsSearch {
  readonly onglet?: 'apercu' | 'fans' | 'lyah' | 'contenu' | 'semaine' | 'persona' | 'compte';
  /**
   * The view inside the tab; the tab's first view leaves it out. In Contenu a view and its filter (`impera` in Coffre,
   * `a-copier` in Scripts, `envies` in Commandes); in Semaine, the part of the page that opens.
   */
  readonly vue?:
    | 'coffre'
    | 'impera'
    | 'scripts'
    | 'a-copier'
    | 'resultats'
    | 'structures'
    | 'commandes'
    | 'envies'
    | 'tournage'
    | 'idees'
    | 'demandes'
    | 'arrivee'
    | 'en-ligne';
  readonly creatrice?: CreatorId;
  /**
   * The vault folder opened in Médias (`dossier`, its platform id, `racine` for the vault's root): one the last sync no
   * longer lists shows the folders. Kept by nothing else: a tab or a creator changed leaves it out.
   */
  readonly dossier?: string;
  /**
   * The day Aperçu opens on (`jour`, « Ton point du matin »); without it, the month running today. In Semaine, a day of
   * the week it opens on (« Valide la semaine de… »); without it, this week.
   */
  readonly jour?: string;
  /**
   * The script in preparation open in Scripts (`script`, its id), so that a reload or a step back lands on it (PRO1-06);
   * one the list no longer holds shows the list. Kept by nothing else, like `dossier`.
   */
  readonly script?: PreparedScriptId;
}

/**
 * What an address that names a creator the list does not hold says once it has led back to the list (PRO1-16): an
 * archived one, or one that is not the reader's; the owner reopens an archived one from « Archivées ».
 */
export const CREATOR_GONE =
  'Créatrice archivée ou introuvable : une archivée se rouvre depuis « Archivées ».';

/**
 * The tabs of a creator's sheet, in their order (navigation du 06/12, « ok maquette fiche » du 12/12): how she is in
 * five seconds, her fans, Lyah, what she delivered and what there is to sell, her week, her persona, her account. Her
 * links are in Diffusion › Sources (`/publications/liens`).
 */
export const CREATOR_TABS = ['overview', 'fans', 'ai', 'content', 'week', 'persona', 'account'] as const;
export type CreatorTabName = (typeof CREATOR_TABS)[number];

/**
 * What a creator's sheet shows, one at a time: a whole tab (her persona, her AI, her alerts, her account)
 * or one view of a tab (her vault or her drops in Médias; her scripts in preparation, what is to copy into Reveal, the agency's
 * structures or her made-to-measure prices in Scripts; her agenda, her ideas of the day or what the agency asks of her in Agenda). The four subjects of Compte are one page:
 * each names its card there.
 */
export type CreatorSheet =
  | 'overview'
  | 'arrival'
  | 'online'
  | 'fans'
  | 'shoot'
  | 'persona'
  | 'hours'
  | 'vault'
  | 'content'
  | 'stock'
  | 'scripts'
  | 'copy'
  | 'results'
  | 'structures'
  | 'custom'
  | 'wishes'
  | 'agenda'
  | 'ideas'
  | 'requests'
  | 'alerts'
  | 'telegram'
  | 'access'
  | 'rate'
  | 'profile';

const TAB_OF: Readonly<Record<CreatorSheet, CreatorTabName>> = {
  overview: 'overview',
  arrival: 'overview',
  online: 'overview',
  fans: 'fans',
  shoot: 'week',
  persona: 'persona',
  hours: 'ai',
  vault: 'content',
  content: 'content',
  stock: 'content',
  scripts: 'content',
  copy: 'content',
  results: 'content',
  structures: 'content',
  custom: 'content',
  wishes: 'content',
  agenda: 'week',
  ideas: 'week',
  requests: 'week',
  alerts: 'account',
  telegram: 'account',
  access: 'account',
  rate: 'account',
  profile: 'account',
};

/** The tab a sheet lives in. */
export const tabOf = (sheet: CreatorSheet): CreatorTabName => TAB_OF[sheet];

const TAB_SLUGS = {
  overview: 'apercu',
  fans: 'fans',
  ai: 'lyah',
  content: 'contenu',
  week: 'semaine',
  persona: 'persona',
  account: 'compte',
} as const;

/** The view a sheet is inside its tab, in the address; a tab's first view, and a tab of one page, have none. */
const VIEW_SLUGS: Partial<Readonly<Record<CreatorSheet, NonNullable<CreatorsSearch['vue']>>>> = {
  arrival: 'arrivee',
  online: 'en-ligne',
  vault: 'coffre',
  stock: 'impera',
  scripts: 'scripts',
  copy: 'a-copier',
  results: 'resultats',
  structures: 'structures',
  custom: 'commandes',
  wishes: 'envies',
  shoot: 'tournage',
  ideas: 'idees',
  requests: 'demandes',
};

/** The card of Compte a sheet is, as the fragment of its address (`#part`). */
const ACCOUNT_CARDS: Partial<Readonly<Record<CreatorSheet, string>>> = {
  telegram: 'telegram',
  access: 'acces',
  rate: 'part',
  profile: 'profil',
  alerts: 'mots-surveilles',
};

/** The id of a sheet's card on the page of Compte; none for a sheet that is not one of its cards. */
export const accountCardId = (sheet: CreatorSheet): string | undefined => ACCOUNT_CARDS[sheet];

/** Every sheet, in the order of the tabs: the first of a tab is the one its link opens. */
const ALL_SHEETS: readonly CreatorSheet[] = [
  'overview',
  'arrival',
  'online',
  'fans',
  'hours',
  'content',
  'vault',
  'stock',
  'scripts',
  'copy',
  'results',
  'structures',
  'custom',
  'wishes',
  'agenda',
  'requests',
  'ideas',
  'shoot',
  'persona',
  'profile',
  'access',
  'rate',
  'alerts',
  'telegram',
];

/**
 * The sheets a member opens: all of them for the owner; for an active manager her vault and her other drops (recette
 * créatrice 1), her sent scripts (SC-03 c2b), her agenda (CR-05 lot c, Charles, 05/11 17h22: « Ouvrir aux managers »),
 * her ideas of the day (VEI-02, ADR 0060 § 5), what the agency asks of her (MED-09), her custom orders read only
 * (ADR 0159) and her persona to read, never to change (trou béant 18, Charles 21/11: « lecture seule pour le manager
 * actif »); the persona alone for anyone
 * else; her fans to both (ADR 0124; écran des fans, 27/11), the first tab of her sheet. Her redirect links are no
 * sheet: Diffusion holds them. The first one is where her sheet opens: Aperçu for the owner and an active manager
 * (« ok maquette fiche », 12/12), her persona for anyone else.
 */
export function sheetsFor(user: Pick<Me, 'role' | 'teamScope'>): readonly CreatorSheet[] {
  if (user.role === 'owner') return ALL_SHEETS;
  return user.teamScope === 'agency'
    ? [
        'overview',
        'arrival',
        'online',
        'fans',
        'content',
        'vault',
        'stock',
        'scripts',
        'copy',
        'results',
        'custom',
        'wishes',
        'agenda',
        'requests',
        'ideas',
        'persona',
      ]
    : ['persona'];
}

/** Longest folder id read in the address: longer, none. */
const FOLDER_ID_MAX = 200;

const TABS_READ: readonly unknown[] = Object.values(TAB_SLUGS);

const isTabSlug = (value: unknown): value is NonNullable<CreatorsSearch['onglet']> =>
  TABS_READ.includes(value);

/** The views each tab reads; another one reads as the tab's first view. */
const VIEWS_OF: Partial<
  Readonly<Record<NonNullable<CreatorsSearch['onglet']>, readonly NonNullable<CreatorsSearch['vue']>[]>>
> = {
  apercu: ['arrivee', 'en-ligne'],
  contenu: ['coffre', 'impera', 'scripts', 'a-copier', 'resultats', 'structures', 'commandes', 'envies'],
  semaine: ['tournage', 'idees', 'demandes'],
};

/**
 * Anything but a known tab reads as Aperçu; anything but a view of that tab, as its first view; anything but a
 * creator id, as no creator picked; a folder only on the vault, as a short non-empty text.
 */
export function parseCreatorsSearch(search: Record<string, unknown>): CreatorsSearch {
  const creator = CreatorIdSchema.safeParse(search['creatrice']);
  const folder = search['dossier'];
  const script = PreparedScriptIdSchema.safeParse(search['script']);
  const tab = isTabSlug(search['onglet']) ? search['onglet'] : undefined;
  const view = tab === undefined ? undefined : VIEWS_OF[tab]?.find((one) => one === search['vue']);
  return {
    ...(tab === undefined ? {} : { onglet: tab }),
    ...(view === undefined ? {} : { vue: view }),
    ...(creator.success ? { creatrice: creator.data } : {}),
    ...(tab === TAB_SLUGS.content &&
    view === 'coffre' &&
    typeof folder === 'string' &&
    folder.trim() !== '' &&
    folder.length <= FOLDER_ID_MAX
      ? { dossier: folder }
      : {}),
    ...((tab === undefined || tab === TAB_SLUGS.overview || (tab === TAB_SLUGS.week && view === undefined)) &&
    isDay(search['jour'])
      ? { jour: search['jour'] }
      : {}),
    ...(tab === TAB_SLUGS.content && view === 'scripts' && script.success ? { script: script.data } : {}),
  };
}

/** The sheet each view of the address opens. */
const SHEET_OF_VIEW: Readonly<Record<NonNullable<CreatorsSearch['vue']>, CreatorSheet>> = {
  arrivee: 'arrival',
  'en-ligne': 'online',
  coffre: 'vault',
  impera: 'stock',
  scripts: 'scripts',
  'a-copier': 'copy',
  resultats: 'results',
  structures: 'structures',
  commandes: 'custom',
  envies: 'wishes',
  tournage: 'shoot',
  idees: 'ideas',
  demandes: 'requests',
};

/** The sheet an address opens; no tab is Aperçu; Compte (`compte`) is one page, named by its last card. */
export function sheetOf(search: CreatorsSearch): CreatorSheet {
  const { onglet: tab, vue: view } = search;
  if (tab === undefined) return 'overview';
  if (tab === 'apercu') return view === undefined ? 'overview' : SHEET_OF_VIEW[view];
  if (tab === 'fans') return 'fans';
  if (tab === 'persona') return 'persona';
  if (tab === 'lyah') return 'hours';
  if (tab === 'contenu') return view === undefined ? 'content' : SHEET_OF_VIEW[view];
  if (tab === 'semaine') return view === undefined ? 'agenda' : SHEET_OF_VIEW[view];
  return 'profile';
}

/**
 * The address of a sheet: the persona leaves `onglet` out, a tab's first view leaves `vue` out, no creator leaves
 * `creatrice` out, no folder (or another sheet than her vault) leaves `dossier` out.
 */
export function creatorsSearch(
  sheet: CreatorSheet,
  creatorId: CreatorId | null,
  folderId: string | null = null,
): CreatorsSearch {
  const tab = TAB_OF[sheet];
  const view = VIEW_SLUGS[sheet];
  return {
    ...(sheet === 'overview' ? {} : { onglet: TAB_SLUGS[tab] }),
    ...(view === undefined ? {} : { vue: view }),
    ...(creatorId === null ? {} : { creatrice: creatorId }),
    ...(sheet === 'vault' && folderId !== null ? { dossier: folderId } : {}),
  };
}

/** The address of one of her scripts open in Scripts (PRO1-06); `null`, her list of scripts. */
export function scriptSearch(creatorId: CreatorId, scriptId: PreparedScriptId | null): CreatorsSearch {
  return { ...creatorsSearch('scripts', creatorId), ...(scriptId === null ? {} : { script: scriptId }) };
}

/** A sheet's address for this member (every tab but Aperçu is named in it, so no address lands elsewhere). */
export function sheetSearch(
  _sheets: readonly CreatorSheet[],
  sheet: CreatorSheet,
  creatorId: CreatorId | null,
): CreatorsSearch {
  return creatorsSearch(sheet, creatorId);
}

/** The tabs before the seven (ADR 0149 § 5), and the sheet each one became. */
const LEGACY_SHEETS: Readonly<Record<string, CreatorSheet>> = {
  heures: 'hours',
  idees: 'ideas',
  demandes: 'requests',
  'sur-mesure': 'custom',
  telegram: 'telegram',
  acces: 'access',
  pourcentage: 'rate',
  profil: 'profile',
};

/** The nine tabs of before the navigation of 06/12: the sheet each one and each of its views became. */
const NINE_TABS: Readonly<
  Record<string, { readonly first: CreatorSheet; readonly views: Readonly<Record<string, CreatorSheet>> }>
> = {
  tournage: { first: 'shoot', views: {} },
  ia: { first: 'hours', views: {} },
  medias: { first: 'vault', views: { depots: 'content', impera: 'stock' } },
  scripts: {
    first: 'scripts',
    views: { 'a-copier': 'copy', structures: 'structures', 'sur-mesure': 'custom', envies: 'wishes' },
  },
  agenda: { first: 'agenda', views: { idees: 'ideas', demandes: 'requests' } },
  alertes: { first: 'alerts', views: {} },
};

/**
 * Where an address of the tabs before the seven leads now, the creator kept: `heures` to IA; `idees` and `demandes` to
 * their view of Agenda; `contenu` to Médias › Dépôts; `sur-mesure` to its view of Scripts; `telegram`, `acces`, `pourcentage` and `profil` to their card of
 * Compte; `scripts` with a `dossier` to that folder of her vault in Médias. Null for an address of today.
 */
export function legacyCreatorsSearch(
  search: Record<string, unknown>,
): { readonly search: CreatorsSearch; readonly hash?: string } | null {
  const creator = CreatorIdSchema.safeParse(search['creatrice']);
  const creatorId = creator.success ? creator.data : null;
  const tab = search['onglet'];
  if (typeof tab !== 'string') return null;
  const folder = search['dossier'];
  if (
    tab === 'scripts' &&
    typeof folder === 'string' &&
    folder.trim() !== '' &&
    folder.length <= FOLDER_ID_MAX
  )
    return { search: creatorsSearch('vault', creatorId, folder) };
  const view = search['vue'];
  // The nine tabs before the navigation of 06/12: Médias and Scripts went into Contenu, Tournage and Agenda into Semaine,
  // Alertes into Compte (its card « Mots surveillés »), IA became Lyah. A view, a folder or a script open stays open.
  const nine = Object.hasOwn(NINE_TABS, tab) ? NINE_TABS[tab] : undefined;
  if (nine !== undefined) {
    const sheet =
      (typeof view === 'string' && Object.hasOwn(nine.views, view) ? nine.views[view] : undefined) ??
      nine.first;
    const hash = ACCOUNT_CARDS[sheet];
    const script = PreparedScriptIdSchema.safeParse(search['script']);
    const kept: CreatorsSearch = {
      ...creatorsSearch(
        sheet,
        creatorId,
        sheet === 'vault' &&
          typeof folder === 'string' &&
          folder.trim() !== '' &&
          folder.length <= FOLDER_ID_MAX
          ? folder
          : null,
      ),
      ...(sheet === 'scripts' && script.success ? { script: script.data } : {}),
    };
    return { search: kept, ...(hash === undefined ? {} : { hash }) };
  }
  const sheet = Object.hasOwn(LEGACY_SHEETS, tab) ? LEGACY_SHEETS[tab] : undefined;
  if (sheet === undefined) return null;
  const hash = ACCOUNT_CARDS[sheet];
  return { search: creatorsSearch(sheet, creatorId), ...(hash === undefined ? {} : { hash }) };
}

/**
 * The tab of her sheet left open last, kept on the device: Créatrices opens the chosen creator's sheet where one left
 * it (ADR 0149 § 2). A view inside the tab is not kept: the tab opens on its first one.
 */
const LAST_TAB_KEY = 'impera.creator-tab';

const listeners = new Set<() => void>();

function keptTab(): string | null {
  try {
    return localStorage.getItem(LAST_TAB_KEY);
  } catch {
    // Refused (private window, blocked site data): Créatrices opens on the first tab.
    return null;
  }
}

/** Remembers the tab of the sheet on screen, and tells the menu, whose link follows it. */
export function rememberCreatorTab(sheet: CreatorSheet): void {
  if (keptTab() === TAB_OF[sheet]) return;
  try {
    localStorage.setItem(LAST_TAB_KEY, TAB_OF[sheet]);
  } catch {
    return;
  }
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * The first sheet of the tab left open last that this member opens; none kept, or one no longer theirs, is none. Followed:
 * the menu's link changes as soon as another tab of her sheet is on screen.
 */
export function useRememberedSheet(sheets: readonly CreatorSheet[]): CreatorSheet | undefined {
  const kept = useSyncExternalStore(subscribe, keptTab, () => null);
  // Her Aperçu, for a member who opens it: the sheet always opens there (« ok maquette fiche », 12/12).
  if (sheets.includes('overview')) return 'overview';
  return sheets.find((sheet) => TAB_OF[sheet] === kept);
}
