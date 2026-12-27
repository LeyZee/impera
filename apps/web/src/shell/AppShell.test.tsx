// @vitest-environment jsdom
import type { Me } from '@impera/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from '@tanstack/react-router';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { StrictMode, type JSX } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createAppRouter, type AppRouter } from '../router';
import { PAST, sent } from '../test/reports';
import { computer, phone } from '../test/viewport';

import { MoreSheet, RailNav } from './AppShell';
import type { NavItem, Rail } from './nav';
import '@/test/screens';

const base = {
  id: 'u1',
  email: 'membre@example.test',
  name: 'Nora',
  creatorIds: [],
  routedCreatorIds: [],
  shiftCreatorIds: [],
  preferences: { sounds: true },
  viewAs: null,
};
const owner: Me = { ...base, role: 'owner', team: null, teamScope: 'owner' };
const manager: Me = {
  ...base,
  role: 'operator',
  team: { role: 'manager', status: 'active' },
  teamScope: 'agency',
};
const chatter: Me = {
  ...base,
  role: 'operator',
  team: { role: 'chatter', status: 'active' },
  teamScope: 'self',
};

beforeEach(() => {
  // The router restores the scroll on each navigation; jsdom has no layout to scroll.
  vi.stubGlobal('scrollTo', vi.fn());
  // jsdom has no matchMedia: a reduced motion, so the lens and the icons do not play. A screen listens to it (CODE-09).
  vi.stubGlobal('matchMedia', vi.fn(computer));
  // The screens stay on their loading state: only the shell is under test.
  vi.stubGlobal(
    'fetch',
    vi.fn(() => new Promise<Response>(() => undefined)),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function renderApp(user: Me, path: string): AppRouter {
  const router = createAppRouter(
    { user, onSignOut: () => undefined },
    createMemoryHistory({ initialEntries: [path] }),
  );
  render(
    <QueryClientProvider client={new QueryClient()}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return router;
}

const tabs = (): string[] =>
  [
    ...screen
      .getByRole('navigation', { name: 'Navigation' })
      .querySelectorAll('.nv-rail__item:not(.nv-rail__more, .nv-rail__bell)'),
  ].map((tab) => tab.getAttribute('title') ?? '');

describe('the rail of each role', () => {
  it('plays the icon of a tab on every click, the one already open too (Charles, 21/11)', async () => {
    // Motion allowed here: the suite's default (no matchMedia in jsdom) is a reduced motion, where nothing plays.
    vi.stubGlobal('matchMedia', () => ({
      matches: false,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));
    renderApp(owner, '/');
    await screen.findByText('Chatting');
    const tab = screen.getByRole('navigation', { name: 'Navigation' }).querySelector('[data-section="/"]');
    const icon = tab?.querySelector('svg');
    expect(icon?.classList.contains('is-playing')).toBe(false);
    if (tab !== null) fireEvent.click(tab);
    expect(icon?.classList.contains('is-playing')).toBe(true);
  });

  it('gives the owner his tabs in the order of the navigation of 06/12, under Chatting and Agence', async () => {
    renderApp(owner, '/');
    await screen.findByText('Chatting');
    expect(tabs()).toEqual([
      'Dashboard',
      'Lyah',
      'Messages',
      'Créatrices',
      'Diffusion',
      'Équipe',
      'Paie',
      'Réglages',
    ]);
    expect(screen.getByText('Agence')).toBeDefined();
    // Eight places: the phone keeps four on its bar and folds the rest under « Plus ».
    expect(screen.getByRole('button', { name: 'Plus' })).toBeDefined();
    expect(screen.getByText('Propriétaire')).toBeDefined();
  });

  it('gives the owner and a manager « Flou des médias » beside the brand, never a creator or a chatter (SC-04 lot c4; maquette du 10/12)', async () => {
    renderApp(owner, '/');
    await screen.findByText('Chatting');
    const rail = screen.getByRole('navigation', { name: 'Navigation' });
    const top = rail.querySelector<HTMLElement>('.nv-rail__top');
    expect(top).not.toBeNull();
    if (top === null) return;
    expect(within(top).getByRole('button', { name: 'Flou des médias' }).getAttribute('aria-pressed')).toBe(
      'true',
    );
    expect(within(top).getByRole('link', { name: 'Notifications' })).toBeDefined();
    cleanup();
    renderApp({ ...base, role: 'creator', team: null, teamScope: 'self', creatorIds: ['c1'] }, '/');
    await screen.findByRole('navigation', { name: 'Navigation' });
    expect(screen.queryByRole('button', { name: 'Flou des médias' })).toBeNull();
    cleanup();
    renderApp(
      { ...base, role: 'operator', team: { role: 'chatter', status: 'active' }, teamScope: 'self' },
      '/',
    );
    await screen.findByRole('navigation', { name: 'Navigation' });
    expect(screen.queryByRole('button', { name: 'Flou des médias' })).toBeNull();
  });

  it('puts Réglages on the account’s row as a gear, its tab kept for the phone (maquette du 10/12)', async () => {
    renderApp(owner, '/reglages');
    const rail = await screen.findByRole('navigation', { name: 'Navigation' });
    const foot = rail.querySelector<HTMLElement>('.nv-rail__foot');
    if (foot === null) throw new Error('no account row');
    const gear = within(foot).getByRole('link', { name: 'Réglages' });
    await waitFor(() => {
      expect(gear.getAttribute('aria-current')).toBe('page');
    });
    expect(rail.querySelector('.nv-rail__item--phone[data-section="/reglages"]')).not.toBeNull();
  });

  it('opens Équipe on its Planning, Membres a tab away', async () => {
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe = vi.fn();
        disconnect = vi.fn();
      },
    );
    const router = renderApp(owner, '/equipe');
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/equipe/planning');
    });
    const sub = await screen.findByRole('navigation', { name: 'Équipe' });
    expect(within(sub).getByRole('link', { name: 'Membres' }).getAttribute('href')).toBe('/equipe/membres');
  });

  it('reads another page of a section from its top, and leaves a filter where it is (recette 24/12)', async () => {
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe = vi.fn();
        disconnect = vi.fn();
      },
    );
    const router = renderApp(owner, '/equipe/membres');
    const stage = await screen.findByRole('main');
    stage.scrollTop = 300;
    router.history.push('/equipe/planning');
    await waitFor(() => {
      expect(stage.scrollTop).toBe(0);
    });
    expect(screen.getByRole('main')).toBe(stage);
    stage.scrollTop = 200;
    router.history.push('/equipe/planning?autre=1');
    await waitFor(() => {
      expect(router.state.location.searchStr).toContain('autre');
    });
    expect(stage.scrollTop).toBe(200);
  });

  it('sends a chatter who opens Réglages back to his first tab, and shows him only his own', async () => {
    const router = renderApp(chatter, '/reglages');
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/aujourdhui');
    });
    // The first screen's file is fetched before anything is drawn.
    await screen.findByRole('navigation', { name: 'Navigation' });
    expect(tabs()).toEqual(['Aujourd’hui', 'Messages', 'Planning', 'Commissions', 'Moi']);
    expect(screen.getByText('Chatteur')).toBeDefined();
    // No Dashboard in his rail: no agent pill reading it either.
    expect(screen.queryByText('Lyah')).toBeNull();
  });

  it('sends a chatter away from the Dashboard and from Lyah too, by her old address', async () => {
    const router = renderApp(chatter, '/entrainer/playground');
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/aujourdhui');
    });
    await router.navigate({ to: '/' });
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/aujourdhui');
    });
    // Équipe is the agency's: its Planning is not his.
    await router.navigate({ to: '/equipe/planning' });
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/aujourdhui');
    });
  });

  it('names a manager on leave a manager, though he has the chatter’s rail', async () => {
    renderApp({ ...manager, team: { role: 'manager', status: 'on_leave' }, teamScope: 'self' }, '/suivi');
    expect(await screen.findByText('Manager')).toBeDefined();
    expect(tabs()).toEqual(['Aujourd’hui', 'Messages', 'Planning', 'Commissions', 'Moi']);
  });

  it('sends a creator who opens Suivi to her Aujourd’hui: she never sees a conversation', async () => {
    const router = renderApp(
      { ...base, role: 'creator', team: null, teamScope: 'self' },
      '/suivi?conversation=c1',
    );
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/aujourdhui');
    });
    // Her own space (ADR 0042 § 8), and no Réglages: every page of it is the owner's (NAV-18).
    expect(tabs()).toEqual(['Aujourd’hui', 'Semaine', 'Contenu', 'Gains', 'Moi']);
    expect(screen.getByText('Créatrice')).toBeDefined();
  });

  it('keeps a manager out of Réglages and Diffusion, and opens him Lyah’s Playground alone (ADR 0092 § 8)', async () => {
    const router = renderApp(manager, '/reglages/modeles-ia');
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/');
    });
    expect(tabs()).toEqual(['Dashboard', 'Messages', 'Lyah', 'Équipe', 'Créatrices', 'Paie', 'Moi']);
    cleanup();
    // Her channel's posts went to Diffusion, the owner's: their old address leads him home.
    const canal = renderApp(manager, '/entrainer/canal');
    await waitFor(() => {
      expect(canal.state.location.pathname).toBe('/');
    });
    cleanup();
    const lyah = renderApp(manager, '/lyah');
    await waitFor(() => {
      expect(lyah.state.location.pathname).toBe('/lyah/playground');
    });
  });
});

describe('Réglages › Sauvegardes', () => {
  const subTabs = async (): Promise<string[]> =>
    within(await screen.findByRole('navigation', { name: 'Réglages' }))
      .getAllByRole('link')
      // Each says where it stands after its name (« ok maquette » du 23/12): its name alone here.
      .map((link) => (link.getAttribute('aria-label') ?? link.textContent).split(',')[0] ?? '');

  beforeEach(() => {
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe = vi.fn();
        disconnect = vi.fn();
      },
    );
  });

  it('is a line of the owner, in the group Protection, after Qui prévenir and before Sécurité (SEC-04)', async () => {
    vi.stubGlobal(
      'matchMedia',
      vi.fn(() => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() })),
    );
    const router = renderApp(owner, '/reglages/sauvegardes');
    // The phone's list, every group in it.
    expect(await subTabs()).toEqual([
      'Plateformes',
      'Bots Telegram',
      'Modèles et budget',
      'Assistants connectés',
      'Règles de paie',
      'Facturation',
      'Qui prévenir',
      'Sauvegardes',
      'Sécurité',
    ]);
    expect(router.state.location.pathname).toBe('/reglages/sauvegardes');
  });

  // Réglages is the owner's alone (NAV-18): any of its addresses sends anyone else to his first tab, and says why.
  it('sends an account without a team row or a creator from any page of Réglages to the first tab, and says why (NAV-21)', async () => {
    for (const path of [
      '/reglages/ventes',
      '/reglages/sauvegardes',
      '/reglages/alertes',
      '/reglages/regles-de-paie',
      '/reglages/facturation',
      '/reglages/securite',
      '/reglages/apparence',
    ]) {
      for (const user of [
        { ...base, role: 'operator', team: null, teamScope: 'self' },
        { ...base, role: 'creator', team: null, teamScope: 'self' },
      ] satisfies Me[]) {
        const router = renderApp(user, path);
        await waitFor(() => {
          // No team row is no role of its own (Charles, 04/12/2026): the chatter's menu, so its first tab.
          expect(router.state.location.pathname).toBe('/aujourdhui');
        });
        const said = await screen.findByText('Cette page n’est pas dans ton espace.');
        expect(said.closest('[role="status"]')).not.toBeNull();
        expect(screen.queryByRole('navigation', { name: 'Réglages' })).toBeNull();
        cleanup();
      }
    }
  });
});

describe('a page inside an open section that is not the account’s', () => {
  // A sub-page guard says it too, not only the root (recette Équipe 07/11, EQP-03): the page is someone else's, not
  // broken.
  it('sends to the section’s own page and says why', async () => {
    // Moi and Suivi carry a sub-nav, which watches its tabs' widths.
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe = vi.fn();
        disconnect = vi.fn();
      },
    );
    const creator: Me = { ...base, role: 'creator', team: null, teamScope: 'self' };
    const cases: readonly (readonly [Me, string, string])[] = [
      [manager, '/creatrices/structures', '/creatrices'],
      [chatter, '/suivi/alertes', '/suivi'],
      [manager, '/moi/liens', '/moi/bilan'],
      [creator, '/moi/dossier', '/moi/profil'],
    ];
    for (const [user, path, landing] of cases) {
      const router = renderApp(user, path);
      await waitFor(() => {
        expect(router.state.location.pathname, path).toBe(landing);
      });
      await waitFor(() => {
        expect(
          screen.queryByText('Cette page n’est pas dans ton espace.')?.closest('[role="status"]'),
          path,
        ).toBeTruthy();
      });
      cleanup();
    }
  });
});

describe('the guards of Comptes Reveal, Mes liens, Trophées and her script, through the real router', () => {
  const creator: Me = { ...base, role: 'creator', team: null, teamScope: 'self' };
  const operator: Me = { ...base, role: 'operator', team: null, teamScope: 'self' };
  const onLeave: Me = { ...manager, team: { role: 'manager', status: 'on_leave' }, teamScope: 'self' };

  beforeEach(() => {
    // Moi and Équipe carry a sub-nav, which watches its tabs' widths.
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe = vi.fn();
        disconnect = vi.fn();
      },
    );
  });

  /** The account opens `path` and lands on `expected`, inside its own shell. */
  async function landing(user: Me, path: string, expected: string): Promise<void> {
    const router = renderApp(user, path);
    await waitFor(() => {
      expect(router.state.location.pathname, `${user.role} ${path}`).toBe(expected);
    });
    // A real screen of the account's own, never a dead end.
    expect(await screen.findByRole('navigation', { name: 'Navigation' })).toBeDefined();
  }

  it('opens Comptes Reveal to the owner and an active manager; anyone else lands on his first tab, told why', async () => {
    for (const user of [owner, manager]) {
      await landing(user, '/equipe/reveal', '/equipe/reveal');
      // The page is titled by its section (Nuit pro); its tab comes with the server's counts, never answered here.
      expect(await screen.findByRole('heading', { level: 1, name: 'Équipe' })).toBeDefined();
      cleanup();
    }
    // Équipe is not on their rail: the shell turns them away before the page's own guard is reached.
    for (const [user, home] of [
      [chatter, '/aujourdhui'],
      [onLeave, '/aujourdhui'],
      [operator, '/aujourdhui'],
      [creator, '/aujourdhui'],
    ] as const) {
      await landing(user, '/equipe/reveal', home);
      expect(await screen.findByText('Cette page n’est pas dans ton espace.')).toBeDefined();
      cleanup();
    }
  });

  it('keeps Liens hers: a member of the team lands on his first tab of Moi, the owner on his first tab', async () => {
    await landing(creator, '/moi/liens', '/moi/liens');
    expect(await screen.findByRole('heading', { level: 1, name: 'Moi' })).toBeDefined();
    cleanup();
    for (const [user, home] of [
      [manager, '/moi/bilan'],
      [chatter, '/moi/trophees'],
      [owner, '/'],
      [operator, '/moi/compte'],
    ] as const) {
      await landing(user, '/moi/liens', home);
      expect(await screen.findByText('Cette page n’est pas dans ton espace.')).toBeDefined();
      cleanup();
    }
  });

  it('opens Trophées to a chatter and to her; a manager lands on his first tab of Moi, told why', async () => {
    for (const user of [chatter, creator]) {
      await landing(user, '/moi/trophees', '/moi/trophees');
      expect(await screen.findByRole('link', { name: 'Trophées', current: 'page' })).toBeDefined();
      cleanup();
    }
    for (const [user, home] of [
      [manager, '/moi/bilan'],
      [onLeave, '/moi/bilan'],
      [owner, '/'],
    ] as const) {
      await landing(user, '/moi/trophees', home);
      expect(await screen.findByText('Cette page n’est pas dans ton espace.')).toBeDefined();
      cleanup();
    }
  });

  it('sends her from a script address that names no drop back to Contenu, and keeps the team out of it', async () => {
    await landing(creator, '/contenu/script/pas-un-depot', '/contenu');
    expect(await screen.findByRole('heading', { level: 1, name: 'Contenu' })).toBeDefined();
    cleanup();
    for (const [user, home] of [
      [owner, '/'],
      [chatter, '/aujourdhui'],
    ] as const) {
      await landing(user, '/contenu/script/0192f3a0-0000-7000-8000-0000000000d1', home);
      expect(await screen.findByText('Cette page n’est pas dans ton espace.')).toBeDefined();
      cleanup();
    }
  });
});

describe('« Plus » on the phone', () => {
  const item = (to: NavItem['to'], label: string, icon: NavItem['icon']): NavItem => ({
    to,
    label,
    icon,
    family: null,
  });
  const rail: Rail = {
    kind: 'owner',
    items: [
      item('/suivi', 'Suivi', 'tracking'),
      item('/lyah', 'Lyah', 'lyah'),
      item('/creatrices', 'Créatrices', 'creators'),
    ],
    settings: item('/reglages', 'Réglages', 'settings'),
    home: '/suivi',
    phoneMenu: true,
    headed: new Set(),
    more: new Set(['/lyah', '/creatrices', '/reglages']),
  };

  function renderRail(path: string): void {
    const root = createRootRoute({
      component: (): JSX.Element => (
        <>
          <RailNav rail={rail} current={`/${path.split('/')[1] ?? ''}`} />
          <Outlet />
        </>
      ),
    });
    const routes = ['/suivi', '/lyah', '/creatrices', '/reglages'].map((to) =>
      createRoute({ getParentRoute: () => root, path: to }),
    );
    const router = createRouter({
      routeTree: root.addChildren(routes),
      history: createMemoryHistory({ initialEntries: [path] }),
    });
    // The rail reads its counts (ADR 0134 § 8): a client of its own, as in the app.
    render(
      <QueryClientProvider client={new QueryClient()}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    );
  }

  it('lights up when the screen shown is one of its tabs', async () => {
    renderRail('/creatrices');
    const more = await screen.findByRole('button', { name: 'Plus' });
    expect(more.getAttribute('data-current')).toBe('true');
    expect(screen.getByTitle('Créatrices').getAttribute('data-phone')).toBe('more');
    expect(screen.getByTitle('Suivi').getAttribute('data-phone')).toBe('bar');
  });

  // The creator selector can come in between the lens's placing and the observer's first report (recette 24/12).
  it('puts its lens back on the lit tab at the first report already, when the head grew before it', async () => {
    let report = (): void => undefined;
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(told: () => void) {
          report = told;
        }
        observe = vi.fn();
        disconnect = vi.fn();
      },
    );
    renderRail('/creatrices');
    const tab = await screen.findByTitle('Créatrices');
    const lens = document.querySelector<HTMLElement>('.nv-rail__lens');
    Object.defineProperty(tab, 'offsetTop', { configurable: true, value: 238 });
    report();
    expect(lens?.style.transform).toBe('translateY(238px)');
  });

  it('opens a modal sheet on the current tab, keeps Tab inside, and gives the focus back on Escape', async () => {
    renderRail('/creatrices');
    const more = await screen.findByRole('button', { name: 'Plus' });
    more.focus();
    fireEvent.click(more);
    const sheet = screen.getByRole('dialog', { name: 'Plus' });
    expect(more.getAttribute('aria-expanded')).toBe('true');
    const links = within(sheet).getAllByRole('link');
    expect(links.map((link) => link.textContent)).toEqual(['Lyah', 'Créatrices', 'Réglages']);
    expect(document.activeElement).toBe(within(sheet).getByRole('link', { current: 'page' }));

    links[2]?.focus();
    fireEvent.keyDown(sheet, { key: 'Tab' });
    expect(document.activeElement).toBe(links[0]);
    fireEvent.keyDown(sheet, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(links[2]);

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(more);
  });

  it('closes on a tap outside, and when a tab is chosen', async () => {
    renderRail('/suivi');
    const more = await screen.findByRole('button', { name: 'Plus' });
    expect(more.getAttribute('data-current')).toBe('false');
    fireEvent.click(more);
    const scrim = document.querySelector('.nv-more-scrim');
    if (scrim === null) throw new Error('no scrim');
    fireEvent.click(scrim);
    expect(screen.queryByRole('dialog')).toBeNull();

    fireEvent.click(more);
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('link', { name: 'Réglages' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

describe('« Plus » on the phone, signing out (recette 28/10, M14)', () => {
  const rail: Rail = {
    kind: 'chatter',
    items: [{ to: '/suivi', label: 'Suivi', icon: 'tracking', family: null }],
    settings: null,
    home: '/suivi',
    headed: new Set(),
    more: new Set(),
    phoneMenu: true,
  };

  function renderRail(onSignOut: () => void, shown: Rail = rail): void {
    const root = createRootRoute({
      component: (): JSX.Element => <RailNav rail={shown} current="/suivi" onSignOut={onSignOut} />,
    });
    const router = createRouter({
      routeTree: root.addChildren([createRoute({ getParentRoute: () => root, path: '/suivi' })]),
      history: createMemoryHistory({ initialEntries: ['/suivi'] }),
    });
    // The rail reads its counts (ADR 0134 § 8): a client of its own, as in the app.
    render(
      <QueryClientProvider client={new QueryClient()}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    );
  }

  it('leaves « Plus » out when every tab fits and Moi › Préférences holds the rest (D-03)', async () => {
    renderRail(vi.fn(), {
      ...rail,
      items: [...rail.items, { to: '/moi', label: 'Moi', icon: 'me', family: null }],
      phoneMenu: false,
    });
    await screen.findByRole('link', { name: 'Moi' });
    expect(screen.queryByRole('button', { name: 'Plus' })).toBeNull();
  });

  it('offers to sign out, even on a rail whose tabs all fit on the bar', async () => {
    const onSignOut = vi.fn();
    renderRail(onSignOut);
    fireEvent.click(await screen.findByRole('button', { name: 'Plus' }));
    const sheet = screen.getByRole('dialog', { name: 'Plus' });
    const out = within(sheet).getByRole('button', { name: 'Se déconnecter' });
    expect(document.activeElement).toBe(out);
    fireEvent.click(out);
    expect(onSignOut).toHaveBeenCalledOnce();
  });

  // L07-16: Moi under « Plus » holds the account; the sheet does not say it a second time under it.
  it('leaves the account out of the sheet when Moi is in it', async () => {
    const root = createRootRoute({
      component: (): JSX.Element => (
        <MoreSheet
          items={[{ to: '/moi', label: 'Moi', icon: 'me', family: null }]}
          reportsWait={false}
          current="/suivi"
          onSignOut={vi.fn()}
          account={{
            name: 'Manager Un',
            role: 'Manager',
            avatar: 'manager',
            security: '/moi/securite',
            extension: true,
            media: false,
            agent: false,
          }}
          onClose={vi.fn()}
        />
      ),
    });
    const router = createRouter({
      routeTree: root.addChildren([createRoute({ getParentRoute: () => root, path: '/suivi' })]),
      history: createMemoryHistory({ initialEntries: ['/suivi'] }),
    });
    render(
      <QueryClientProvider client={new QueryClient()}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    );
    const sheet = await screen.findByRole('dialog', { name: 'Plus' });
    expect(within(sheet).getByRole('link', { name: 'Moi' })).toBeDefined();
    expect(within(sheet).queryByRole('button', { name: 'Se déconnecter' })).toBeNull();
    expect(within(sheet).queryByRole('link', { name: 'Sécurité' })).toBeNull();
    expect(within(sheet).queryByText('Manager Un')).toBeNull();
  });

  it('wears the one avatar of Impera in the account menu: the manager’s laurels for the owner, the quill for a chatter', async () => {
    renderApp(owner, '/');
    const ownerButton = await waitFor(() => {
      const found = document.querySelector('.nv-user__btn');
      expect(found).not.toBeNull();
      return found;
    });
    expect(ownerButton?.querySelector('svg.avatar--team')).not.toBeNull();
    expect(document.querySelector('.nv-avatar')).toBeNull();
    cleanup();
    renderApp(chatter, '/suivi');
    await waitFor(() => {
      expect(document.querySelector('.nv-user__btn svg.avatar--team')).not.toBeNull();
    });
  });

  it('puts it under the tabs of the sheet in the app', async () => {
    renderApp(owner, '/');
    fireEvent.click(await screen.findByRole('button', { name: 'Plus' }));
    const sheet = screen.getByRole('dialog', { name: 'Plus' });
    const lines = [...sheet.querySelectorAll('.nv-more__item')].map((line) => line.textContent);
    expect(lines.at(-1)).toBe('Se déconnecter');
  });
});

describe('Messages › Alertes (P4-01, ADR 0134 § 5)', () => {
  const suiviTabs = async (
    section = 'Messages',
  ): Promise<{ readonly label: string; readonly current: boolean }[]> =>
    within(await screen.findByRole('navigation', { name: section }))
      .getAllByRole('link')
      .map((link) => ({ label: link.textContent, current: link.getAttribute('aria-current') === 'page' }));

  beforeEach(() => {
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe = vi.fn();
        disconnect = vi.fn();
      },
    );
  });

  it('is a view of Suivi for the owner and a manager, lit alone on its own address', async () => {
    renderApp(owner, '/suivi/alertes');
    expect(await suiviTabs()).toEqual([
      { label: 'À répondre', current: false },
      { label: 'Toutes', current: false },
      { label: 'Alertes', current: true },
    ]);
    cleanup();
    // A link to a conversation keeps working: it opens under « Toutes » (écran des fans, 27/11).
    const router = renderApp(manager, '/suivi?conversation=0192f3a0-0000-7000-8000-0000000000d1');
    expect(await suiviTabs()).toEqual([
      { label: 'À répondre', current: false },
      { label: 'Toutes', current: true },
      { label: 'Alertes', current: false },
    ]);
    expect(router.state.location.pathname).toBe('/suivi/conversations');
    cleanup();
    renderApp(owner, '/suivi');
    expect(await suiviTabs()).toEqual([
      { label: 'À répondre', current: true },
      { label: 'Toutes', current: false },
      { label: 'Alertes', current: false },
    ]);
  });

  it('sends a chatter to his own Suivi, which has no such view', async () => {
    const router = renderApp(chatter, '/suivi/alertes');
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/suivi');
    });
    expect(screen.queryByRole('navigation', { name: 'Suivi' })).toBeNull();
  });

  it('sends a creator home, as from all of Suivi', async () => {
    const router = renderApp({ ...base, role: 'creator', team: null, teamScope: 'self' }, '/suivi/alertes');
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/aujourdhui');
    });
  });

  it('leads Fans, by both its old addresses, to the first tab of her sheet (écran des fans, 27/11)', async () => {
    const router = renderApp(owner, '/fans');
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/creatrices');
    });
    expect(router.state.location.search).toEqual({ onglet: 'fans' });
    // Fans is no tab of the rail, nor of Suivi any more.
    expect(tabs()).not.toContain('Fans');
  });

  it('keeps Fans from a chatter, on its old address too: he lands on his own Suivi', async () => {
    const router = renderApp(chatter, '/fans');
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/suivi');
    });
    expect(screen.queryByRole('link', { name: 'Fans' })).toBeNull();
  });

  it('sends a chatter’s Moi › Calendrier to Planning, where « Dans mon téléphone » is, and leaves a manager’s (ADR 0134, lot 1)', async () => {
    const mine = renderApp(chatter, '/moi/calendrier');
    await waitFor(() => {
      expect(mine.state.location.pathname).toBe('/planning');
    });
    cleanup();
    const his = renderApp(manager, '/moi/calendrier');
    await waitFor(() => {
      expect(his.state.location.pathname).toBe('/moi/calendrier');
    });
    expect(await screen.findByRole('link', { name: 'Compte', current: 'page' })).toBeTruthy();
  });

  it('keeps under « Plus » the counts of the tabs it holds, for its dot (ADR 0134 § 8)', async () => {
    renderApp(owner, '/suivi');
    const more = await screen.findByRole('button', { name: /^Plus/u });
    // Nothing waits in this test: the holder is there, empty, and « Plus » reads bare.
    expect(more.querySelector('.nv-rail__under')).not.toBeNull();
    expect(more.querySelector('.nv-rail__under .nv-count')).toBeNull();
  });

  it('opens Équipe on the reports its count announces, and says on « Plus » what came (audit du 21/12)', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        if (url === '/v1/scheduling/shift-reports')
          return Promise.resolve(
            new Response(JSON.stringify({ reports: [sent(PAST)], shifts: [], accounts: [], members: [] })),
          );
        if (url === '/v1/notifications/inbox')
          return Promise.resolve(
            new Response(
              JSON.stringify({
                items: [
                  {
                    id: '00000000-0000-4000-8000-000000000001',
                    reason: 'agency_alert',
                    title: 'Sauvegarde en retard',
                    url: '/',
                    body: null,
                    quiet: false,
                    grouped: false,
                    at: new Date().toISOString(),
                  },
                ],
              }),
            ),
          );
        return new Promise<Response>(() => undefined);
      }),
    );
    renderApp(manager, '/suivi');
    const team = await screen.findByRole('link', { name: 'Équipe, 1 rapport à décider' });
    expect(team.getAttribute('href')).toBe('/equipe/rapports');
    expect(await screen.findByRole('button', { name: /^Plus.*1 nouvelle notification/u })).toBeTruthy();
  });

  it('closes the manager’s Agence before Moi, a tab of no family (ADR 0149 § 2)', async () => {
    renderApp(manager, '/suivi');
    const moi = await screen.findByRole('link', { name: 'Moi' });
    expect(moi.previousElementSibling?.className).toBe('nv-rail__gap');
    expect(screen.getByText('Agence').className).toBe('nv-rail__heading');
  });
});

describe('an address that leads nowhere (recette 28/10, M1)', () => {
  it('says so in French, lights no tab, and leads back to the first one', async () => {
    renderApp(owner, '/nimporte-quoi');
    expect(
      await screen.findByRole('heading', { name: 'L’adresse est mal écrite, ou la page a changé de place.' }),
    ).toBeDefined();
    expect(screen.queryByText('Not Found')).toBeNull();
    const nav = screen.getByRole('navigation', { name: 'Navigation' });
    expect(nav.querySelector('[aria-current="page"]')).toBeNull();
    expect(screen.getByRole('link', { name: 'Retour au Dashboard' }).getAttribute('href')).toBe('/');
    expect(document.title).toBe('Page introuvable · Impera');
  });
});

describe('Créatrices for a manager (recette NAV-10)', () => {
  it('keeps the list’s address free of a tab of her sheet', async () => {
    const router = renderApp(manager, '/creatrices');
    expect(await screen.findByRole('heading', { level: 1 })).toBeDefined();
    expect(router.state.location.pathname).toBe('/creatrices');
    expect(router.state.location.search).toEqual({});
  });
});

describe('a broken link (recette 16/11, CHT-06)', () => {
  it('opens a chatter’s planning on this week, never an error in English', async () => {
    renderApp(chatter, '/planning?semaine=abc&mois=zz');
    expect(await screen.findByRole('heading', { name: 'Planning', level: 1 })).toBeDefined();
    expect(screen.queryByText(/Something went wrong/u)).toBeNull();
    expect(screen.queryByText('Cette page n’a pas pu s’afficher')).toBeNull();
  });
});

describe('the tab’s title (recette 28/10, M2)', () => {
  it('names the screen on show', async () => {
    const router = renderApp(owner, '/suivi');
    await waitFor(() => {
      // The section as its menu says it (L07-05, « Messages » since 06/12).
      expect(document.title).toBe('Messages · Impera');
    });
    await router.navigate({ to: '/creatrices' });
    await waitFor(() => {
      expect(document.title).toBe('Créatrices · Impera');
    });
  });
});

describe('the shell’s landmarks (design 29/10)', () => {
  beforeEach(() => {
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe = vi.fn();
        disconnect = vi.fn();
      },
    );
  });

  it('lights no tab on an unknown screen inside a section (NAV-01)', async () => {
    renderApp(owner, '/equipe/nexiste-pas');
    expect(
      await screen.findByRole('heading', { name: 'L’adresse est mal écrite, ou la page a changé de place.' }),
    ).toBeDefined();
    const nav = screen.getByRole('navigation', { name: 'Navigation' });
    expect(nav.querySelector('[aria-current="page"]')).toBeNull();
  });

  it('names the view and its section in the tab’s title (NAV-12)', async () => {
    renderApp(owner, '/equipe/membres');
    await waitFor(() => {
      expect(document.title).toBe('Membres · Équipe · Impera');
    });
  });

  it('says Lyah’s state in her own row on every screen, the pill gone (maquette du 10/12)', async () => {
    const router = renderApp(owner, '/');
    await screen.findByText('Chatting');
    const nav = screen.getByRole('navigation', { name: 'Navigation' });
    expect(nav.querySelector('.nv-rail__agent')).toBeNull();
    expect(nav.querySelector('[data-section="/lyah"] .nv-rail__lyah-state')).not.toBeNull();
    await router.navigate({ to: '/suivi' });
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/suivi');
    });
    expect(nav.querySelector('.nv-rail__agent')).toBeNull();
    expect(nav.querySelector('[data-section="/lyah"] .nv-rail__lyah-state')).not.toBeNull();
  });

  it('never shows a creator the agent’s pill, nor reads the Dashboard for her (CR-02 c2b)', async () => {
    const creator: Me = { ...base, role: 'creator', team: null, teamScope: 'self' };
    const router = renderApp(creator, '/aujourdhui');
    await screen.findByRole('heading', { name: 'Aujourd’hui', level: 1 });
    const nav = screen.getByRole('navigation', { name: 'Navigation' });
    expect(nav.querySelector('.nv-rail__agent')).toBeNull();
    await router.navigate({ to: '/moi/profil' });
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/moi/profil');
    });
    expect(nav.querySelector('.nv-rail__agent')).toBeNull();
    // `GET /v1/dashboard` answers her 403: nothing on her screens asks for it.
    const urls = vi.mocked(fetch).mock.calls.map(([url]) => (typeof url === 'string' ? url : ''));
    expect(urls.filter((url) => url.includes('/v1/dashboard'))).toEqual([]);
  });

  it('opens on a link to skip the rail, and puts the keyboard on the new section (NAV-20)', async () => {
    const router = renderApp(owner, '/suivi');
    const skip = await screen.findByRole('link', { name: 'Aller au contenu' });
    expect(skip.getAttribute('href')).toBe('#contenu');
    expect(document.getElementById('contenu')?.tagName).toBe('MAIN');
    await router.navigate({ to: '/creatrices' });
    await waitFor(() => {
      expect(document.getElementById('contenu')?.contains(document.activeElement)).toBe(true);
    });
  });
});

describe('the account’s menu (NAV-02, NAV-03)', () => {
  beforeEach(() => {
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe = vi.fn();
        disconnect = vi.fn();
      },
    );
  });

  it('names who is signed in, holds the appearance and the way out, and closes on Escape', async () => {
    const onSignOut = vi.fn();
    const router = createAppRouter(
      { user: owner, onSignOut },
      createMemoryHistory({ initialEntries: ['/suivi'] }),
    );
    render(
      <QueryClientProvider client={new QueryClient()}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    );
    const button = await screen.findByRole('button', { name: /Nora/u });
    expect(button.textContent).toContain('Propriétaire');
    fireEvent.click(button);
    const menu = document.getElementById('nv-user-menu');
    if (menu === null) throw new Error('no menu');
    const night = within(menu).getByRole('radio', { name: 'Nuit' });
    expect(within(menu).getByRole('radiogroup', { name: 'Apparence' })).toBeDefined();
    fireEvent.keyDown(night, { key: 'ArrowRight' });
    expect(within(menu).getByRole('radio', { name: 'Jour' }).getAttribute('aria-checked')).toBe('true');
    fireEvent.click(within(menu).getByRole('button', { name: 'Se déconnecter' }));
    expect(onSignOut).toHaveBeenCalledOnce();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(document.getElementById('nv-user-menu')).toBeNull();
    expect(document.activeElement).toBe(button);
    localStorage.clear();
  });

  it('says the same on the phone, in « Plus »', async () => {
    renderApp(owner, '/');
    fireEvent.click(await screen.findByRole('button', { name: 'Plus' }));
    const sheet = screen.getByRole('dialog', { name: 'Plus' });
    expect(within(sheet).getByText('Nora')).toBeDefined();
    expect(within(sheet).getByText('Propriétaire')).toBeDefined();
    expect(within(sheet).getByRole('radiogroup', { name: 'Apparence' })).toBeDefined();
    // What « Appareil » means is on screen: a phone has no hover to show a title.
    expect(
      within(sheet).getByText(
        'Appareil suit le réglage clair ou sombre du téléphone ou de l’ordinateur. Le choix vaut pour ce navigateur.',
      ),
    ).toBeDefined();
  });
});

describe('the account’s security, from its menu (SEC-04)', () => {
  beforeEach(() => {
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe = vi.fn();
        disconnect = vi.fn();
      },
    );
  });

  const operator: Me = { ...base, role: 'operator', team: null, teamScope: 'self' };
  const creator: Me = { ...base, role: 'creator', team: null, teamScope: 'self' };

  it('leads each role to its own screen', async () => {
    for (const [user, path, name] of [
      [owner, '/reglages/securite', 'Sécurité'],
      // Everyone else's own sign-in is in Moi › Compte (names of 06/12); hers too (ADR 0042 § 8).
      [manager, '/moi/compte', 'Compte'],
      [chatter, '/moi/compte', 'Compte'],
      [operator, '/moi/compte', 'Compte'],
      [creator, '/moi/compte', 'Compte'],
    ] satisfies [Me, string, string][]) {
      renderApp(user, '/suivi');
      fireEvent.click(await screen.findByRole('button', { name: /Nora/u }));
      const menu = document.getElementById('nv-user-menu');
      if (menu === null) throw new Error('no menu');
      expect(within(menu).getByRole('link', { name }).getAttribute('href')).toBe(path);
      // The guide, out of the tabs since the names of 06/12, is in the account's menu for everyone.
      expect(within(menu).getByRole('link', { name: 'Aide' }).getAttribute('href')).toBe('/aide');
      cleanup();
    }
  });

  // Recette visuelle 16/11 (CHA-16, CRE-07, GES-11): one page for one's security, not a second one off the rail.
  it('leads every other account from /compte/securite to its own page, its query kept', async () => {
    for (const [user, path, name] of [
      [manager, '/moi/compte', 'Compte'],
      [chatter, '/moi/compte', 'Compte'],
      [operator, '/moi/compte', 'Compte'],
      [creator, '/moi/compte', 'Compte'],
      [owner, '/reglages/securite', /^Sécurité/u],
    ] satisfies [Me, string, string | RegExp][]) {
      const router = renderApp(user, '/compte/securite?depuis=menu#codes');
      await waitFor(() => {
        expect(router.state.location.pathname).toBe(path);
      });
      expect(router.state.location.searchStr).toBe('?depuis=menu');
      expect(router.state.location.hash).toBe('codes');
      expect((await screen.findAllByRole('link', { name, current: 'page' })).length).toBeGreaterThan(0);
      // Not refused: it is his own page, nothing to explain.
      expect(screen.queryByText('Cette page n’est pas dans ton espace.')).toBeNull();
      cleanup();
    }
  });

  it('draws his rail as one list, no gap between tabs of families without a heading (PIL-15)', async () => {
    renderApp(operator, '/');
    const rail = await screen.findByRole('navigation', { name: 'Navigation' });
    expect(rail.querySelectorAll('.nv-rail__heading')).toHaveLength(0);
    expect(rail.querySelectorAll('.nv-rail__gap')).toHaveLength(0);
  });
});

describe('the shell while a screen loads (review of #313)', () => {
  beforeEach(() => {
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe = vi.fn();
        disconnect = vi.fn();
      },
    );
  });

  it('never reads « introuvable » on the way between two sub-tabs, keeps its stage, and leaves the focus alone', async () => {
    const router = renderApp(owner, '/equipe/membres');
    await waitFor(() => {
      expect(document.title).toBe('Membres · Équipe · Impera');
    });
    const stage = document.getElementById('contenu');
    const titles: string[] = [];
    const observer = new MutationObserver(() => {
      titles.push(document.title);
    });
    observer.observe(document.head, { subtree: true, childList: true, characterData: true });
    const lit: (string | null)[] = [];
    const unsubscribe = router.subscribe('onBeforeRouteMount', () => {
      lit.push(document.querySelector('.nv-rail [aria-current="page"]')?.getAttribute('title') ?? null);
    });
    await router.navigate({ to: '/equipe/rapports' });
    await waitFor(() => {
      expect(document.title).toBe('Rapports · Équipe · Impera');
    });
    observer.disconnect();
    unsubscribe();
    expect(titles.filter((title) => title.startsWith('Page introuvable'))).toEqual([]);
    expect(lit.filter((title) => title !== 'Équipe')).toEqual([]);
    expect(document.getElementById('contenu')).toBe(stage);
    expect(document.activeElement?.tagName).not.toBe('H1');
  });

  it('says « pas dans ton espace » on a link followed inside the app, even to the screen already shown', async () => {
    const router = renderApp(manager, '/');
    await screen.findByRole('navigation', { name: 'Navigation' });
    const region = screen.getAllByRole('status').find((node) => node.classList.contains('nv-notice-region'));
    // The region is there before it speaks: a screen reader announces what comes into it.
    expect(region?.textContent).toBe('');
    await router.navigate({ to: '/reglages/alertes' });
    await waitFor(() => {
      expect(region?.textContent).toBe('Cette page n’est pas dans ton espace.');
    });
    expect(router.state.location.pathname).toBe('/');
  });

  it('says it too when a tab of the rail turns a manager away: the exports, a member’s file (recette EQP-03)', async () => {
    for (const [at, home] of [
      ['/paie/exports', '/paie/quinzaine'],
      ['/equipe/membres/m1/dossier', '/equipe/membres'],
    ] as const) {
      const router = renderApp(manager, at);
      await waitFor(() => {
        expect(router.state.location.pathname).toBe(home);
      });
      expect(await screen.findByText('Cette page n’est pas dans ton espace.')).toBeDefined();
      cleanup();
    }
  });

  it('says nothing when the app opens on its own address, for a rail without the Dashboard (relecture #484)', async () => {
    const creator: Me = { ...base, role: 'creator', creatorIds: [], team: null, teamScope: 'self' };
    for (const [user, home] of [
      [creator, '/aujourdhui'],
      [chatter, '/aujourdhui'],
    ] satisfies [Me, string][]) {
      const router = renderApp(user, '/');
      await waitFor(() => {
        expect(router.state.location.pathname).toBe(home);
      });
      await screen.findByRole('navigation', { name: 'Navigation' });
      const region = screen
        .getAllByRole('status')
        .find((node) => node.classList.contains('nv-notice-region'));
      expect(region?.textContent).toBe('');
      expect(screen.queryByText('Cette page n’est pas dans ton espace.')).toBeNull();
      cleanup();
    }
  });

  it('says it once: neither « Précédent » nor a reload says it again', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const router = renderApp(manager, '/reglages/alertes');
    expect(await screen.findByText('Cette page n’est pas dans ton espace.')).toBeDefined();
    await waitFor(() => {
      expect(router.state.location.state.notice).toBeUndefined();
    });
    vi.advanceTimersByTime(6_000);
    await waitFor(() => {
      expect(screen.queryByText('Cette page n’est pas dans ton espace.')).toBeNull();
    });
    await router.navigate({ to: '/suivi' });
    router.history.back();
    await waitFor(() => {
      expect(router.state.resolvedLocation?.pathname).toBe('/');
    });
    expect(screen.queryByText('Cette page n’est pas dans ton espace.')).toBeNull();
    vi.useRealTimers();
  });

  it('says it under StrictMode too, as in the app', async () => {
    const operator: Me = { ...base, role: 'operator', team: null, teamScope: 'self' };
    const router = createAppRouter(
      { user: operator, onSignOut: () => undefined },
      createMemoryHistory({ initialEntries: ['/reglages/alertes'] }),
    );
    render(
      <StrictMode>
        <QueryClientProvider client={new QueryClient()}>
          <RouterProvider router={router} />
        </QueryClientProvider>
      </StrictMode>,
    );
    expect(await screen.findByText('Cette page n’est pas dans ton espace.')).toBeDefined();
  });
});

// Recette visuelle 16/11 (COH-02, CHA-11, CRE-09): one width per section, the reading ones narrow.
describe('the width of each section without tabs', () => {
  beforeEach(() => {
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe = vi.fn();
        disconnect = vi.fn();
      },
    );
    vi.stubGlobal('matchMedia', vi.fn(computer));
  });

  const creator: Me = { ...base, role: 'creator', team: null, teamScope: 'self', creatorIds: ['c1'] };
  it.each([
    // Two columns on a computer: who to talk to, his figures beside (Charles, 21/11).
    ['/aujourdhui', 'Aujourd’hui', 'wide', chatter],
    ['/planning', 'Planning', 'wide', chatter],
    ['/notifications', 'Notifications', 'wide', chatter],
    ['/aide/installer', 'Installer Impera', 'wide', chatter],
    ['/aide/extension', 'Installer l’extension', 'wide', chatter],
    // Her money and its curve lead: a board, no longer a reading column (« Le canal », 22/12).
    ['/aujourdhui', 'Aujourd’hui', 'wide', creator],
    ['/contenu', 'Contenu', 'wide', creator],
    ['/semaine', 'Semaine', 'wide', creator],
    ['/chiffres', 'Gains', 'wide', creator],
    ['/chiffres/fans', 'Gains', 'wide', creator],
    ['/creatrices', 'Créatrices', 'wide', owner],
    ['/creatrices/structures', 'Structures de script', 'wide', owner],
  ] satisfies [string, string, 'wide' | 'narrow', Me][])(
    'lays %s (« %s ») in the %s column',
    async (path, title, width, user) => {
      renderApp(user, path);
      const heading = await screen.findByRole('heading', { level: 1, name: title });
      expect(heading.closest('.nv-page')?.getAttribute('data-width')).toBe(width);
    },
  );
});

// Navigation validée le 06/12: Entraîner became Lyah, its old addresses lead where each screen went.
describe('the old addresses of Entraîner, Trafic, Agenda and Ventes', () => {
  beforeEach(() => {
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe = vi.fn();
        disconnect = vi.fn();
      },
    );
    vi.stubGlobal('matchMedia', vi.fn(computer));
  });

  it.each([
    ['/entrainer', '/lyah/apercu'],
    ['/entrainer/playground', '/lyah/playground'],
    ['/entrainer/corrections', '/lyah/a-relire'],
    ['/entrainer/tests', '/lyah/playground'],
    ['/entrainer/canal', '/publications/essayer'],
    ['/reglages/consommation-ia', '/lyah/cout'],
    ['/trafic', '/publications/liens'],
    ['/entrainer/constructor', '/lyah/apercu'],
    ['/entrainer/toString', '/lyah/apercu'],
  ])('leads the owner from %s to %s', async (from, to) => {
    const router = renderApp(owner, from);
    await waitFor(() => {
      expect(router.state.location.pathname).toBe(to);
    });
  });

  it.each(['/publications/essayer', '/publications/liens'])(
    'keeps a manager out of %s, Diffusion being the owner’s alone',
    async (from) => {
      const router = renderApp(manager, from);
      await waitFor(() => {
        expect(router.state.location.pathname.startsWith('/publications')).toBe(false);
      });
    },
  );

  it('opens Lyah on « Aperçu » for the owner, under its own title', async () => {
    renderApp(owner, '/lyah');
    expect(await screen.findByRole('heading', { level: 1, name: 'Lyah' })).toBeDefined();
  });

  it.each([
    ['/agenda?vue=semaine', '/semaine', { vue: 'semaine' }],
    ['/ventes', '/chiffres', {}],
  ])('leads a creator from %s to %s, its search kept', async (from, to, search) => {
    const router = renderApp({ ...base, role: 'creator', team: null, teamScope: 'self' }, from);
    await waitFor(() => {
      expect(router.state.location.pathname).toBe(to);
    });
    expect(router.state.location.search).toEqual(search);
  });
});

// Recette visuelle 16/11 (T9): the guides hang from Réglages for the owner, who has no Moi.
describe('a guide opened by the owner', () => {
  beforeEach(() => {
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe = vi.fn();
        disconnect = vi.fn();
      },
    );
  });

  it('lights Réglages and leads back to it', async () => {
    renderApp(owner, '/aide/reveal');
    const title = await screen.findByRole('heading', { level: 1, name: 'Reconnecter Reveal' });
    const back = within(title.parentElement ?? document.body).getByRole('link', { name: 'Réglages' });
    expect(back.getAttribute('href')).toBe('/reglages');
    expect(
      screen
        .getByRole('navigation', { name: 'Navigation' })
        .querySelector('[aria-current="page"]')
        ?.getAttribute('title'),
    ).toBe('Réglages');
  });
});

describe('the header of a section with sub-tabs (NAV-08)', () => {
  beforeEach(() => {
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe = vi.fn();
        disconnect = vi.fn();
      },
    );
  });

  it('stays put when a sub-tab is chosen, and plays again in another section', async () => {
    const router = renderApp(owner, '/equipe/planning');
    await screen.findByRole('navigation', { name: 'Équipe' });
    const stage = (): HTMLElement | null => document.getElementById('contenu');
    expect(stage()?.hasAttribute('data-within')).toBe(false);
    await router.navigate({ to: '/equipe/membres' });
    await waitFor(() => {
      expect(stage()?.hasAttribute('data-within')).toBe(true);
    });
    await router.navigate({ to: '/paie/releves' });
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/paie/releves');
    });
    expect(stage()?.hasAttribute('data-within')).toBe(false);
  });

  // Recette visuelle 16/11 (T1, T2, T3): the section above the title, the open tab as the title, the tabs on a row of
  // their own (never in the actions), and one width for every tab of a section.
  it.each([
    ['/suivi/conversations', 'Messages', 'Toutes', 'wide', owner],
    ['/suivi/alertes', 'Messages', 'Alertes', 'wide', owner],
    ['/lyah/playground', 'Lyah', 'Playground', 'wide', owner],
    ['/publications/liens', 'Diffusion', 'Sources', 'wide', owner],
    ['/equipe/planning', 'Équipe', 'Planning', 'wide', owner],
    ['/equipe/rapports', 'Équipe', 'Rapports', 'wide', owner],
    ['/equipe/membres', 'Équipe', 'Membres', 'wide', owner],
    // Équipe › Comptes Reveal: its tab comes with the server's counts, which this shell test never answers.
    ['/paie/quinzaine', 'Paie', 'Quinzaine', 'wide', owner],
    ['/paie/releves', 'Paie', 'Relevés', 'wide', owner],
    ['/paie/primes-malus', 'Paie', 'Primes et malus', 'wide', owner],
    ['/paie/objectifs', 'Paie', 'Objectifs', 'wide', owner],
    ['/paie/factures', 'Paie', 'Factures', 'wide', owner],
    ['/paie/exports', 'Paie', 'Exports', 'wide', owner],
    // Moi in the names of 06/12: one Compte for everyone, his profile at the head of his Dossier.
    ['/moi/bilan', 'Moi', 'Mon bilan', 'narrow', manager],
    ['/moi/dossier', 'Moi', 'Dossier', 'narrow', manager],
    ['/moi/factures', 'Moi', 'Mes factures', 'narrow', manager],
    // His calendar's link opens from Compte, which it lights.
    ['/moi/calendrier', 'Moi', 'Compte', 'narrow', manager],
    ['/moi/compte', 'Moi', 'Compte', 'narrow', manager],
    ['/commissions', 'Commissions', 'Relevés', 'wide', chatter],
    ['/commissions/factures', 'Commissions', 'Factures', 'wide', chatter],
    ['/moi/dossier', 'Moi', 'Dossier', 'narrow', chatter],
    [
      '/moi/profil',
      'Moi',
      'Profil',
      'wide',
      { ...base, role: 'creator', team: null, teamScope: 'self' } satisfies Me,
    ],
  ] satisfies [string, string, string, 'wide' | 'narrow', Me][])(
    // Nuit pro (L07-06): the title is the label clicked in the menu, the tab open is said by the tabs.
    'titles %s by its section « %s », its tab « %s » lit on a row of its own, %s',
    async (path, section, tab, width, user) => {
      // The Playground listens to the phone's width.
      vi.stubGlobal('matchMedia', vi.fn(computer));
      renderApp(user, path);
      const tabs0 = await screen.findByRole('navigation', { name: section });
      const head = tabs0.closest<HTMLElement>('.nv-page__head');
      if (head === null) throw new Error('no header');
      expect(within(head).getByRole('heading', { level: 1 }).textContent).toBe(section);
      expect(head.querySelector('.nv-page__title > .nv-eyebrow')?.textContent).not.toBe(section);
      const tabs = await within(head).findByRole('navigation', { name: section });
      expect(tabs.closest('.nv-page__tabs')?.parentElement).toBe(head);
      expect(tabs.closest('.nv-page__actions')).toBeNull();
      expect(
        within(tabs)
          .getByRole('link', { name: new RegExp(`^${tab}`, 'u') })
          .getAttribute('aria-current'),
      ).toBe('page');
      expect(head.closest('.nv-page')?.getAttribute('data-width')).toBe(width);
    },
  );

  // « ok maquette » du 23/12: one list of every section, each with where it stands, the open one lit beside its screen.
  it.each([
    ['/reglages/modeles-ia', 'Modèles et budget'],
    ['/reglages/ventes', 'Plateformes'],
    ['/reglages/alertes', 'Qui prévenir'],
    ['/reglages/telegram', 'Bots Telegram'],
    ['/reglages/regles-de-paie', 'Règles de paie'],
    ['/reglages/facturation', 'Facturation'],
    ['/reglages/sauvegardes', 'Sauvegardes'],
    ['/reglages/securite', 'Sécurité'],
  ] as const)('opens %s on « %s », lit in the one list beside it, wide', async (path, name) => {
    vi.stubGlobal('matchMedia', vi.fn(computer));
    renderApp(owner, path);
    const title = await screen.findByRole('heading', { level: 1, name: 'Réglages' });
    const page = title.closest<HTMLElement>('.nv-page');
    if (page === null) throw new Error('no page');
    const list = within(page).getByRole('navigation', { name: 'Réglages' });
    expect(within(list).getAllByRole('link', { current: 'page' })).toHaveLength(1);
    expect(within(list).getByRole('link', { current: 'page' }).textContent).toContain(name);
    expect(within(page).getByRole('heading', { level: 2, name })).toBeDefined();
    expect(page.getAttribute('data-width')).toBe('wide');
  });
});

// Recette NAV-09: one link only says « page actuelle », for a screen reader.
describe('aria-current (NAV-09)', () => {
  it('marks the home tab, never the brand beside it', async () => {
    renderApp(owner, '/');
    const brand = await screen.findByRole('link', { name: /^Impera, / });
    expect(brand.getAttribute('aria-current')).toBeNull();
    expect(brand.getAttribute('href')).toBe('/');
    expect(document.querySelectorAll('.nv-rail [aria-current="page"]')).toHaveLength(1);
  });

  it('never marks the way back to Réglages on one of its sections', async () => {
    vi.stubGlobal(
      'matchMedia',
      vi.fn(() => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() })),
    );
    renderApp(owner, '/reglages/modeles-ia');
    const back = await waitFor(() => {
      const link = document.querySelector('.nv-eyebrow > a');
      if (link === null) throw new Error('no way back');
      return link;
    });
    expect(back.textContent).toBe('Réglages');
    expect(back.getAttribute('aria-current')).toBeNull();
  });
});

describe('the menu while the next screen is on its way', () => {
  const lit = (): string[] =>
    [
      ...screen
        .getByRole('navigation', { name: 'Navigation' })
        .querySelectorAll('.nv-rail__item[aria-current="page"]'),
    ].map((tab) => tab.getAttribute('title') ?? '');

  /** Keeps the file of the screen at `path` from arriving, until the function returned is called. */
  function holdScreen(router: AppRouter, path: '/paie/quinzaine' | '/semaine'): () => void {
    const component = router.routesByPath[path].options.component;
    if (component === undefined) throw new Error('no screen');
    const { preload } = component;
    let arrive: () => void = () => undefined;
    const file = new Promise<void>((resolve) => {
      arrive = resolve;
    });
    component.preload = () => file;
    return () => {
      // The screen is shared by every test of this file.
      if (preload === undefined) delete component.preload;
      else component.preload = preload;
      arrive();
    };
  }

  it('lights the tab touched at once, and that one only, on a computer', async () => {
    const router = renderApp(owner, '/');
    await screen.findByRole('navigation', { name: 'Navigation' });
    const arrive = holdScreen(router, '/paie/quinzaine');
    const navigation = router.navigate({ to: '/paie/quinzaine' });
    await waitFor(() => {
      expect(lit()).toEqual(['Paie']);
    });
    // Left on its way, the navigation would act after the page of the test is gone.
    arrive();
    await navigation;
  });

  it('does the same on her phone, where nothing else moves', async () => {
    vi.stubGlobal('matchMedia', phone);
    const router = renderApp(
      { ...base, role: 'creator', team: null, teamScope: 'self', creatorIds: ['c1'] },
      '/aujourdhui',
    );
    await screen.findByRole('navigation', { name: 'Navigation' });
    const arrive = holdScreen(router, '/semaine');
    const navigation = router.navigate({ to: '/semaine' });
    await waitFor(() => {
      expect(lit()).toEqual(['Semaine']);
    });
    // Left on its way, the navigation would act after the page of the test is gone.
    arrive();
    await navigation;
  });
});
