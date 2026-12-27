// @vitest-environment jsdom
import {
  ConversationIdSchema,
  FanIdSchema,
  MinorReportSchema,
  type FanFlags,
  type FanFlagsView,
} from '@impera/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { AgeDecision } from './AgeDecision';

// Invented creator, fan and dates (CLAUDE.md rule 8 bis).
const creatorId = '0199f2a0-0000-7000-8000-0000000000d1';
const fanId = FanIdSchema.parse('0199f2a0-0000-7000-8000-0000000000f1');
const conversationId = ConversationIdSchema.parse('0199f2a0-0000-7000-8000-0000000000c1');
const at = '2026-12-10T17:00:00.000Z';

const strong: FanFlags = {
  ageDisputed: {
    since: at,
    by: 'policy',
    strong: true,
    alert: { reason: 'said_minor', at, conversationId },
  },
};
const weak: FanFlags = {
  ageDisputed: { since: at, by: 'policy', weak: true, alert: { reason: 'age_sign', at, conversationId } },
};

const json = (body: unknown): Response =>
  new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });

function show(
  flags: FanFlags,
  mayConfirmDisputedAge = true,
): { posted: { path: string; body: unknown }[]; client: QueryClient } {
  const posted: { path: string; body: unknown }[] = [];
  const view: FanFlagsView = { fanId, flags, mayConfirmDisputedAge };
  vi.stubGlobal(
    'fetch',
    vi.fn((input: string, init?: { body?: string }) => {
      const { pathname } = new URL(input, 'http://x');
      if (init?.body !== undefined) {
        posted.push({ path: pathname, body: JSON.parse(init.body) });
        return Promise.resolve(json({ ...view, flags: { ageConfirmedAt: at } }));
      }
      return Promise.resolve(
        json({ cases: [{ fanId, pseudo: 'theo.demo', accountHandle: 'lea.demo', flags }] }),
      );
    }),
  );
  const root = createRootRoute();
  const page = createRoute({
    getParentRoute: () => root,
    path: '/',
    component: () => <AgeDecision creatorId={creatorId} view={view} />,
  });
  const router = createRouter({
    routeTree: root.addChildren([page]),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return { posted, client };
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('the decision on a fan’s age, on his conversation (ADR 0178 § 8)', () => {
  it('stays folded and asks the server nothing until someone wants to check', async () => {
    show(strong);
    const check = await screen.findByRole('button', { name: 'Vérifier' });
    expect(check.getAttribute('aria-expanded')).toBe('false');
    expect(fetch).not.toHaveBeenCalled();
    fireEvent.click(check);
    expect(await screen.findByText('A dit lui-même un âge sous 18 ans')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Bloquer et signaler' })).toBeTruthy();
    // On his conversation already: the link brings the message back in sight, however often it is pressed.
    const hit = document.createElement('p');
    hit.id = 'ag-alerting-message';
    const scrolled = vi.fn();
    hit.scrollIntoView = scrolled;
    document.body.append(hit);
    const see = screen.getByRole('link', { name: 'Voir le message' });
    fireEvent.click(see);
    fireEvent.click(see);
    expect(scrolled).toHaveBeenCalledTimes(2);
    hit.remove();
  });

  it('puts an adult back only with a written reason', async () => {
    const { posted } = show(strong);
    fireEvent.click(await screen.findByRole('button', { name: 'Vérifier' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Réactiver' }));
    const yes = screen.getByRole('button', { name: 'Il est majeur, réactiver' });
    expect(yes).toHaveProperty('disabled', true);
    fireEvent.change(screen.getByLabelText('Ta raison'), { target: { value: ' il parlait de son fils ' } });
    fireEvent.click(yes);
    await vi.waitFor(() => {
      expect(posted).toHaveLength(1);
    });
    expect(posted[0]?.body).toEqual({ flag: 'ageConfirmedAt', set: true, reason: 'il parlait de son fils' });
  });

  it('reads the lists again once he is back, so that his line follows the banner', async () => {
    const { client } = show(strong);
    const lists = [['conversations', creatorId], ['fans', {}], ['fans-waiting'], ['dashboard', creatorId]];
    for (const key of lists) client.setQueryData(key, []);
    fireEvent.click(await screen.findByRole('button', { name: 'Vérifier' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Réactiver' }));
    fireEvent.change(screen.getByLabelText('Ta raison'), { target: { value: 'il parlait de son fils' } });
    fireEvent.click(screen.getByRole('button', { name: 'Il est majeur, réactiver' }));
    await vi.waitFor(() => {
      expect(lists.map((key) => client.getQueryState(key)?.isInvalidated)).toEqual([true, true, true, true]);
    });
  });

  it('adds nothing to what the banner says for a mere suspicion', async () => {
    show(weak);
    fireEvent.click(await screen.findByRole('button', { name: 'Vérifier' }));
    expect(await screen.findByText('Un signe dans ses messages fait douter de son âge')).toBeTruthy();
    expect(screen.queryByText(/Déjà fait par Impera/u)).toBeNull();
    expect(screen.queryByText('Lyah ne lui écrit plus')).toBeNull();
  });

  it('keeps the guide open to its last step once « Bloquer et signaler » is decided', async () => {
    // The server no longer offers to confirm his age then (`mayConfirmAgeOf`): the guide must stay all the same.
    const decided = { decidedAt: at, decidedBy: '0199f2a0-0000-7000-8000-0000000000a1' };
    show({ ...strong, minorReport: MinorReportSchema.parse(decided) }, false);
    fireEvent.click(await screen.findByRole('button', { name: 'Finir le signalement' }));
    expect(await screen.findByRole('button', { name: /bloqué/iu })).toBeTruthy();
  });

  it('shows nothing to whoever does not decide', async () => {
    show(strong, false);
    await new Promise((done) => setTimeout(done, 50));
    expect(screen.queryByRole('button')).toBeNull();
  });
});
