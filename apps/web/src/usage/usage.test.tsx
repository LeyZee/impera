// @vitest-environment jsdom
import type { Me, ScreenUsage } from '@impera/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from '@tanstack/react-router';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { StrictMode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ScreenUsagePanel } from './ScreenUsagePanel';
import { useCountScreens } from './useCountScreens';

const owner: Me = {
  id: 'u1',
  email: 'proprio@example.test',
  name: 'Nora',
  creatorIds: [],
  routedCreatorIds: [],
  shiftCreatorIds: [],
  preferences: { sounds: true },
  viewAs: null,
  role: 'owner',
  team: null,
  teamScope: 'owner',
};
const MEMBER = '01a1b1e4-e32c-710b-9f7b-bf6216754750';

let usage: ScreenUsage;
let sent: { method: string; url: string; body: unknown }[];

beforeEach(() => {
  vi.stubGlobal('scrollTo', vi.fn());
  usage = {
    enabled: true,
    today: '2026-12-24',
    since: '2026-12-22',
    screens: [{ screen: '/', opens: 4 }],
  };
  sent = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init?: RequestInit) => {
      const method = init?.method ?? 'GET';
      if (method === 'GET') return Promise.resolve(Response.json(usage));
      sent.push({ method, url, body: typeof init?.body === 'string' ? JSON.parse(init.body) : null });
      return Promise.resolve(new Response(null, { status: 204 }));
    }),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function open(user: Me, path: string) {
  const root = createRootRoute({
    component: function Root() {
      useCountScreens(user);
      return <Outlet />;
    },
  });
  const page = (at: string) =>
    createRoute({ getParentRoute: () => root, path: at, component: () => <p>écran {at}</p> });
  const router = createRouter({
    routeTree: root.addChildren(
      ['/', '/lyah/cout', '/moi/compte', '/equipe/membres/$memberId/dossier'].map(page),
    ),
    history: createMemoryHistory({ initialEntries: [path] }),
  });
  render(
    <StrictMode>
      <QueryClientProvider client={new QueryClient()}>
        <RouterProvider router={router} />
      </QueryClientProvider>
    </StrictMode>,
  );
  return (to: string) =>
    act(async () => {
      router.history.push(to);
      await router.load();
    });
}
const screensSent = () => sent.map(({ body }) => body);

describe('useCountScreens (ADR 0200)', () => {
  it('sends the pattern of each screen once, never the address, its id or its filters', async () => {
    const go = open(owner, '/?creatrice=1');
    await waitFor(() => {
      expect(screensSent()).toEqual([{ screen: '/' }]);
    });
    await go('/?creatrice=2');
    await go(`/equipe/membres/${MEMBER}/dossier`);
    await go('/moi/compte');
    await go('/');
    expect(screensSent()).toEqual([
      { screen: '/' },
      { screen: '/equipe/membres/$memberId/dossier' },
      { screen: '/' },
    ]);
    expect(sent.every(({ url }) => url === '/v1/screen-usage/opens')).toBe(true);
  });

  it('sends nothing once turned off, nor for anyone else, nor in a view', async () => {
    usage = { ...usage, enabled: false };
    const go = open(owner, '/');
    await go('/lyah/cout');
    expect(fetch).toHaveBeenCalledTimes(1);
    cleanup();
    vi.mocked(fetch).mockClear();
    const chatter: Me = {
      ...owner,
      role: 'operator',
      team: { role: 'chatter', status: 'active' },
      teamScope: 'self',
    };
    const goAsChatter = open(chatter, '/');
    await goAsChatter('/lyah/cout');
    expect(fetch).not.toHaveBeenCalled();
    expect(sent).toEqual([]);
  });

  it('holds nothing back when the server fails', async () => {
    vi.mocked(fetch).mockRejectedValue(new Error('offline'));
    const go = open(owner, '/');
    await go('/lyah/cout');
    expect(screen.getByText('écran /lyah/cout')).toBeDefined();
  });
});

describe('« Les écrans que tu ouvres »', () => {
  const panel = () =>
    render(
      <QueryClientProvider client={new QueryClient()}>
        <ScreenUsagePanel />
      </QueryClientProvider>,
    );

  it('says what is counted, how many days are left, and the screens never opened', async () => {
    panel();
    expect(
      await screen.findByText(/1 écran ouvert sur \d+ depuis le 22 décembre\. Encore 12 jours/u),
    ).toBeDefined();
    expect(screen.getByText(/ni l’heure, ni la durée/u)).toBeDefined();
    expect(screen.getByText('Coût · Lyah')).toBeDefined();
    expect(screen.getByText('4 fois')).toBeDefined();
  });

  it('turns the counting off, and erases only after a second gesture', async () => {
    panel();
    fireEvent.click(await screen.findByRole('button', { name: 'Effacer ce qui a été compté' }));
    expect(sent).toEqual([]);
    fireEvent.click(screen.getByRole('button', { name: 'Effacer' }));
    await waitFor(() => {
      expect(sent).toEqual([{ method: 'DELETE', url: '/v1/screen-usage', body: null }]);
    });
    fireEvent.click(screen.getByRole('switch', { name: 'Compter les écrans que j’ouvre' }));
    await waitFor(() => {
      expect(sent.at(-1)).toEqual({
        method: 'PUT',
        url: '/v1/screen-usage/settings',
        body: { enabled: false },
      });
    });
  });
});
