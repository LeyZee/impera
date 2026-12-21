// @vitest-environment jsdom
import type { Me } from '@impera/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router';
import { cleanup, render, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { MyHome } from './MyHome';

/* Invented accounts (ADR 0010). What the two reads say is given; what a file waits on is tested in its own model. */
const at = vi.hoisted((): { toDos: { key: string }[]; reviews: unknown[] } => ({ toDos: [], reviews: [] }));
vi.mock('@/contractors/useFileToDos', () => ({
  useFileToDos: () => ({ toDos: at.toDos, isPending: false }),
}));
vi.mock('@/review/period/api', () => ({
  useMyPeriodReviews: () => ({ data: { reviews: at.reviews }, isPending: false }),
}));
vi.mock('@/screens/team/api', () => ({ useMembers: () => ({ data: [], isPending: false }) }));

const base = {
  id: 'u1',
  email: 'membre@example.test',
  name: 'Théo Démo',
  creatorIds: [],
  routedCreatorIds: [],
  shiftCreatorIds: [],
  preferences: { sounds: true },
  viewAs: null,
};
const chatter: Me = {
  ...base,
  role: 'operator',
  team: { role: 'chatter', status: 'active' },
  teamScope: 'self',
};
const manager: Me = {
  ...base,
  role: 'operator',
  team: { role: 'manager', status: 'active' },
  teamScope: 'agency',
};

async function opensOn(user: Me): Promise<string> {
  const root = createRootRoute();
  const router = createRouter({
    routeTree: root.addChildren([
      createRoute({ getParentRoute: () => root, path: '/moi', component: () => <MyHome user={user} /> }),
      ...['/moi/dossier', '/moi/bilan', '/moi/trophees'].map((path) =>
        createRoute({ getParentRoute: () => root, path }),
      ),
    ]),
    history: createMemoryHistory({ initialEntries: ['/moi'] }),
  });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  await waitFor(() => {
    expect(router.state.location.pathname).not.toBe('/moi');
  });
  cleanup();
  return router.state.location.pathname;
}

afterEach(() => {
  cleanup();
  at.toDos = [];
  at.reviews = [];
});

describe('where Moi opens (audit des dashboards, 21/12)', () => {
  it('is a chatter’s first tab, or Dossier while it holds back his invoices; a reminder holds nothing back', async () => {
    expect(await opensOn(chatter)).toBe('/moi/trophees');
    at.toDos = [{ key: 'reminder-id' }];
    expect(await opensOn(chatter)).toBe('/moi/trophees');
    at.toDos = [{ key: 'profile' }];
    expect(await opensOn(chatter)).toBe('/moi/dossier');
  });

  it('is a manager’s review once there is one, Dossier until then', async () => {
    expect(await opensOn(manager)).toBe('/moi/dossier');
    at.reviews = [{}];
    expect(await opensOn(manager)).toBe('/moi/bilan');
  });
});
