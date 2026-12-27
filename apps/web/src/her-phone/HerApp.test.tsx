// @vitest-environment jsdom
import type { Me } from '@impera/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createMemoryHistory, RouterProvider } from '@tanstack/react-router';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createAppRouter, type AppRouter } from '../router';

import { closeDrop, closeSheet, hush, say } from './store';

import { morningOf } from '@/her-morning/fixtures';
import { agendaOf } from '@/screens/agenda/fixtures';
import { dropOf, fileOf, requestOf } from '@/screens/content/fixtures';
import { phone } from '@/test/viewport';
import '@/test/screens';

vi.mock('@/scheduling/time', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/scheduling/time')>()),
  readerZone: () => 'Europe/Paris',
}));

/** Her app on her phone, whole: the shell, its bar and her pages, on invented answers (ADR 0010). */
const creator: Me = {
  id: 'u1',
  email: 'nora@example.test',
  name: 'Nora',
  role: 'creator',
  creatorIds: ['c1'],
  routedCreatorIds: [],
  shiftCreatorIds: [],
  team: null,
  teamScope: 'self',
  preferences: { sounds: true },
  viewAs: null,
};

const asked = requestOf({ dueOn: '2026-11-05', reason: 'La séance promise' });
const onItsWay = dropOf({ category: 'feed_shoot', state: 'ready', files: [fileOf()] });

function serve(
  content: object = { requests: [asked], drops: [onItsWay] },
  hers: object = {},
  orders: readonly object[] = [],
  morning: object | null = null,
  review: object | null = null,
): void {
  const answers: readonly (readonly [string, unknown])[] = [
    ['/v1/creator-space/content', { redone: [], ...content }],
    ['/v1/creator-space/questions', { toAnswer: [], known: [], closed: [], moments: [], served: 0, ...hers }],
    ['/v1/creator-space/custom-orders', { orders }],
    ['/v1/creator-space/stock', { asOf: '2026-11-05T11:00:00.000Z', categories: [], media: [] }],
    ['/v1/creator-space/agenda?', agendaOf({})],
    ['/v1/creator-space/morning', { morning }],
    ['/v1/creator-space/release-review', { review }],
    [
      '/v1/creator-space/trophy-case',
      {
        items: [],
        streaks: [{ kind: 'day', current: 5, best: 5, run: { milestone: null, next: 7, pause: null } }],
        level: null,
      },
    ],
  ];
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string) => {
      const answer = answers.find(([start]) => url.startsWith(start));
      return Promise.resolve(
        answer === undefined ? new Response('null', { status: 404 }) : Response.json(answer[1]),
      );
    }),
  );
}

function open(path: string): AppRouter {
  const router = createAppRouter(
    { user: creator, onSignOut: () => undefined },
    createMemoryHistory({ initialEntries: [path] }),
  );
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return router;
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-11-05T12:00:00Z'));
  vi.stubGlobal('scrollTo', vi.fn());
  vi.stubGlobal('matchMedia', vi.fn(phone));
  serve();
});

afterEach(() => {
  closeDrop();
  closeSheet();
  hush();
  cleanup();
  localStorage.clear();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const bar = (): HTMLElement => screen.getByRole('navigation', { name: 'Navigation' });

describe('her bar', () => {
  it('holds four pages and « + », which opens what the agency waits for over the page she is on', async () => {
    const router = open('/moi');
    await screen.findByRole('heading', { level: 1, name: 'Nora' });
    const names = [...bar().querySelectorAll('.nv-rail__item')].map(
      (item) => item.getAttribute('title') ?? item.getAttribute('aria-label'),
    );
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Déposer, 1 pour aujourd’hui' })).toBeTruthy();
    });
    expect(names).toHaveLength(5);
    fireEvent.click(screen.getByRole('button', { name: 'Déposer, 1 pour aujourd’hui' }));
    const sheet = await screen.findByRole('dialog', { name: 'Déposer' });
    fireEvent.click(within(sheet).getByRole('button', { name: /Séance.*aujourd’hui/iu }));
    expect(await screen.findByText('La séance promise')).toBeTruthy();
    expect(router.state.location.pathname).toBe('/moi');
  });

  it('says a word that passes, with the way back', async () => {
    open('/moi');
    await screen.findByRole('heading', { level: 1, name: 'Nora' });
    const undo = vi.fn();
    say('C’est fait', undo);
    fireEvent.click(await screen.findByRole('button', { name: 'Annuler' }));
    expect(undo).toHaveBeenCalledOnce();
    await waitFor(() => {
      expect(screen.queryByText('C’est fait')).toBeNull();
    });
  });
});

describe('Aujourd’hui', () => {
  it('holds what her team asks her in one card, which opens the questions', async () => {
    const question = {
      id: '0192f3a0-0000-7000-8000-000000000009',
      question: 'Tu as un animal ?',
      fans: 1,
      sheetSays: null,
    };
    serve(undefined, { toAnswer: [question, { ...question, id: crypto.randomUUID() }] });
    const router = open('/aujourdhui');
    const title = await screen.findByRole('heading', { name: 'Ton équipe te demande 2 choses' });
    const card = title.closest('li');
    if (card === null) throw new Error('not in the deck');
    fireEvent.click(within(card).getByRole('link', { name: 'Répondre' }));
    expect(await screen.findByRole('heading', { name: 'Tu as un animal ?' })).toBeTruthy();
    expect(router.state.location.pathname).toBe('/aujourdhui/questions');
  });
});

describe('a fan’s paid order', () => {
  const paid = {
    id: '0192f3a0-0000-7000-8000-000000000011',
    fanName: 'Tom',
    step: 'todo',
    state: 'deposit_paid',
    format: 'video',
    minutes: 3,
    details: {},
    suggestedMinor: null,
    priceMinor: null,
    depositMinor: null,
    fanSpentMinor: 0,
    answerBy: null,
    cam: null,
    deliverBy: null,
    lateTold: false,
    drop: null,
    redo: null,
    createdAt: '2026-11-05T09:00:00.000Z',
    updatedAt: '2026-11-05T09:00:00.000Z',
  };

  it('has one way back: from the order to the list, then out of the page', async () => {
    serve({ requests: [], drops: [] }, {}, [paid]);
    const router = open('/semaine');
    await act(() => router.navigate({ to: '/agenda/commandes' }));
    fireEvent.click(await screen.findByRole('button', { name: /Tom/u }));
    await screen.findByRole('button', { name: 'Déposer la vidéo' });
    expect(screen.queryByRole('button', { name: 'Retour' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Retour aux commandes' }));
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: 'Déposer la vidéo' })).toBeNull();
    });
    expect(router.state.location.href).toBe('/agenda/commandes');
    fireEvent.click(screen.getByRole('button', { name: 'Retour' }));
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/semaine');
    });
  });

  it('leads to the list too when a card or a notification opened the order', async () => {
    serve({ requests: [], drops: [] }, {}, [paid]);
    const router = open('/semaine');
    await act(() => router.navigate({ href: `/agenda/commandes?commande=${paid.id}` }));
    await screen.findByRole('button', { name: 'Déposer la vidéo' });
    fireEvent.click(screen.getByRole('button', { name: 'Retour aux commandes' }));
    expect(await screen.findByRole('button', { name: /Tom/u })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Retour' }));
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/semaine');
    });
  });

  it('is dropped over the page she is on: from the order itself, and from « + »', async () => {
    const again = {
      ...paid,
      id: '0192f3a0-0000-7000-8000-000000000012',
      fanName: 'Léo',
      redo: 'Plus de lumière',
    };
    serve({ requests: [], drops: [] }, {}, [paid, again]);
    const router = open(`/agenda/commandes?commande=${paid.id}`);
    fireEvent.click(await screen.findByRole('button', { name: 'Déposer la vidéo' }));
    expect(await screen.findByRole('dialog', { name: 'Pour Tom' })).toBeTruthy();
    expect(router.state.location.pathname).toBe('/agenda/commandes');
    act(closeDrop);
    fireEvent.click(await screen.findByRole('button', { name: 'Déposer' }));
    const list = await screen.findByRole('dialog', { name: 'Déposer' });
    const rows = await within(list).findAllByRole('button', { name: / · Vidéo/u });
    expect(rows.map((row) => row.textContent)).toEqual([
      expect.stringContaining('Léo'),
      expect.stringContaining('Tom'),
    ]);
    const [first] = rows;
    if (first === undefined) throw new Error('no order under « + »');
    fireEvent.click(first);
    const sheet = await screen.findByRole('dialog', { name: 'Pour Léo' });
    expect(within(sheet).getByText('Plus de lumière')).toBeTruthy();
  });
});

describe('Moi', () => {
  it('leads everywhere about her, and opens what she tells the agency without leaving', async () => {
    const router = open('/moi');
    expect(
      await screen.findByRole('img', { name: '5 jours, sur le chemin de la médaille des 7 jours' }),
    ).toBeTruthy();
    const links = [...document.querySelectorAll('.hp-page a')].map((link) => link.getAttribute('href'));
    expect(links).toEqual([
      '/moi/trophees',
      '/moi/trophees',
      '/contenu',
      '/moi/profil',
      '/aujourdhui/ce-que-ton-equipe-sait',
      '/moi/liens',
      '/notifications',
      '/moi/compte',
      '/aide',
    ]);
    fireEvent.click(screen.getByRole('button', { name: 'Écrire à l’agence' }));
    expect(await screen.findByRole('dialog', { name: 'Écrire à l’agence' })).toBeTruthy();
    expect(router.state.location.pathname).toBe('/moi');
  });

  it('stays lit over what her team knows of her, and « Retour » comes back to it', async () => {
    const router = open('/aujourdhui/ce-que-ton-equipe-sait');
    await screen.findByRole('heading', { level: 1, name: 'Ce que mon équipe sait de moi' });
    expect(within(bar()).getByRole('link', { name: 'Moi' }).getAttribute('aria-current')).toBe('page');
    fireEvent.click(screen.getByRole('button', { name: 'Retour' }));
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/moi');
    });
  });

  it('gives each page it opens a way back and its name, without the computer’s tabs', async () => {
    const router = open('/moi/liens');
    await screen.findByRole('heading', { level: 1, name: 'Mes liens' });
    expect(screen.queryByRole('navigation', { name: 'Moi' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Retour' }));
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/moi');
    });
  });
});

describe('Mes contenus', () => {
  it('lists what is on its way in a line each, its detail a tap away, and lights Moi', async () => {
    open('/contenu');
    await screen.findByRole('heading', { level: 1, name: 'Mes contenus' });
    const line = await screen.findByRole('button', { name: /Prêt/u });
    // What is asked of her is on « + » and in Aujourd'hui, never here a third time.
    expect(screen.queryByText('La séance promise')).toBeNull();
    fireEvent.click(line);
    expect(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Retirer' })).toBeTruthy();
    expect(bar().querySelector('[aria-current="page"]')?.getAttribute('title')).toBe('Moi');
  });

  it('shows whole a drop that waits on her', async () => {
    serve({
      requests: [],
      drops: [dropOf({ category: 'feed_shoot', state: 'blocked', blockedReason: 'Trop sombre' })],
    });
    open('/contenu');
    expect(await screen.findByText('Trop sombre')).toBeTruthy();
  });

  it('says who wrote to her after her last release on top of « Publié », never under « En route »', async () => {
    serve({ requests: [], drops: [] }, {}, [], null, { title: 'le pull gris', days: 2, wrote: 12, quiet: 4 });
    open('/contenu');
    expect(await screen.findByText('Rien en route pour l’instant.')).toBeTruthy();
    expect(screen.queryByText('12 fans')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Publié' }));
    expect(await screen.findByText('12 fans')).toBeTruthy();
    expect(screen.queryByText('Rien de publié pour l’instant.')).toBeNull();
  });

  it('says that nothing went out when there is no review either', async () => {
    serve({ requests: [], drops: [] });
    open('/contenu');
    fireEvent.click(await screen.findByRole('button', { name: 'Publié' }));
    expect(await screen.findByText('Rien de publié pour l’instant.')).toBeTruthy();
  });

  it('opens the request a notification names, once: the address forgets it', async () => {
    const router = open(`/contenu?demande=${asked.id}`);
    expect(await screen.findByText('La séance promise')).toBeTruthy();
    await waitFor(() => {
      expect(router.state.location.search).toEqual({});
    });
  });
});

describe('her pages', () => {
  it.each([
    ['/aujourdhui', /^(Bonjour|Bonsoir)/u],
    ['/semaine', 'Ta semaine'],
    ['/chiffres', 'Tes gains'],
    ['/contenu/coffre', 'Mes contenus'],
    ['/aide/installer', 'Mettre Impera sur mon téléphone'],
  ])('%s has one title', async (path, name) => {
    open(path);
    await screen.findByRole('heading', { level: 1, name });
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
  });

  it('shows « Pour toi » one card at a time, with one lit button on the page', async () => {
    open('/aujourdhui');
    expect(await screen.findByRole('heading', { level: 2, name: 'Pour toi' })).toBeTruthy();
    expect(await screen.findByRole('button', { name: 'Déposer' })).toBeTruthy();
    expect(document.querySelectorAll('.nv-btn--neon')).toHaveLength(1);
  });

  it('opens on yesterday, above what waits on her, which keeps the one lit button', async () => {
    serve(undefined, {}, [], morningOf());
    open('/aujourdhui');
    const morning = await screen.findByRole('region', { name: /^Hier, mardi 22/u });
    const deck = await screen.findByRole('region', { name: 'Pour toi' });
    expect(morning.compareDocumentPosition(deck) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(morning).getByRole('button', { name: 'C’est vu' })).toBeTruthy();
    expect(document.querySelectorAll('.nv-btn--neon')).toHaveLength(1);
  });

  it('offers the install under what waits on her, never above', async () => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('iPhone');
    // In the browser, not the installed app.
    vi.stubGlobal('matchMedia', (query: string) => ({
      ...phone(query),
      matches: query.includes('max-width'),
    }));
    open('/aujourdhui');
    const deck = await screen.findByRole('region', { name: 'Pour toi' });
    const install = await screen.findByRole('complementary', { name: 'Installer Impera' });
    expect(deck.compareDocumentPosition(install) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});
