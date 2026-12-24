// @vitest-environment jsdom
import { CreatorIdSchema, type NudgeDecisionsView, type OutreachSetting } from '@impera/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createMemoryHistory, createRootRoute, createRouter, RouterProvider } from '@tanstack/react-router';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { NudgesSection } from './NudgesSection';

/* An invented creator, invented numbers, invented fans. */
const CREATOR = CreatorIdSchema.parse('0192f3a0-0000-7000-8000-0000000000d7');
const SET: OutreachSetting = {
  waitingRound: { maxWaitDays: 6, maxPerRound: 11 },
  nudges: {
    enabled: true,
    quietHours: { whale: 13, very_good: 17, good: 19, payer: 59, new: null },
    maxPerDay: 1,
    secondAfterHours: null,
    unansweredWaitHours: 31,
    unansweredBeforeSpacing: 3,
    spacedDays: [5, 9],
    afterMassMessageHours: 4,
    maxPerDayAllFans: 34,
    maxAwaiting: 12,
    validHours: 8,
  },
};
const NONE: OutreachSetting = { waitingRound: null, nudges: null };
const TODAY: NudgeDecisionsView = {
  toApprove: { count: 0, conversationId: null },
  nextLookAt: null,
  total: 0,
  items: [],
};

function serve(stored: OutreachSetting, today = TODAY) {
  const puts: unknown[] = [];
  const server = { stored, today, puts, refuses: false, silent: false };
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init?: RequestInit) => {
      if (server.silent) return Promise.resolve(new Response('{}', { status: 503 }));
      if (url.endsWith('/nudges/today')) return Promise.resolve(Response.json(server.today));
      expect(url).toBe(`/v1/creators/${CREATOR}/outreach`);
      if (init?.method === 'PUT') {
        if (server.refuses) return Promise.resolve(new Response('{}', { status: 500 }));
        const body: unknown = JSON.parse(typeof init.body === 'string' ? init.body : 'null');
        server.puts.push(body);
        return Promise.resolve(Response.json(body));
      }
      return Promise.resolve(Response.json(server.stored));
    }),
  );
  return server;
}

function show(held = false) {
  const onDirty = vi.fn();
  const root = createRootRoute({
    component: () => (
      <NudgesSection
        creatorId={CREATOR}
        creatorName="Anna"
        timezone="Europe/Paris"
        held={held}
        onDirty={onDirty}
      />
    ),
  });
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <RouterProvider router={createRouter({ routeTree: root, history: createMemoryHistory() })} />
    </QueryClientProvider>,
  );
  return onDirty;
}
const nudgesSwitch = () => screen.findByRole('switch', { name: /Elle écrit la première/u });
const roundSwitch = () => screen.getByRole('switch', { name: 'Repasser chaque heure' });
const type = (label: string, value: string): void => {
  fireEvent.change(screen.getByLabelText(label, { selector: 'input' }), { target: { value } });
};
const bar = () => screen.queryByRole('region', { name: 'Modifications en attente' });

beforeEach(() => {
  vi.stubGlobal('scrollTo', vi.fn());
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('Créatrices › Lyah › Relances (maquette du 24/12)', () => {
  it('reads her settings folded, and offers no save while nothing changed', async () => {
    serve(SET);
    show();
    expect(await nudgesSwitch()).toHaveProperty('checked', true);
    expect(screen.getByText('De 13 à 59 h sans se parler, jamais : nouveau')).toBeDefined();
    expect(screen.getByText('environ 3 € par jour')).toBeDefined();
    expect(bar()).toBeNull();
    expect(await screen.findByText('Personne à relancer pour l’instant')).toBeDefined();
  });

  it('asks for every number the first time, leads to the first, then saves both rules at once', async () => {
    const server = serve(NONE);
    const onDirty = show();
    fireEvent.click(await nudgesSwitch());
    expect(roundSwitch()).toHaveProperty('checked', true);
    expect(screen.getAllByText('S’allume une fois enregistré.')).toHaveLength(2);
    expect(onDirty).toHaveBeenLastCalledWith(true);
    const lead = screen.getByRole('button', { name: 'Il manque 15 nombres' });
    expect(screen.getByRole('button', { name: 'Enregistrer' }).hasAttribute('disabled')).toBe(true);
    fireEvent.click(lead);
    await waitFor(() => {
      expect(document.activeElement).toBe(screen.getByLabelText('Baleine', { selector: 'input' }));
    });

    fireEvent.click(screen.getByRole('button', { name: 'Jamais la première avec Nouveau' }));
    for (const [label, value] of [
      ['Baleine', '13'],
      ['Très bon payeur', '17'],
      ['Bon payeur', '19'],
      ['Payeur', '59'],
      ['Sans réponse, elle attend', '31'],
      ['Elle s’espace après', '3'],
      ['Avant-dernier essai', '5'],
      ['Dernier essai', '9'],
      ['Après un Mass DM, elle attend', '4'],
      ['À valider en même temps, au plus', '12'],
      ['Pas validée, elle disparaît après', '8'],
      ['Par jour, tous fans confondus', '34'],
      ['Messages de moins de', '6'],
      ['Fans par passage, au plus', '11'],
    ] as const)
      type(label, value);
    // What is already typed holds: the group does not fold on its last number.
    expect(screen.getByLabelText('Baleine', { selector: 'input' })).toBeDefined();
    server.today = { ...TODAY, nextLookAt: new Date(Date.now() + 60_000).toISOString() };
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    expect(await screen.findByText('Enregistré.')).toBeDefined();
    expect(server.puts).toEqual([SET]);
    expect(await screen.findByText('Ses décisions arriveront ici.')).toBeDefined();
    expect(bar()).toBeNull();
    expect(onDirty).toHaveBeenLastCalledWith(false);
  });

  it('turns her nudges off with the round, says so, and keeps their numbers', async () => {
    const server = serve(SET);
    show();
    await nudgesSwitch();
    fireEvent.click(roundSwitch());
    expect(screen.getByText('Ses relances s’éteignent aussi')).toBeDefined();
    expect(screen.getByText('Tes réglages sont gardés.')).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    await screen.findByText('Enregistré.');
    expect(server.puts).toEqual([{ waitingRound: null, nudges: { ...SET.nudges, enabled: false } }]);
    expect(screen.queryByText('Ce qu’elle a décidé aujourd’hui')).toBeNull();
  });

  it('says a refused save, keeps what was typed and tries again', async () => {
    const server = serve(SET);
    server.refuses = true;
    show();
    await nudgesSwitch();
    type('Par jour, tous fans confondus', '40');
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    expect(await screen.findByText('Pas enregistré. Rien n’a changé pour Lyah.')).toBeDefined();
    server.refuses = false;
    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }));
    await screen.findByText('Enregistré.');
    expect(server.puts).toMatchObject([{ nudges: { maxPerDayAllFans: 40 } }]);
  });

  it('lists what she decided, the message to read first, the rest on demand', async () => {
    const decision = (n: number, change: object = {}) => ({
      conversationId: `0199f2a0-0000-7000-8000-0000000000c${String(n)}`,
      fanDisplayName: `fan_${String(n)}`,
      decision: 'wait',
      decidedAt: '2026-11-10T13:10:00.000Z',
      until: new Date(Date.now() + 86_400_000).toISOString(),
      reason: `Raison ${String(n)}`,
      code: null,
      draftStatus: null,
      ...change,
    });
    const items = [
      decision(1, { decision: 'write', draftStatus: 'pending' }),
      ...[2, 3, 4, 5, 6, 7].map((n) => decision(n)),
    ];
    const server = serve(SET);
    Object.assign(server, {
      today: { ...TODAY, total: 7, items, toApprove: { count: 1, conversationId: items[0]?.conversationId } },
    });
    show();
    expect(await screen.findByText('1 message à valider')).toBeDefined();
    const read = screen.getByRole('link', { name: 'Lire et valider' });
    expect(read.getAttribute('href')).toContain('/suivi/conversations');
    expect(read.getAttribute('href')).toContain(String(items[0]?.conversationId));
    const list = screen.getByRole('list');
    expect(within(list).getAllByRole('listitem')).toHaveLength(5);
    expect(within(list).getByText('fan_1, message à valider')).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Voir les 2 autres' }));
    expect(within(list).getAllByRole('listitem')).toHaveLength(7);
  });

  it('says that nothing leaves while Lyah is cut', async () => {
    serve(SET);
    show(true);
    expect(
      await screen.findByText('Lyah ne répond pas chez Anna en ce moment. Aucune relance ne part.'),
    ).toBeDefined();
    expect(screen.queryByText('Ce qu’elle a décidé aujourd’hui')).toBeNull();
  });

  it('says a silent server and reads again on demand', async () => {
    const server = serve(SET);
    server.silent = true;
    show();
    expect(await screen.findByText('Impossible de lire ses réglages. Ils n’ont pas bougé.')).toBeDefined();
    server.silent = false;
    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }));
    expect(await nudgesSwitch()).toBeDefined();
  });
});
