// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from '@tanstack/react-router';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { AnswerPage } from './AnswerPage';

/* Invented creators and fans: no real person. */
const LEA = '0192f3a0-0000-7000-8000-0000000000c1';
const NINA = '0192f3a0-0000-7000-8000-0000000000c2';
const TOM_CONVERSATION = '0192f3a0-0000-7000-8000-0000000000d1';
const NICO_CONVERSATION = '0192f3a0-0000-7000-8000-0000000000d2';
const ago = (minutes: number): string => new Date(Date.now() - minutes * 60_000).toISOString();

const fan = (n: number, displayName: string, creatorId: string, patch: Record<string, unknown>) => ({
  fanId: `0192f3a0-0000-7000-8000-${String(n).padStart(12, '0')}`,
  creatorId,
  displayName,
  firstSeenAt: ago(30 * 24 * 60),
  lastMessageAt: ago(60),
  lastPaidAt: null,
  paidPeriod: { eurMinor: 0, usdMinor: 0 },
  paidEver: { eurMinor: 0, usdMinor: 0 },
  holder: 'agent',
  holderName: null,
  conversationId: null,
  unanswered: false,
  waitingSince: null,
  lastPurchase: null,
  hold: null,
  scripts: { played: 0, bought: 0 },
  states: [],
  ...patch,
});

const BUSY = {
  items: [
    fan(1, 'nico.r', NINA, {
      holder: 'human',
      holderName: 'Hugo',
      conversationId: NICO_CONVERSATION,
      unanswered: true,
      waitingSince: ago(22),
      hold: { by: 'member', since: ago(80), away: true },
    }),
    fan(2, 'tom_bzh', LEA, { conversationId: TOM_CONVERSATION, unanswered: true, waitingSince: ago(5) }),
  ],
  counts: { unanswered: 2, noAi: 1 },
  perCreator: [
    { creatorId: LEA, unanswered: 1, noAi: 0 },
    { creatorId: NINA, unanswered: 1, noAi: 1 },
  ],
};
const CALM = { items: [], counts: { unanswered: 0, noAi: 0 }, perCreator: BUSY.perCreator };

function serve(page: unknown): { url: string; method: string }[] {
  const calls: { url: string; method: string }[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init?: RequestInit) => {
      calls.push({ url, method: init?.method ?? 'GET' });
      if (url === '/v1/fans/waiting') return Promise.resolve(new Response(JSON.stringify(page)));
      if (url === '/v1/creators')
        return Promise.resolve(
          new Response(
            JSON.stringify({
              creators: [
                { id: LEA, displayName: 'Léa', timezone: 'Europe/Paris' },
                { id: NINA, displayName: 'Nina', timezone: 'Europe/Paris' },
              ],
            }),
          ),
        );
      if (init?.method === 'POST') return Promise.resolve(new Response(null, { status: 204 }));
      return Promise.resolve(new Response('{}', { status: 404 }));
    }),
  );
  return calls;
}

function show(): void {
  const root = createRootRoute();
  const page = createRoute({
    getParentRoute: () => root,
    path: '/suivi',
    component: () => <AnswerPage nav={null} canAddCreator />,
  });
  const creators = createRoute({ getParentRoute: () => root, path: '/creatrices' });
  const router = createRouter({
    routeTree: root.addChildren([page, creators]),
    history: createMemoryHistory({ initialEntries: ['/suivi'] }),
  });
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('« À répondre » (écran des fans, maquette du 27/11)', () => {
  it('gathers who waits across her creators, each line with her name, nobody-answers-him first', async () => {
    serve(BUSY);
    show();
    const verdict = (await screen.findByText('2 fans sans réponse.')).closest('.fa-verdict');
    expect(verdict?.className).toContain('fa-verdict--bad');
    expect(verdict?.textContent).toContain('Personne ne répond à nico.r');
    // The page is called as the menu calls it.
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('À répondre');
    const lines = await screen.findAllByRole('button', { name: /: ouvrir sa conversation$/u });
    expect(lines.map((line) => line.getAttribute('aria-label'))).toEqual([
      'nico.r : ouvrir sa conversation',
      'tom_bzh : ouvrir sa conversation',
    ]);
    await waitFor(() => {
      expect(lines[0]?.querySelector('.fa-creator')?.textContent).toBe('Nina · ');
    });
    expect(lines[1]?.querySelector('.fa-creator')?.textContent).toBe('Léa · ');
  });

  it('puts whom nobody answers above one Lyah is on who waits longer (audit du 21/12)', async () => {
    const [nico, tom] = BUSY.items;
    serve({ ...BUSY, items: [{ ...tom, waitingSince: ago(240) }, nico] });
    show();
    const lines = await screen.findAllByRole('button', { name: /: ouvrir sa conversation$/u });
    expect(lines.map((line) => line.getAttribute('aria-label'))).toEqual([
      'nico.r : ouvrir sa conversation',
      'tom_bzh : ouvrir sa conversation',
    ]);
  });

  it('cuts the agent off on the creator of the line', async () => {
    const calls = serve(BUSY);
    show();
    const tom = (await screen.findByRole('button', { name: 'tom_bzh : ouvrir sa conversation' })).closest(
      'li',
    );
    if (tom === null) throw new Error('no line');
    fireEvent.click(within(tom).getByRole('switch', { name: 'Lyah répond à tom_bzh : la couper' }));
    await waitFor(() => {
      expect(calls).toContainEqual({
        url: `/v1/conversations/${TOM_CONVERSATION}/takeover?creatorId=${LEA}`,
        method: 'POST',
      });
    });
    expect(await screen.findByText('Lyah coupée sur tom_bzh.')).toBeDefined();
  });

  it('says when nobody waits, and why the list is empty', async () => {
    serve(CALM);
    show();
    expect(await screen.findByText('Personne n’attend de réponse.')).toBeDefined();
    expect(screen.getByText(/^Lyah répond à chaque fan de tes créatrices/u)).toBeDefined();
  });
});
