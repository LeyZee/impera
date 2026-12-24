// @vitest-environment jsdom
import { EXAMPLE_SCRIPT_STRUCTURE } from '@impera/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { JSX } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { StructuresPage, StructuresView } from './StructuresPage';
import { stackSummary } from './model';

function serve(starters = ['exemple']): void {
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string) => {
      const body =
        url === '/v1/script-structures/starters'
          ? { starters: starters.map((key) => ({ key, body: EXAMPLE_SCRIPT_STRUCTURE })) }
          : url === '/v1/script-structures'
            ? { structures: [] }
            : { creators: [] };
      return Promise.resolve(new Response(JSON.stringify(body), { status: 200 }));
    }),
  );
}

const id = (end: string): string => `0192f3a0-0000-7000-8000-0000000000${end}`;

/** Two structures, the first in the queue of the first of two creators, all invented. */
function serveLibrary(): void {
  const structure = (end: string, name: string): unknown => ({
    id: id(`a${end}`),
    reservedCreatorId: null,
    starter: false,
    createdAt: '2026-11-03T10:00:00.000Z',
    current: {
      ...EXAMPLE_SCRIPT_STRUCTURE,
      name,
      id: id(`b${end}`),
      version: 1,
      frozen: false,
      updatedAt: '2026-11-03T10:00:00.000Z',
    },
  });
  const creators = ['Zoé', 'Ines'].map((displayName, index) => ({
    id: id(`c${String(index + 1)}`),
    displayName,
    timezone: 'Europe/Paris',
  }));
  const queue = (creatorId: string): unknown => ({
    creatorId,
    personaChecked: true,
    entries:
      creatorId === id('c1')
        ? [{ structureId: id('a1'), name: 'Douceur', moment: 'both', version: 1, blocks: [] }]
        : [],
  });
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string) => {
      const her = /creators\/([^/]+)\/script-queue$/u.exec(url)?.[1];
      const body =
        her !== undefined
          ? queue(her)
          : url === '/v1/script-structures/starters'
            ? { starters: [] }
            : url === '/v1/script-structures'
              ? { structures: [structure('1', 'Douceur'), structure('2', 'Lente')] }
              : { creators };
      return Promise.resolve(new Response(JSON.stringify(body), { status: 200 }));
    }),
  );
}

function renderPage(component: () => JSX.Element = StructuresPage): void {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const rootRoute = createRootRoute();
  const page = createRoute({ getParentRoute: () => rootRoute, path: '/', component });
  const router = createRouter({
    routeTree: rootRoute.addChildren([page]),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  });
  render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('Structures, the library', () => {
  it('counts what a tile has to shoot as the workshop does, bridges included (recette 05/11, PRO-05)', async () => {
    serve(['exemple', 'autre']);
    renderPage();
    const summary = stackSummary(EXAMPLE_SCRIPT_STRUCTURE.segments);
    expect(summary).toMatch(/ponts? ·/u);
    expect(await screen.findAllByText(new RegExp(`· ${summary}$`, 'u'))).toHaveLength(2);
  });

  it('carries both ways to begin in the empty card, none in the header (Design, 22/12)', async () => {
    serve();
    renderPage();
    expect(await screen.findByRole('button', { name: 'Structure vide' })).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Créer une structure' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Dupliquer' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Partir de la structure de départ' }));
    expect(await screen.findByDisplayValue(EXAMPLE_SCRIPT_STRUCTURE.name)).toBeDefined();
  });

  it('is a view of a creator’s sheet without a page of its own (ADR 0149 § 1), its gestures in the empty card alone', async () => {
    serve();
    renderPage(StructuresView);
    expect(await screen.findByRole('button', { name: 'Structure vide' })).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Créer une structure' })).toBeNull();
    expect(screen.queryByRole('heading', { level: 1 })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Créatrices' })).toBeNull();
  });

  it('lists the library beside what waits with each creator, without a second view (« ok maquette », 23/12)', async () => {
    serveLibrary();
    renderPage();
    const library = await screen.findByRole('region', { name: 'Bibliothèque' });
    expect(await within(library).findByText('Zoé')).toBeDefined();
    expect(within(library).getByText('Dans aucune file')).toBeDefined();
    const asked = screen.getByRole('region', { name: 'En attente chez elles' });
    expect(within(asked).getByText('1 à tourner')).toBeDefined();
    expect(within(asked).getByText('rien')).toBeDefined();
    expect(screen.queryByRole('radiogroup')).toBeNull();
    expect(screen.getAllByRole('button', { name: 'Créer une structure' })).toHaveLength(1);
  });
});
