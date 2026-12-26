// @vitest-environment jsdom
import { CreatorIdSchema } from '@impera/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from '@tanstack/react-router';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ComponentProps } from 'react';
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
  touched: false,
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
  counts: { unanswered: 2, noAi: 1, touched: 0 },
  perCreator: [
    { creatorId: LEA, unanswered: 1, noAi: 0, touched: 0 },
    { creatorId: NINA, unanswered: 1, noAi: 1, touched: 0 },
  ],
};
/** His conversation, Lyah on it. */
const TOM_DETAIL = {
  id: TOM_CONVERSATION,
  fanId: '0192f3a0-0000-7000-8000-000000000002',
  fanDisplayName: 'tom_bzh',
  state: 'drafting',
  mode: 'auto',
  lastInboundAt: ago(5),
  lastOutboundAt: null,
  unreadCount: 0,
  updatedAt: ago(5),
  desire: null,
  heldBy: null,
  careSince: null,
  openDrafts: [],
  failedDraft: null,
};
const CALM = { items: [], counts: { unanswered: 0, noAi: 0, touched: 0 }, perCreator: BUSY.perCreator };

function serve(
  page: unknown,
  /** Her stop, and his conversation in place of `TOM_DETAIL`. */
  { stopped = false, detail = TOM_DETAIL }: { stopped?: boolean; detail?: unknown } = {},
): { url: string; method: string }[] {
  const calls: { url: string; method: string }[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init?: RequestInit) => {
      calls.push({ url, method: init?.method ?? 'GET' });
      if (url.startsWith('/v1/conversations/stop?'))
        return Promise.resolve(new Response(JSON.stringify({ stopped })));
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
      if (url.startsWith(`/v1/conversations/${TOM_CONVERSATION}?`))
        return Promise.resolve(new Response(JSON.stringify(detail)));
      if (/\/(?:messages|events)\?/u.test(url))
        return Promise.resolve(new Response(JSON.stringify({ items: [], nextCursor: null })));
      if (init?.method === 'POST') return Promise.resolve(new Response(null, { status: 204 }));
      return Promise.resolve(new Response('{}', { status: 404 }));
    }),
  );
  return calls;
}

function show(props: Partial<ComponentProps<typeof AnswerPage>> = {}): void {
  const root = createRootRoute();
  const page = createRoute({
    getParentRoute: () => root,
    path: '/suivi',
    component: () => <AnswerPage nav={null} canAddCreator {...props} />,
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
  /** The fans listed, in order: his name, then whose fan he is, said to a screen reader only. */
  const listed = async (): Promise<(string | null | undefined)[]> => {
    await screen.findByRole('region', { name: 'Personne ne répond' });
    return [...document.querySelectorAll('.ws-fan')].map(
      (line) => line.querySelector('.ws-fan__name')?.textContent,
    );
  };

  it('gathers who waits across her creators, each line with her name, nobody-answers-him first', async () => {
    serve(BUSY);
    show();
    expect(await screen.findByRole('status')).toBeDefined();
    await waitFor(() => {
      expect(screen.getByRole('status').textContent).toBe('2 fans attendent');
    });
    // The page is called as the menu calls it.
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('À répondre');
    expect(await listed()).toEqual(['nico.r, chez Nina', 'tom_bzh, chez Léa']);
    // Each under the hand that takes care of him.
    for (const name of ['Personne ne répond', 'Lyah s’en occupe'])
      expect(within(screen.getByRole('region', { name })).getAllByRole('listitem')).toHaveLength(1);
  });

  it('puts whom nobody answers above one Lyah is on who waits longer (audit du 21/12)', async () => {
    const [nico, tom] = BUSY.items;
    serve({ ...BUSY, items: [{ ...tom, waitingSince: ago(240) }, nico] });
    show();
    expect(await listed()).toEqual(['nico.r, chez Nina', 'tom_bzh, chez Léa']);
  });

  it('keeps five of a long group, the others behind one line', async () => {
    const many = Array.from({ length: 8 }, (_, n) =>
      fan(n + 10, `fan_${String(n)}`, LEA, {
        unanswered: true,
        waitingSince: ago(60 - n),
        conversationId: `0192f3a0-0000-7000-8000-0000000000e${String(n)}`,
      }),
    );
    serve({ ...BUSY, items: many, counts: { unanswered: 8, noAi: 0, touched: 0 } });
    show();
    const group = await screen.findByRole('region', { name: 'Lyah s’en occupe' });
    expect(within(group).getAllByRole('listitem')).toHaveLength(5);
    fireEvent.click(within(group).getByRole('button', { name: /Voir les 3 autres/u }));
    expect(within(group).getAllByRole('listitem')).toHaveLength(8);
  });

  it('takes the hand from his conversation, on the creator of the line', async () => {
    const calls = serve(BUSY);
    show();
    fireEvent.click(await screen.findByRole('button', { name: /^tom_bzh/u }));
    fireEvent.click(await screen.findByRole('button', { name: 'Reprendre la main' }));
    await waitFor(() => {
      expect(calls).toContainEqual({
        url: `/v1/conversations/${TOM_CONVERSATION}/takeover?creatorId=${LEA}`,
        method: 'POST',
      });
    });
  });

  it('says her stop above the list and offers no draft while it holds (recette du 25/12)', async () => {
    const draft = {
      id: '0192f3a0-0000-7000-8000-0000000000f1',
      status: 'pending',
      bubbles: ['Coucou toi'],
      finalBubbles: null,
      createdAt: ago(4),
    };
    serve(BUSY, {
      stopped: true,
      detail: { ...TOM_DETAIL, state: 'awaiting_approval', mode: 'copilot', openDrafts: [draft] },
    });
    show({ liftsStop: true });
    fireEvent.click(await screen.findByRole('button', { name: /^tom_bzh/u }));
    expect(await screen.findByText('Coucou toi')).toBeDefined();
    expect(await screen.findByText(/L’arrêt d’urgence est actif pour Léa, Nina\./u)).toBeDefined();
    expect(await screen.findByText(/ce brouillon attend qu’il soit levé/u)).toBeDefined();
    expect(screen.queryByRole('button', { name: /Copier|Envoyer|Retoucher|Refuser/u })).toBeNull();
  });

  it('says when nobody waits, with where to go next', async () => {
    serve(CALM);
    show();
    expect(await screen.findByText('Tous les fans ont leur réponse.')).toBeDefined();
    expect(screen.getByRole('link', { name: 'Voir les conversations' }).getAttribute('href')).toBe(
      '/suivi/conversations',
    );
  });

  describe('who touched a ready-made phrase (« ok maquette », 24/12)', () => {
    const [nico, tom] = BUSY.items;
    const pia = fan(3, 'pia_test', LEA, {
      conversationId: '0192f3a0-0000-7000-8000-0000000000d3',
      unanswered: true,
      waitingSince: ago(14 * 60),
      touched: true,
    });
    const WITH = {
      items: [pia, nico, tom],
      counts: { unanswered: 3, noAi: 1, touched: 1 },
      perCreator: [
        { creatorId: LEA, unanswered: 2, noAi: 0, touched: 1 },
        { creatorId: NINA, unanswered: 1, noAi: 1, touched: 0 },
      ],
    };

    it('counts them with whom nobody answers, and shows them alone at a touch', async () => {
      serve(WITH);
      show();
      expect(await listed()).toEqual(['nico.r, chez Nina', 'pia_test, chez Léa', 'tom_bzh, chez Léa']);
      const group = screen.getByRole('region', { name: 'Personne ne répond' });
      expect(within(group).getAllByText('Phrase touchée')).toHaveLength(1);
      fireEvent.click(screen.getByRole('radio', { name: 'Phrase touchée 1' }));
      expect(await listed()).toEqual(['pia_test, chez Léa']);
      expect(screen.getByRole('status').textContent).toBe('1 fan attend');
      // Said once by the choice above: not again on each line.
      expect(screen.queryByText('Phrase touchée')).toBeNull();
      fireEvent.click(screen.getByRole('radio', { name: 'Tous 3' }));
      expect(await listed()).toHaveLength(3);
    });

    it('opens on hers alone from her page, and gives everyone back', async () => {
      serve(WITH);
      const seen: unknown[] = [];
      show({
        view: { creatorId: CreatorIdSchema.parse(LEA), touched: false },
        onView: (view) => {
          seen.push(view);
        },
      });
      expect(await listed()).toEqual(['pia_test, chez Léa', 'tom_bzh, chez Léa']);
      expect(screen.getByRole('radio', { name: 'Tous 2' })).toBeDefined();
      fireEvent.click(screen.getByRole('button', { name: 'Chez Léa : voir toutes les créatrices' }));
      expect(seen).toEqual([{ creatorId: null, touched: false }]);
    });

    it('offers no filter when nobody touched one, and says so once the last is answered', async () => {
      serve(BUSY);
      show();
      await listed();
      expect(screen.queryByRole('radiogroup', { name: 'Qui montrer' })).toBeNull();
      cleanup();
      show({ view: { creatorId: null, touched: true } });
      expect(await screen.findByText('Tous ceux qui ont touché une phrase ont leur réponse.')).toBeDefined();
      expect(screen.getByRole('radio', { name: 'Tous 2' })).toBeDefined();
    });
  });
});
