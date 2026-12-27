/*
 * The pages her phone opens over a tab: the name each one says there, and where « Retour » leads when she came by a
 * link (a notification, an old address). A page left out keeps the title its screen gives.
 */
export type HerTab = '/aujourdhui' | '/semaine' | '/chiffres' | '/moi' | '/contenu' | '/notifications';

const TITLES: Readonly<Record<string, string>> = {
  '/moi/profil': 'Ce que l’agence sait de moi',
  '/aujourdhui/ce-que-ton-equipe-sait': 'Ce que mon équipe sait de moi',
  '/moi/liens': 'Mes liens',
  '/moi/trophees': 'Trophées',
  '/moi/compte': 'Connexion et appareils',
  '/contenu/coffre': 'Mes contenus',
  '/aide/installer': 'Mettre Impera sur mon téléphone',
};

const PARENTS: readonly (readonly [string, HerTab])[] = [
  ['/contenu/', '/contenu'],
  ['/contenu', '/moi'],
  ['/moi', '/moi'],
  ['/aujourdhui/ce-que-ton-equipe-sait', '/moi'],
  ['/aide', '/moi'],
  ['/securite', '/moi'],
  ['/chiffres', '/chiffres'],
  ['/semaine', '/semaine'],
];

const bare = (path: string): string => path.replace(/(?<=.)\/+$/u, '');

export const herTitleOf = (path: string): string | null => TITLES[bare(path)] ?? null;

export const herParentOf = (path: string): HerTab =>
  PARENTS.find(([start]) => bare(path).startsWith(start))?.[1] ?? '/aujourdhui';
