// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { PendingReviewPanel } from './PendingReviewPanel';

import { HOLD_MS, HoldProvider } from '@/reports/Hold';

/* Invented people, words and amounts only (ADR 0010). */
const id = (n: number): string => `0192f3a0-0000-7000-8000-${String(n).padStart(12, '0')}`;
const NORA = id(1);
const NOW = new Date('2026-12-23T20:00:00Z');

const remark = (n: number, patch: Record<string, unknown> = {}): Record<string, unknown> => ({
  remarkId: id(100 + n),
  memberId: id(51),
  memberName: 'Théo',
  shiftId: id(80),
  conversationId: id(70 + n),
  fanName: `fan_${String(n)}`,
  kind: 'fault',
  faultCode: 'fault.offer_after_unopened',
  fault: {
    level: 'standard',
    label: `Faute inventée ${String(n)}`,
    fanFeeling: 'Ressenti inventé',
    alternative: ['Autre façon inventée'],
  },
  occurredAt: `2026-12-21T1${String(9 - n)}:00:00.000Z`,
  earned: null,
  excerpt: [
    {
      messageId: id(200 + n),
      from: 'chatter',
      text: `Message inventé ${String(n)}`,
      at: '2026-12-21T15:12:00.000Z',
      price: { minor: 700, currency: 'EUR' },
      paid: false,
    },
  ],
  ...patch,
});

let queue: Record<string, unknown>[];
let decision: { status: number };
const writes: { method: string; url: string; body: unknown }[] = [];

function show(): void {
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init?: RequestInit) => {
      if (init?.method !== undefined) {
        const body: unknown = typeof init.body === 'string' ? JSON.parse(init.body) : null;
        writes.push({ method: init.method, url, body });
        const status = init.method === 'PUT' ? 204 : decision.status;
        if (init.method === 'PUT')
          queue = queue.map((one) => (one['fault'] === null ? { ...one, fault: body } : one));
        else if (status === 204) queue = queue.filter((one) => !url.includes(String(one['remarkId'])));
        return Promise.resolve(new Response(null, { status }));
      }
      if (url === '/v1/creators')
        return Promise.resolve(
          Response.json({ creators: [{ id: NORA, displayName: 'Nora', timezone: 'Europe/Paris' }] }),
        );
      return Promise.resolve(Response.json({ remarks: queue }));
    }),
  );
  const root = createRootRoute();
  const page = createRoute({
    getParentRoute: () => root,
    path: '/',
    component: () => (
      <HoldProvider>
        <PendingReviewPanel zone="Europe/Paris" now={NOW} />
      </HoldProvider>
    ),
  });
  const router = createRouter({
    routeTree: root.addChildren([page]),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  });
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
}

const pass = (ms: number): Promise<void> =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
const press = (name: string): void => {
  fireEvent.click(screen.getByRole('button', { name }));
};

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  writes.length = 0;
  decision = { status: 204 };
  queue = [remark(1), remark(2)];
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('« Avant de l’envoyer » (ADR 0170 §§ 49 to 52)', () => {
  it('shows one point with its fan and its words, and sends it after five seconds', async () => {
    show();
    expect(await screen.findByRole('heading', { name: 'Faute inventée 1' })).toBeTruthy();
    expect(screen.getByText('fan_1, chez Nora')).toBeTruthy();
    expect(screen.getByText('1 sur 2')).toBeTruthy();
    expect(screen.getByText('Expliquée la première fois, comptée ensuite')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Voir la conversation' }).getAttribute('href')).toContain(id(71));

    press('Envoyer');
    expect(await screen.findByRole('heading', { name: 'Faute inventée 2' })).toBeTruthy();
    expect(screen.getByText('2 sur 2')).toBeTruthy();
    expect(writes).toEqual([]);
    await pass(HOLD_MS);
    await waitFor(() => {
      expect(writes).toEqual([
        {
          method: 'POST',
          url: `/v1/team/review/pending/${id(101)}/decision`,
          body: { creatorId: NORA, decision: 'sent' },
        },
      ]);
    });
    expect(screen.getByText('2 sur 2')).toBeTruthy();
  });

  it('takes a decision back, and nothing leaves', async () => {
    show();
    await screen.findByRole('heading', { name: 'Faute inventée 1' });
    press('Pas une faute');
    await screen.findByRole('heading', { name: 'Faute inventée 2' });
    press('Annuler');
    expect(await screen.findByRole('heading', { name: 'Faute inventée 1' })).toBeTruthy();
    await pass(HOLD_MS);
    expect(writes).toEqual([]);
  });

  it('brings back a point the server did not take, and says so', async () => {
    decision = { status: 500 };
    show();
    await screen.findByRole('heading', { name: 'Faute inventée 1' });
    press('Envoyer');
    await pass(HOLD_MS);
    expect(await screen.findByText('Rien n’a été envoyé à Théo')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Faute inventée 1' })).toBeTruthy();
  });

  it('names nobody when the only point sent no longer stands', async () => {
    queue = [remark(1)];
    decision = { status: 404 };
    show();
    await screen.findByRole('heading', { name: 'Faute inventée 1' });
    press('Envoyer');
    expect(await screen.findByText('Théo trouve ses points dans Moi › Mon bilan.')).toBeTruthy();
    await pass(HOLD_MS);
    expect(await screen.findByText('Rien n’a été envoyé à Théo')).toBeTruthy();
    expect(screen.getByText('Tout est lu')).toBeTruthy();
    expect(screen.queryByText(/trouve ses points/u)).toBeNull();
  });

  it('keeps a point for later without a word to the server', async () => {
    show();
    await screen.findByRole('heading', { name: 'Faute inventée 1' });
    press('Plus tard');
    expect(await screen.findByRole('heading', { name: 'Faute inventée 2' })).toBeTruthy();
    expect(screen.getByText('2 sur 2')).toBeTruthy();
    press('Plus tard');
    expect(await screen.findByRole('heading', { name: 'Faute inventée 1' })).toBeTruthy();
    expect(writes).toEqual([]);
  });

  it('asks for the words of a fault first, saves them, then sends', async () => {
    queue = [remark(1, { fault: null })];
    show();
    await screen.findByRole('heading', { name: 'Deuxième offre avant qu’il ouvre la première' });
    expect(screen.queryByRole('button', { name: 'Envoyer' })).toBeNull();
    press('Écrire l’explication');
    const save = await screen.findByRole('button', { name: 'Enregistrer et envoyer' });
    expect(save.hasAttribute('disabled')).toBe(true);
    fireEvent.change(screen.getByLabelText('Ce que le fan ressent'), { target: { value: 'Inventé' } });
    fireEvent.change(screen.getByLabelText('Une autre façon de faire'), { target: { value: 'a\nb\nc\nd' } });
    expect(save.hasAttribute('disabled')).toBe(true);
    fireEvent.change(screen.getByLabelText('Une autre façon de faire'), { target: { value: 'a\n\nb' } });
    fireEvent.click(screen.getByRole('radio', { name: 'Comptée' }));
    fireEvent.click(save);
    expect(await screen.findByText('Tout est lu')).toBeTruthy();
    expect(screen.getByText('Théo trouve ses points dans Moi › Mon bilan.')).toBeTruthy();
    await pass(HOLD_MS);
    await waitFor(() => {
      expect(writes.map((one) => one.method)).toEqual(['PUT', 'POST']);
    });
    expect(writes[0]?.body).toEqual({
      level: 'firm',
      label: 'Deuxième offre avant qu’il ouvre la première',
      fanFeeling: 'Inventé',
      alternative: ['a', 'b'],
    });
  });

  it('shows a well-done point with what it brought', async () => {
    queue = [
      remark(1, {
        kind: 'well_done',
        faultCode: null,
        fault: null,
        earned: { minor: 2300, currency: 'EUR' },
      }),
    ];
    show();
    expect(await screen.findByRole('heading', { name: 'Sa plus belle vente du shift' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Ne pas envoyer' })).toBeTruthy();
    expect(screen.getByText(/^\+23,00/u)).toBeTruthy();
  });

  it('is no card at all when nothing waits', async () => {
    queue = [];
    show();
    await waitFor(() => {
      expect(fetch).toHaveBeenCalledTimes(2);
    });
    await pass(50);
    expect(screen.queryByRole('heading')).toBeNull();
  });
});
