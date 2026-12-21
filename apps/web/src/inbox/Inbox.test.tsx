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

vi.mock('@tanstack/react-router', () => ({
  Link: ({ children }: { children: ReactNode }) => <a>{children}</a>,
  useNavigate: () => () => undefined,
  useRouteContext: () => ({ user: null }),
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

function show(opensTracking = false): void {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <Inbox forOwner={false} reviewsReports opensTracking={opensTracking} creators={[]} quiet={false} />
    </QueryClientProvider>,
  );
}

it('opens what her creators wrote in place, under its line', async () => {
  serve();
  show();
  const line = await screen.findByRole('button', { name: /Une créatrice t’a écrit/u });
  // Its level is a word on the line, never a colour alone.
  expect(within(line).getByText('Aujourd’hui')).toBeTruthy();
  expect(screen.queryByText('Message de démo')).toBeNull();
  fireEvent.click(line);
  expect(await screen.findByText('Message de démo')).toBeTruthy();
});

it('puts a line aside with « Plus tard », kept by the server, and it leaves the list', async () => {
  const fetchMock = serve();
  show();
  await screen.findByRole('button', { name: /Une créatrice t’a écrit/u });
  fireEvent.click(screen.getByRole('button', { name: 'Plus tard' }));
  fireEvent.click(screen.getByRole('button', { name: 'Demain 8 h' }));
  await vi.waitFor(() => {
    expect(screen.queryByRole('button', { name: /Une créatrice t’a écrit/u })).toBeNull();
  });
  const put = fetchMock.mock.calls.find(([, init]) => init?.method === 'PUT');
  expect(put?.[0]).toBe('/v1/inbox/snoozes/creator-messages');
});

it('keeps the foot alone once the last line is aside, and brings it back (Design, 11/12)', async () => {
  serve();
  show();
  await screen.findByRole('button', { name: /Une créatrice t’a écrit/u });
  fireEvent.click(screen.getByRole('button', { name: 'Plus tard' }));
  fireEvent.click(screen.getByRole('button', { name: 'Demain 8 h' }));
  expect(await screen.findByText(/1 mise de côté/u)).toBeTruthy();
  expect(screen.queryByRole('button', { name: /Une créatrice t’a écrit/u })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Les remettre' }));
  expect(await screen.findByRole('button', { name: /Une créatrice t’a écrit/u })).toBeTruthy();
  expect(screen.queryByText(/mise de côté/u)).toBeNull();
});

it('names the fans nobody answers in the words of Messages, never « t’attendent » (recette finale 12/12, RF-02)', async () => {
  serve();
  show(true);
  expect(
    await screen.findByRole('button', { name: /2 fans sans personne pour leur répondre/u }),
  ).toBeTruthy();
  expect(screen.queryByText(/t’attendent/u)).toBeNull();
});

it('folds the paperwork apart: closed at first, its count said, open in one tap (avis d’agence, 21/12)', async () => {
  vi.spyOn(todoCard, 'useTodoLines').mockReturnValue({
    items: ['reports-gaps', 'late-1', 'copy-a', 'late-2', 'copy-b', 'vat', 'share'].map((key) => ({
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
  expect(await screen.findByText('Ligne copy-a')).toBeTruthy();
  expect(screen.queryByText('Ligne late-2')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: /Voir les 2 autres/u }));
  expect(screen.getByText('Ligne late-2')).toBeTruthy();
  const paperwork = screen.getByText('Administratif').closest('details');
  expect(paperwork?.open).toBe(false);
  expect(paperwork?.querySelector('summary')?.textContent).toBe('Administratif2');
  expect(paperwork?.querySelector('summary [aria-label="Avant ce soir"]')).toBeTruthy();
  fireEvent.click(screen.getByText('Administratif'));
  expect(paperwork?.open).toBe(true);
});
