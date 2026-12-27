// @vitest-environment jsdom
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { act, useState, type JSX } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { SubNav, type SubNavItem } from './layout';

const placeTabBarLens = vi.fn();
vi.mock('@impera/design-system', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@impera/design-system')>()),
  placeTabBarLens: (...args: unknown[]) => {
    placeTabBarLens(...args);
  },
}));

let setItems: (items: readonly SubNavItem[]) => void = () => undefined;
/** What the sub-nav watches for a change of size, and what it is told then. */
const watched = new Set<Element>();
type Sized = readonly { target: Element; contentRect: { width: number } }[];
let resized: (entries: Sized) => void = () => undefined;

function renderNav(first: readonly SubNavItem[]): void {
  const root = createRootRoute();
  const page = createRoute({
    getParentRoute: () => root,
    path: '/paie/quinzaine',
    component: function Page() {
      return <Nav first={first} />;
    },
  });
  const router = createRouter({
    routeTree: root.addChildren([page]),
    history: createMemoryHistory({ initialEntries: ['/paie/quinzaine'] }),
  });
  render(<RouterProvider router={router} />);
}

function Nav({ first }: { first: readonly SubNavItem[] }): JSX.Element {
  const [items, set] = useState(first);
  setItems = set;
  return <SubNav items={items} label="Paie" />;
}

beforeEach(() => {
  placeTabBarLens.mockClear();
  watched.clear();
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(told: (entries: Sized) => void) {
        resized = told;
      }
      observe = (target: Element): void => {
        watched.add(target);
      };
      unobserve = vi.fn();
      disconnect = vi.fn();
    },
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('SubNav', () => {
  it('moves its thumb again when a count arrives and widens a tab', async () => {
    const releves: SubNavItem = { to: '/paie/releves', label: 'Relevés' };
    renderNav([{ to: '/paie/quinzaine', label: 'Quinzaine' }, releves]);
    await screen.findByRole('link', { name: 'Quinzaine' });
    const before = placeTabBarLens.mock.calls.length;
    expect(before).toBeGreaterThan(0);
    act(() => {
      setItems([{ to: '/paie/quinzaine', label: 'Quinzaine', count: 4 }, releves]);
    });
    expect(screen.getByText('4').className).toBe('nv-count nv-subnav__count');
    expect(placeTabBarLens.mock.calls.length).toBeGreaterThan(before);
  });

  // Relecture d'Équipe (#567): on a phone, a tab widened by its count pushed « Exports » out of view, cut without fade.
  it('fades the edge a tab pushes out of view when it widens, the nav itself the same width', async () => {
    const releves: SubNavItem = { to: '/paie/releves', label: 'Relevés' };
    renderNav([{ to: '/paie/quinzaine', label: 'Quinzaine' }, releves]);
    const tab = await screen.findByRole('link', { name: 'Quinzaine' });
    const nav = screen.getByRole('navigation', { name: 'Paie' });
    expect(nav.dataset['more']).toBe('none');
    expect(watched.has(tab)).toBe(true);
    Object.defineProperty(nav, 'clientWidth', { configurable: true, value: 358 });
    Object.defineProperty(nav, 'scrollWidth', { configurable: true, value: 420 });
    act(() => {
      resized([]);
    });
    expect(nav.dataset['more']).toBe('end');
  });

  // Recette 07/11: on a phone, the creator sheet's tabs scrolled under a fade a finger could not tell from an end.
  it('puts a chevron on each edge that hides tabs, and pages to them', async () => {
    renderNav([
      { to: '/paie/quinzaine', label: 'Quinzaine' },
      { to: '/paie/releves', label: 'Relevés' },
    ]);
    await screen.findByRole('link', { name: 'Quinzaine' });
    const nav = screen.getByRole('navigation', { name: 'Paie' });
    expect(screen.queryByRole('button', { name: /Onglets/u })).toBeNull();
    const scrollBy = vi.fn();
    Object.defineProperty(nav, 'scrollBy', { configurable: true, value: scrollBy });
    Object.defineProperty(nav, 'clientWidth', { configurable: true, value: 300 });
    Object.defineProperty(nav, 'scrollWidth', { configurable: true, value: 600 });
    act(() => {
      resized([]);
    });
    expect(screen.queryByRole('button', { name: 'Onglets précédents' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Onglets suivants' }));
    expect(scrollBy).toHaveBeenCalledWith(expect.objectContaining({ left: 210 }));
    nav.scrollLeft = 300;
    fireEvent.scroll(nav);
    expect(screen.getByRole('button', { name: 'Onglets précédents' })).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Onglets suivants' })).toBeNull();
  });

  // Recette 11/11 (GES-16): a chevron's page ended anywhere, and the round sat on a label cut in two.
  it('pages to the first tab past the chevron, whole beside the other one, and back to the one hidden behind', async () => {
    renderNav([
      { to: '/paie/quinzaine', label: 'Quinzaine' },
      { to: '/paie/releves', label: 'Relevés' },
      { to: '/paie/objectifs', label: 'Objectifs' },
    ]);
    await screen.findByRole('link', { name: 'Quinzaine' });
    const nav = screen.getByRole('navigation', { name: 'Paie' });
    const scrollBy = vi.fn();
    Object.defineProperty(nav, 'scrollBy', { configurable: true, value: scrollBy });
    Object.defineProperty(nav, 'clientWidth', { configurable: true, value: 300 });
    Object.defineProperty(nav, 'scrollWidth', { configurable: true, value: 420 });
    const place = (name: string, left: number, width: number): void => {
      const tab = screen.getByRole('link', { name });
      Object.defineProperty(tab, 'offsetLeft', { configurable: true, value: left });
      Object.defineProperty(tab, 'offsetWidth', { configurable: true, value: width });
    };
    place('Quinzaine', 4, 130);
    place('Relevés', 136, 130);
    place('Objectifs', 268, 148);
    act(() => {
      resized([]);
    });
    // « Relevés » ends at 266, past 300 - 52 (the chevron and its fade): it comes to start just past the start one.
    fireEvent.click(screen.getByRole('button', { name: 'Onglets suivants' }));
    expect(scrollBy).toHaveBeenLastCalledWith(expect.objectContaining({ left: 136 - 52 }));
    nav.scrollLeft = 120;
    fireEvent.scroll(nav);
    // From there, « Relevés » starts under the start chevron (136 < 120 + 52): it comes back whole before the end one.
    fireEvent.click(screen.getByRole('button', { name: 'Onglets précédents' }));
    expect(scrollBy).toHaveBeenLastCalledWith(expect.objectContaining({ left: 136 + 130 + 52 - 300 - 120 }));
  });

  // Recette 11/11 (GES-04): Équipe › Comptes Reveal's tab comes with the server's answer; opened directly, it had no glass.
  it('puts its glass under the lit tab when that tab arrives after the others', async () => {
    const releves: SubNavItem = { to: '/paie/releves', label: 'Relevés' };
    renderNav([releves]);
    await screen.findByRole('link', { name: 'Relevés' });
    expect(placeTabBarLens).not.toHaveBeenCalled();
    act(() => {
      setItems([releves, { to: '/paie/quinzaine', label: 'Quinzaine' }]);
    });
    expect(placeTabBarLens).toHaveBeenCalledWith(
      screen.getByRole('navigation', { name: 'Paie' }),
      screen.getByRole('link', { name: 'Quinzaine' }),
    );
  });

  // Recette du 14/11 : at 1280 px a creator's eleven tabs ran off the page, the lit one cut in two.
  it('brings the lit tab into view when the tabs stop fitting, on any screen', async () => {
    renderNav([
      { to: '/paie/releves', label: 'Relevés' },
      { to: '/paie/quinzaine', label: 'Quinzaine' },
    ]);
    const lit = await screen.findByRole('link', { name: 'Quinzaine' });
    const nav = screen.getByRole('navigation', { name: 'Paie' });
    expect(nav.dataset['more']).toBe('none');
    Object.defineProperty(lit, 'offsetLeft', { configurable: true, value: 400 });
    Object.defineProperty(lit, 'offsetWidth', { configurable: true, value: 100 });
    Object.defineProperty(nav, 'clientWidth', { configurable: true, value: 300 });
    Object.defineProperty(nav, 'scrollWidth', { configurable: true, value: 600 });
    act(() => {
      resized([]);
    });
    // The lit tab in the middle of what shows, and the edge that now hides tabs marked.
    expect(nav.scrollLeft).toBe(300);
    expect(nav.dataset['more']).toBe('start');
    expect(screen.getByRole('button', { name: 'Onglets précédents' })).toBeDefined();
  });

  // Captures du 24/12 : at 360 px « Moi › Compte », the last tab, opened half hidden behind the end chevron.
  it('shows the lit tab whole even when the first one is what the start chevron would cut', async () => {
    renderNav([
      { to: '/paie/releves', label: 'Relevés' },
      { to: '/paie/quinzaine', label: 'Quinzaine' },
    ]);
    const lit = await screen.findByRole('link', { name: 'Quinzaine' });
    const first = screen.getByRole('link', { name: 'Relevés' });
    const nav = screen.getByRole('navigation', { name: 'Paie' });
    Object.defineProperty(first, 'offsetLeft', { configurable: true, value: 0 });
    Object.defineProperty(first, 'offsetWidth', { configurable: true, value: 70 });
    Object.defineProperty(lit, 'offsetLeft', { configurable: true, value: 260 });
    Object.defineProperty(lit, 'offsetWidth', { configurable: true, value: 60 });
    Object.defineProperty(nav, 'clientWidth', { configurable: true, value: 300 });
    Object.defineProperty(nav, 'scrollWidth', { configurable: true, value: 320 });
    act(() => {
      resized([]);
    });
    expect(nav.scrollLeft).toBe(20);
  });

  // Captures du 14/11 : a creator's tabs are views of one address (?onglet=), so the path never changes between them.
  it('brings the lit tab into view when a view of the same screen is chosen', async () => {
    const views = (lit: string): readonly SubNavItem[] => [
      { to: '/paie/quinzaine', search: { onglet: 'semaine' }, label: 'Agenda', current: lit === 'Agenda' },
      { to: '/paie/quinzaine', search: { onglet: 'compte' }, label: 'Profil', current: lit === 'Profil' },
    ];
    renderNav(views('Agenda'));
    const last = await screen.findByRole('link', { name: 'Profil' });
    const nav = screen.getByRole('navigation', { name: 'Paie' });
    Object.defineProperty(last, 'offsetLeft', { configurable: true, value: 400 });
    Object.defineProperty(last, 'offsetWidth', { configurable: true, value: 100 });
    Object.defineProperty(nav, 'clientWidth', { configurable: true, value: 300 });
    Object.defineProperty(nav, 'scrollWidth', { configurable: true, value: 600 });
    act(() => {
      setItems(views('Profil'));
    });
    expect(nav.scrollLeft).toBe(300);
  });

  // Relecture des captures (#569): the font once loaded, or a count drawn outside the list, widened a tab and the
  // glass stayed where the lit tab had been.
  it('puts its glass back under the lit tab when a tab changes width, not at its first size', async () => {
    renderNav([
      { to: '/paie/quinzaine', label: 'Quinzaine' },
      { to: '/paie/releves', label: 'Relevés' },
    ]);
    const lit = await screen.findByRole('link', { name: 'Quinzaine' });
    const other = screen.getByRole('link', { name: 'Relevés' });
    placeTabBarLens.mockClear();
    act(() => {
      resized([
        { target: lit, contentRect: { width: 90 } },
        { target: other, contentRect: { width: 70 } },
      ]);
    });
    expect(placeTabBarLens).not.toHaveBeenCalled();
    act(() => {
      resized([{ target: other, contentRect: { width: 84 } }]);
    });
    expect(placeTabBarLens).toHaveBeenCalledWith(screen.getByRole('navigation', { name: 'Paie' }), lit);
  });

  it('slides from the tab just left when a sub-tab draws the sub-nav anew', async () => {
    const items: readonly SubNavItem[] = [
      { to: '/paie/quinzaine', label: 'Quinzaine' },
      { to: '/paie/releves', label: 'Relevés' },
    ];
    const root = createRootRoute();
    // Each screen draws its own sub-nav, as Paie's do: going from one to the other mounts a new one.
    const screenOf = (path: string) =>
      createRoute({
        getParentRoute: () => root,
        path,
        component: function Screen() {
          return <SubNav items={items} label="Paie (glisse)" />;
        },
      });
    const router = createRouter({
      routeTree: root.addChildren([screenOf('/paie/quinzaine'), screenOf('/paie/releves')]),
      history: createMemoryHistory({ initialEntries: ['/paie/quinzaine'] }),
    });
    render(<RouterProvider router={router} />);
    await screen.findByRole('link', { name: 'Quinzaine' });
    placeTabBarLens.mockClear();
    await act(async () => {
      await router.navigate({ to: '/paie/releves' });
    });
    // The new sub-nav puts its underline still under the tab just left, then slides it to the new one (by its CSS
    // transition: Nuit pro passes no thumb to squash).
    const relevés = screen.getByRole('link', { name: 'Relevés' });
    const at = placeTabBarLens.mock.calls.findIndex((call) => call[1] === relevés);
    expect(at).toBeGreaterThan(0);
    expect(placeTabBarLens.mock.calls[at - 1]?.[1]).toBe(screen.getByRole('link', { name: 'Quinzaine' }));
  });
});
