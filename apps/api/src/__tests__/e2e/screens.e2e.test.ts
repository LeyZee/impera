import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import type { BrowserContext } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';

import { DESKTOP, openWindow, PHONE, watchFaults } from '../support/browser';
import { startDashboardWorld, type DashboardWorld, type Role } from '../support/dashboard-world';

const TEAM_ME = ['/moi', '/moi/compte', '/moi/securite', '/moi/aide', '/moi/preferences', '/notifications'];

/** `{anna}` is her id: every tab of her sheet, by its address. */
const SHEET = (tabs: readonly string[]) => tabs.map((tab) => `/creatrices?creatrice={anna}${tab}`);

/** `{release}` is hers of tomorrow: its card, and the page that helps to schedule it. */
const RELEASE = ['/sorties/{release}', '/sorties/{release}/programmer'];

/** Every screen of each role, by its address, as the menu, a tab or a notification opens it. */
const SCREENS: Readonly<Record<Role, readonly string[]>> = {
  owner: [
    '/',
    '/lyah',
    '/lyah/apercu',
    '/lyah/playground',
    '/lyah/a-relire',
    '/lyah/cout',
    '/suivi',
    '/suivi/conversations',
    '/suivi/alertes',
    '/creatrices',
    ...SHEET([
      '',
      '&onglet=fans',
      '&onglet=lyah',
      '&onglet=contenu',
      '&onglet=contenu&vue=coffre',
      '&onglet=contenu&vue=impera',
      '&onglet=contenu&vue=scripts',
      '&onglet=contenu&vue=structures',
      '&onglet=contenu&vue=commandes',
      '&onglet=contenu&vue=envies',
      '&onglet=semaine',
      '&onglet=semaine&vue=tournage',
      '&onglet=semaine&vue=idees',
      '&onglet=semaine&vue=demandes',
      '&onglet=persona',
      '&onglet=compte',
    ]),
    '/creatrices/structures',
    '/publications',
    '/publications/essayer',
    '/publications/a-faire',
    '/publications/semaine',
    '/publications/liens',
    ...RELEASE,
    '/equipe',
    '/equipe/planning',
    '/equipe/rapports',
    '/equipe/membres',
    '/equipe/annonces',
    '/equipe/reveal',
    '/paie',
    '/paie/quinzaine',
    '/paie/primes-malus',
    '/paie/objectifs',
    '/paie/releves',
    '/paie/factures',
    '/paie/exports',
    '/la-semaine',
    '/reglages',
    '/reglages/modeles-ia',
    '/reglages/consommation-ia',
    '/reglages/agents-connectes',
    '/reglages/ventes',
    '/reglages/telegram',
    '/reglages/alertes',
    '/reglages/appareils',
    '/reglages/sauvegardes',
    '/reglages/aide',
    '/reglages/regles-de-paie',
    '/reglages/facturation',
    '/reglages/securite',
    '/reglages/mode',
    '/aide/installer',
    '/aide/extension',
    '/aide/reveal',
    '/extension/lier',
    '/notifications',
  ],
  manager: [
    '/',
    '/suivi',
    '/suivi/conversations',
    '/suivi/alertes',
    '/lyah/playground',
    '/equipe',
    '/equipe/planning',
    '/equipe/rapports',
    '/equipe/membres',
    '/creatrices',
    ...SHEET(['', '&onglet=fans', '&onglet=contenu', '&onglet=semaine', '&onglet=persona']),
    ...RELEASE,
    '/paie',
    '/paie/quinzaine',
    ...TEAM_ME,
  ],
  chatter: [
    '/aujourdhui',
    '/suivi',
    '/suivi/conversations',
    '/planning',
    '/commissions',
    '/commissions/factures',
    '/moi/profil',
    '/moi/trophees',
    '/moi/bilan',
    '/moi/dossier',
    '/moi/factures',
    '/moi/calendrier',
    '/aide/extension',
    ...TEAM_ME,
  ],
  creator: [
    '/aujourdhui',
    '/aujourdhui/premiers-messages',
    '/aujourdhui/questions',
    '/aujourdhui/ce-que-ton-equipe-sait',
    '/semaine',
    '/agenda/commandes',
    '/contenu',
    '/contenu/coffre',
    '/chiffres',
    '/chiffres/fans',
    '/moi/persona',
    '/moi/liens',
    ...TEAM_ME,
  ],
};

/** Addresses of the router with no screen of their own: they lead to another, or need what this world does not hold. */
const NOT_SCREENS: readonly string[] = [
  // Old addresses, kept for the links already shared.
  '/trafic',
  '/suivi/fans',
  '/fans',
  '/agenda',
  '/ventes',
  '/entrainer',
  '/entrainer/$screen',
  // One script's or one member's: opened from their list, by an id.
  '/contenu/script/$dropId',
  '/equipe/membres/$memberId/dossier',
  // The design system's own page.
  '/vitrine',
  // The address Instagram sends back to: it needs a code from Instagram, and returns at once.
  '/retour-instagram',
];

/** What a screen says when it failed: the server silent, a page that did not draw, or one that is not theirs. */
const FAILED = [
  'Le serveur ne répond pas',
  'Cette page n’a pas pu s’afficher',
  'Page introuvable',
  'Cette page n’est pas dans ton espace',
];

describe('every screen of every role, in a real browser on the real API', () => {
  let world: DashboardWorld;

  beforeAll(async () => {
    world = await startDashboardWorld(inject('pgSuperuserUrl'));
  });

  afterAll(async () => {
    await world.close();
  });

  /** What went wrong on each address, by address; empty when every screen opened. */
  async function faultsOf(context: BrowserContext, addresses: readonly string[]) {
    const found: Record<string, string[]> = {};
    const queue = [...addresses];
    const visit = async (): Promise<void> => {
      for (let address = queue.shift(); address !== undefined; address = queue.shift()) {
        const page = await context.newPage();
        const faults = watchFaults(page);
        await page.goto(address.replace('{anna}', world.team.anna).replace('{release}', world.release));
        const main = page.locator('main').first();
        try {
          await main.getByRole('heading').first().waitFor({ timeout: 20_000 });
        } catch {
          faults.push('an empty page');
        }
        await page.waitForLoadState('networkidle');
        const text = await main.innerText();
        for (const words of FAILED) if (text.includes(words)) faults.push(`« ${words} »`);
        const overflow = await page.evaluate<number>(
          'document.documentElement.scrollWidth - document.documentElement.clientWidth',
        );
        if (overflow > 0) faults.push(`the page scrolls sideways by ${String(overflow)} px`);
        if (faults.length > 0) found[address] = faults;
        await page.close();
      }
    };
    await Promise.all([visit(), visit(), visit()]);
    return found;
  }

  it.each(['owner', 'manager', 'chatter', 'creator'] as const)(
    'opens every screen of the %s, on a computer and on a phone, without a fault',
    async (role) => {
      const found: Record<string, unknown> = {};
      for (const [device, viewport] of [
        ['computer', DESKTOP],
        ['phone', PHONE],
      ] as const) {
        const context = await openWindow(world.browser, world.cookies[role], viewport);
        const faults = await faultsOf(context, SCREENS[role]);
        if (Object.keys(faults).length > 0) found[device] = faults;
        await context.close();
      }
      expect(found).toEqual({});
    },
    240_000,
  );

  it('leaves no address of the router out: a screen added tomorrow is opened here too', () => {
    const router = readFileSync(
      fileURLToPath(new URL('../../../../web/src/router.tsx', import.meta.url)),
      'utf8',
    );
    const parents = new Map<string, { readonly parent: string; readonly path: string }>();
    for (const route of router.matchAll(
      /const (?<name>\w+) = createRoute\(\{\s*getParentRoute: \(\) => (?<parent>\w+),\s*path: '(?<path>[^']*)'/gu,
    )) {
      const { name = '', parent = '', path = '' } = route.groups ?? {};
      parents.set(name, { parent, path });
    }
    const addressOf = (name: string): string => {
      const route = parents.get(name);
      return route === undefined ? '' : `${addressOf(route.parent)}${route.path === '/' ? '' : route.path}`;
    };
    const known = new Set([
      ...Object.values(SCREENS).flatMap((screens) =>
        screens.map((address) => address.split('?')[0]?.replace('{release}', '$releaseId')),
      ),
      ...NOT_SCREENS,
    ]);
    expect(parents.size).toBeGreaterThan(60);
    expect(
      [...parents.keys()].map((name) => addressOf(name) || '/').filter((address) => !known.has(address)),
    ).toEqual([]);
  });
});
