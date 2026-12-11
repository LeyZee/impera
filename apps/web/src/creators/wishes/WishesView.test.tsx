// @vitest-environment jsdom
import { CreatorIdSchema, type FanWishesBoard } from '@impera/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { FanWishesSettingSection } from './FanWishesSettingSection';
import { WishesView } from './WishesView';

/* An invented creator, invented envies and invented numbers (ADR 0010, rule 8 bis): never the agency's own. */
const CREATOR = CreatorIdSchema.parse('0199f2a0-0000-7000-8000-0000000000c2');
const ON: FanWishesBoard = {
  creatorId: CREATOR,
  setting: { enabled: true, windowDays: 12, fromTier: 'payer', minFans: 2 },
  fans: 5,
  whales: 1,
  wishes: [
    {
      key: 'ba noir',
      label: 'bas noirs',
      kind: 'outfit',
      fans: 3,
      whales: 1,
      spentMinor: 42_000,
      scripts: 0,
      unserved: 3,
      coverage: 'missing',
    },
    {
      key: 'robe rouge',
      label: 'robe rouge',
      kind: 'outfit',
      fans: 2,
      whales: 0,
      spentMinor: 9_000,
      scripts: 1,
      unserved: 0,
      coverage: 'covered',
    },
  ],
  ideas: ['ba noir'],
  refused: [{ label: 'latex', fans: 2 }],
};

let board: FanWishesBoard;
let failing = false;
const writes: unknown[] = [];

beforeEach(() => {
  board = ON;
  failing = false;
  writes.length = 0;
  vi.stubGlobal(
    'fetch',
    vi.fn((_input: string, init?: RequestInit) => {
      if (init?.method === 'PUT') {
        if (failing) return Promise.resolve(new Response('{}', { status: 500 }));
        writes.push(typeof init.body === 'string' ? JSON.parse(init.body) : null);
        return Promise.resolve(new Response(JSON.stringify(writes.at(-1)), { status: 200 }));
      }
      return Promise.resolve(new Response(JSON.stringify(board), { status: 200 }));
    }),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/** The view in the app's router, at Créatrices. */
async function show(isOwner: boolean): Promise<void> {
  const root = createRootRoute();
  const page = createRoute({
    getParentRoute: () => root,
    path: '/creatrices',
    component: () => <WishesView creatorId={CREATOR} creatorName="Nora" isOwner={isOwner} />,
  });
  const router = createRouter({
    routeTree: root.addChildren([page]),
    history: createMemoryHistory({ initialEntries: ['/creatrices'] }),
  });
  await router.load();
  render(
    <QueryClientProvider client={client()}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
}

const client = () => new QueryClient({ defaultOptions: { queries: { retry: false } } });

const setting = () =>
  render(
    <QueryClientProvider client={client()}>
      <FanWishesSettingSection creatorId={CREATOR} />
    </QueryClientProvider>,
  );

describe('WishesView', () => {
  it('says in one sentence the envie no script has, then what they ask and what is set aside', async () => {
    await show(false);
    expect(await screen.findByText('3 payeurs veulent « bas noirs ». Aucun script ne l’a.')).toBeTruthy();
    expect(screen.getByText(/^3 fans dont 1 baleine · 420\s€ dépensés par eux$/u)).toBeTruthy();
    expect(screen.getByText('1 script')).toBeTruthy();
    expect(screen.getByText('latex')).toBeTruthy();
    expect(screen.queryByRole('switch')).toBeNull();
    expect(screen.getByText(/^Compté : payeurs et plus, 12 jours/u)).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Réglages' })).toBeNull();
  });

  it('says no envie reaches the owner’s number yet, never that her scripts cover them', async () => {
    board = { ...ON, ideas: [], setting: { ...ON.setting, minFans: 5 } };
    await show(false);
    expect(await screen.findByText('Aucune envie n’atteint encore 5 fans sans script.')).toBeTruthy();
    expect(screen.queryByText(/couvrent/u)).toBeNull();
  });

  it('shows no board while a number is missing', async () => {
    board = { ...ON, setting: { ...ON.setting, minFans: null } };
    await show(true);
    expect(await screen.findByText('Il manque un réglage.')).toBeTruthy();
    expect(screen.queryByText('À tourner')).toBeNull();
    expect(screen.queryByText('Ce qu’ils demandent')).toBeNull();
  });

  it('folds the owner’s setting under the envies, where they are read (audit des onglets, 10/12)', async () => {
    board = { ...ON, setting: { enabled: false, windowDays: null, fromTier: null, minFans: null } };
    await show(true);
    expect(await screen.findByText('Les envies des fans sont éteintes pour Nora.')).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Réglages' })).toBeNull();
    const fold = screen.getByText('Réglages des envies').closest('details');
    expect(fold?.open).toBe(false);
    expect(fold?.id).toBe('envies');
    expect(await screen.findByRole('switch', { hidden: true })).toBeTruthy();
  });
});

describe('FanWishesSettingSection', () => {
  it('is off by default, and only the owner turns it on with his own numbers', async () => {
    board = {
      ...ON,
      setting: { enabled: false, windowDays: null, fromTier: null, minFans: null },
      wishes: [],
      ideas: [],
      refused: [],
      fans: 0,
      whales: 0,
    };
    setting();
    fireEvent.click(await screen.findByRole('switch'));
    fireEvent.change(screen.getByLabelText('Envies notées depuis (jours)'), { target: { value: '12' } });
    fireEvent.change(screen.getByLabelText('Fans sans script pour qu’une envie soit à tourner'), {
      target: { value: '2' },
    });
    fireEvent.click(screen.getByRole('radio', { name: 'Baleines' }));
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    await waitFor(() => {
      expect(writes).toEqual([{ enabled: true, windowDays: 12, fromTier: 'whale', minFans: 2 }]);
    });
  });

  it('refuses a number that does not read', async () => {
    setting();
    fireEvent.change(await screen.findByLabelText('Envies notées depuis (jours)'), {
      target: { value: '0' },
    });
    expect(screen.getByRole('alert').textContent).toBe('Un nombre entier, à partir de 1, ou vide.');
    expect(screen.getByRole('button', { name: 'Enregistrer' }).hasAttribute('disabled')).toBe(true);
  });

  it('shows a failed save as a failure, never as a quiet line', async () => {
    failing = true;
    setting();
    fireEvent.change(await screen.findByLabelText('Envies notées depuis (jours)'), {
      target: { value: '20' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    const alert = await screen.findByText('Pas enregistré : réessaie dans un instant.');
    expect(alert.className).toContain('nv-note--danger');
  });
});
