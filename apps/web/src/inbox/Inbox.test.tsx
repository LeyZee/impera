// @vitest-environment jsdom
/*
 * « À toi » (ADR 0188): a line put aside with « Plus tard » is kept by the server and leaves the list; the line opens
 * in place. Invented data only.
 */
import { PutInboxSnoozeBodySchema } from '@impera/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, expect, it, vi } from 'vitest';

import { OWNER } from '@/test/pay';

vi.mock('@tanstack/react-router', () => ({
  Link: ({ children }: { children: ReactNode }) => <a>{children}</a>,
  useNavigate: () => () => undefined,
  useRouteContext: () => ({ user: OWNER }),
}));

const { Inbox } = await import('./Inbox');
const todoCard = await import('@/screens/dashboard/TodoCard');

const MESSAGE = {
  id: '00000000-0000-4000-8000-0000000000e1',
  creatorId: '00000000-0000-4000-8000-0000000000a1',
  creatorName: 'Créatrice démo',
  kind: 'question',
  body: 'Message de démo',
  createdAt: '2031-03-04T08:00:00.000Z',
  answer: null,
  answeredAt: null,
};

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** Fans waiting for a person (`GET /v1/dashboard/todos`), none grave: one line sums them up. */
const fanTodo = (n: number) => ({
  id: `todo-${String(n)}`,
  tone: 'warn',
  kind: 'unanswered',
  title: `Fan ${String(n)}`,
  why: 'Sans réponse depuis plus de 30 minutes.',
  at: '2031-03-04T08:00:00.000Z',
  waitingMinutes: 40 + n,
  conversationId: `00000000-0000-4000-8000-00000000010${String(n)}`,
  fanId: `00000000-0000-4000-8000-00000000020${String(n)}`,
  creatorId: '00000000-0000-4000-8000-0000000000a1',
  creatorName: 'Créatrice démo',
});

function serve() {
  const json = (body: unknown): Response =>
    new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
  // The server's own « Plus tard »: what a PUT keeps, the next read returns.
  const aside: { key: string; until: string }[] = [];
  const fetchMock = vi.fn((url: string, init?: RequestInit) => {
    if (url === '/v1/creator-messages/waiting') return Promise.resolve(json({ messages: [MESSAGE] }));
    if (url === '/v1/inbox/snoozes') return Promise.resolve(json({ snoozes: aside }));
    if (url === '/v1/dashboard/todos')
      return Promise.resolve(json({ items: [fanTodo(1), fanTodo(2)], creators: [], aiOutage: null }));
    if (url.startsWith('/v1/inbox/snoozes/') && init?.method === 'PUT' && typeof init.body === 'string') {
      const snooze = {
        key: decodeURIComponent(url.slice('/v1/inbox/snoozes/'.length)),
        until: PutInboxSnoozeBodySchema.parse(JSON.parse(init.body)).until,
      };
      aside.push(snooze);
      return Promise.resolve(json(snooze));
    }
    if (url.startsWith('/v1/inbox/snoozes/') && init?.method === 'DELETE') {
      const key = decodeURIComponent(url.slice('/v1/inbox/snoozes/'.length));
      aside.splice(0, aside.length, ...aside.filter((one) => one.key !== key));
      return Promise.resolve(new Response(null, { status: 204 }));
    }
    return Promise.resolve(new Response('{}', { status: 500 }));
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

function show(opensTracking = false, led: 'fans' | 'other' | null = null): void {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <Inbox
        forOwner={false}
        reviewsReports
        opensTracking={opensTracking}
        creators={[]}
        quiet={false}
        led={led}
      />
    </QueryClientProvider>,
  );
}

it('opens what her creators wrote in place, under its line', async () => {
  serve();
  show();
  expect(await screen.findByText('Une créatrice t’a écrit')).toBeTruthy();
  // Its level is a word beside the title, never a colour alone.
  expect(within(screen.getByRole('region', { name: 'À toi' })).getByText('Avant ce soir')).toBeTruthy();
  expect(screen.queryByText('Message de démo')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Lire' }));
  expect(await screen.findByText('Message de démo')).toBeTruthy();
});

it('puts a line aside with « Plus tard », kept by the server, and it leaves the list', async () => {
  const fetchMock = serve();
  show();
  await screen.findByText('Une créatrice t’a écrit');
  fireEvent.click(screen.getByRole('button', { name: 'Plus tard' }));
  fireEvent.click(screen.getByRole('button', { name: 'Demain 8 h' }));
  await vi.waitFor(() => {
    expect(screen.queryByText('Une créatrice t’a écrit')).toBeNull();
  });
  const put = fetchMock.mock.calls.find(([, init]) => init?.method === 'PUT');
  expect(put?.[0]).toBe('/v1/inbox/snoozes/creator-messages');
});

it('keeps the foot alone once the last line is aside, and brings it back (Design, 11/12)', async () => {
  serve();
  show();
  await screen.findByText('Une créatrice t’a écrit');
  fireEvent.click(screen.getByRole('button', { name: 'Plus tard' }));
  fireEvent.click(screen.getByRole('button', { name: 'Demain 8 h' }));
  expect(await screen.findByText(/1 mise de côté/u)).toBeTruthy();
  expect(screen.queryByText('Une créatrice t’a écrit')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Les remettre' }));
  expect(await screen.findByText('Une créatrice t’a écrit')).toBeTruthy();
  expect(screen.queryByText(/mise de côté/u)).toBeNull();
});

it('leads with the fans to answer, one button, the rest folded with its count (« ok maquette », 23/12)', async () => {
  serve();
  show(true);
  expect(await screen.findByText('Réponds à 2 fans')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Ouvrir les messages' })).toBeTruthy();
  const fold = await screen.findByRole('button', { name: 'Une autre, avant ce soir' });
  expect(screen.queryByText('Une créatrice t’a écrit')).toBeNull();
  fireEvent.click(fold);
  expect(screen.getByText('Une créatrice t’a écrit')).toBeTruthy();
});

it('leaves the lead to the morning’s point: no second big button, its fans not said twice (Charles, 23/12)', async () => {
  serve();
  show(true, 'fans');
  expect(await screen.findByRole('button', { name: '1 chose à voir, avant ce soir' })).toBeTruthy();
  expect(screen.queryByText('Réponds à 2 fans')).toBeNull();
  expect(document.querySelector('.nv-btn--neon')).toBeNull();
  cleanup();
  // The point asks for something else, or for one creator’s fans only: the fans stay in sight, as a line.
  show(true, 'other');
  expect(await screen.findByText('Réponds à 2 fans')).toBeTruthy();
  expect(document.querySelector('.nv-btn--neon')).toBeNull();
});

it('folds all but the first thing to do, the paperwork last under its name, in one tap', async () => {
  vi.spyOn(todoCard, 'useTodoLines').mockReturnValue({
    items: ['reports-gaps', 'late-1', 'copy-a', 'vat', 'share'].map((key) => ({
      key,
      tone: 'warn' as const,
      title: `Ligne ${key}`,
      detail: [],
      to: null,
      where: '',
      members: [],
      more: false,
    })),
    written: [],
  });
  serve();
  show();
  expect(await screen.findByText('Ligne reports-gaps')).toBeTruthy();
  expect(screen.queryByText('Ligne late-1')).toBeNull();
  expect(screen.queryByText('Administratif')).toBeNull();
  const fold = screen.getByRole('button', { name: '4 autres, dont 4 avant ce soir' });
  expect(fold.getAttribute('aria-expanded')).toBe('false');
  fireEvent.click(fold);
  expect(screen.getByRole('button', { name: 'Replier' }).getAttribute('aria-expanded')).toBe('true');
  const paperwork = screen.getByRole('heading', { name: 'Administratif' });
  const after = (text: string): number =>
    paperwork.compareDocumentPosition(screen.getByText(text)) & Node.DOCUMENT_POSITION_FOLLOWING;
  expect(after('Ligne copy-a')).toBe(0);
  expect(after('Ligne vat')).toBeTruthy();
});

it('says nobody waits only once the queue of fans is read', async () => {
  vi.spyOn(todoCard, 'useTodoLines').mockReturnValue({ items: [], written: [] });
  const fetchMock = serve();
  show(true);
  expect(await screen.findByText('Réponds à 2 fans')).toBeTruthy();
  cleanup();
  fetchMock.mockImplementation(() => Promise.resolve(new Response('{}', { status: 500 })));
  show(true);
  expect(await screen.findByText('Impossible de lire qui t’attend')).toBeTruthy();
  expect(screen.queryByText('Aucun fan ne t’attend')).toBeNull();
});

const NOBODY: Record<string, unknown> = {
  '/v1/dashboard/todos': { items: [], creators: [], aiOutage: null },
  '/v1/fans/waiting': { items: [], counts: { unanswered: 0, noAi: 0, touched: 0 }, perCreator: [] },
  '/v1/dashboard/creators': { creators: [] },
};
const answerOf = (url: string): Response =>
  new Response(JSON.stringify(NOBODY[url] ?? {}), { status: url in NOBODY ? 200 : 500 });

it('says nobody waits once « À traiter », Messages and the modes are read', async () => {
  vi.spyOn(todoCard, 'useTodoLines').mockReturnValue({ items: [], written: [] });
  serve().mockImplementation((url: string) => Promise.resolve(answerOf(url)));
  show(true);
  expect(await screen.findByText('Aucun fan ne t’attend')).toBeTruthy();
});

it('never says nobody waits over the fans of a creator on Arrêt', async () => {
  vi.spyOn(todoCard, 'useTodoLines').mockReturnValue({ items: [], written: [] });
  const waiting = { items: [], counts: { unanswered: 2, noAi: 0, touched: 0 }, perCreator: [] };
  const fetchMock = serve();
  fetchMock.mockImplementation((url: string) =>
    Promise.resolve(url === '/v1/fans/waiting' ? new Response(JSON.stringify(waiting)) : answerOf(url)),
  );
  show(true);
  await vi.waitFor(() => {
    expect(fetchMock.mock.calls.some(([url]) => url === '/v1/dashboard/creators')).toBe(true);
  });
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(screen.queryByText('Aucun fan ne t’attend')).toBeNull();
  expect(screen.queryByText('Impossible de lire qui t’attend')).toBeNull();
});

it.each(['/v1/fans/waiting', '/v1/dashboard/creators'])(
  'never says nobody waits while %s loads, nor once it failed (Design, 24/12)',
  async (late) => {
    vi.spyOn(todoCard, 'useTodoLines').mockReturnValue({ items: [], written: [] });
    const held: ((response: Response) => void)[] = [];
    let refused = false;
    const refusal = (): Response => new Response('{}', { status: 403 });
    serve().mockImplementation((url: string) => {
      if (url !== late) return Promise.resolve(answerOf(url));
      return refused ? Promise.resolve(refusal()) : new Promise((resolve) => held.push(resolve));
    });
    show(true);
    // The two other reads are in: nothing is said yet.
    await vi.waitFor(() => {
      expect(held).toHaveLength(1);
    });
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(screen.queryByText('Aucun fan ne t’attend')).toBeNull();
    refused = true;
    held.forEach((answer) => {
      answer(refusal());
    });
    const words = 'Impossible de lire qui t’attend';
    expect(await screen.findByText(words, undefined, { timeout: 4000 })).toBeTruthy();
    expect(screen.queryByText('Aucun fan ne t’attend')).toBeNull();
  },
);
