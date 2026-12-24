// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { JSX } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useWeekLine, WeekDoor } from './WeekReadyCard';
import { WeeklyReviewPage } from './WeeklyReviewPage';

import { DEMO_CREATORS, DEMO_MEMBERS, demoWeek, partialWeek } from '@/test/weekly-review';

/* Invented weeks, creators and members (CLAUDE.md § 8 bis). */
const WEEKS = ['2026-12-07', '2026-11-30'];

let asked: { url: string; method: string; body: unknown }[];
let weeks: string[];
let partial: boolean;
let unreadable: boolean;
let settings: unknown;
let settingsFail: boolean;

const json = (body: unknown): Promise<Response> =>
  Promise.resolve(new Response(JSON.stringify(body), { status: 200 }));

beforeEach(() => {
  asked = [];
  weeks = WEEKS;
  partial = false;
  unreadable = false;
  settingsFail = false;
  settings = {
    basketBoundsMinor: [700, 2_300],
    basketTargetBand: 0,
    prioritiesMax: 2,
    actionLinesMax: null,
    reviewHour: 9,
  };
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init?: RequestInit) => {
      const method = init?.method ?? 'GET';
      asked.push({ url, method, body: typeof init?.body === 'string' ? JSON.parse(init.body) : null });
      if (url === '/v1/weekly-review/weeks') return json({ weeks });
      const week = /^\/v1\/weekly-review\/weeks\/(.+)$/u.exec(url)?.[1];
      if (week !== undefined && unreadable) return Promise.resolve(new Response('{}', { status: 500 }));
      if (week !== undefined) return json(partial ? partialWeek(week) : demoWeek(week));
      if (url === '/v1/weekly-review/settings')
        return settingsFail ? Promise.resolve(new Response('{}', { status: 500 })) : json({ settings });
      if (url.startsWith('/v1/weekly-review/priorities')) {
        if (method === 'PUT') return json({ priorities: [] });
        const asked = new URL(url, 'http://test').searchParams.get('week');
        return json({
          priorities:
            asked === '2026-12-07'
              ? [
                  {
                    id: '0199f2a0-0000-7000-8000-00000000f001',
                    week: asked,
                    position: 1,
                    text: 'Voir Théo',
                    outcome: null,
                  },
                ]
              : [],
        });
      }
      if (url === '/v1/creators') return json({ creators: DEMO_CREATORS });
      if (url === '/v1/team/members') return json({ members: DEMO_MEMBERS });
      return Promise.resolve(new Response('{}', { status: 404 }));
    }),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function renderPage(week?: string): void {
  const root = createRootRoute();
  const page = createRoute({
    getParentRoute: () => root,
    path: '/la-semaine',
    component: () => <WeeklyReviewPage week={week} onWeek={() => undefined} />,
  });
  const home = createRoute({ getParentRoute: () => root, path: '/' });
  const router = createRouter({
    routeTree: root.addChildren([page, home]),
    history: createMemoryHistory({ initialEntries: ['/la-semaine'] }),
  });
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
}

const plain = (text: string | null): string => (text ?? '').replace(/[\u00a0\u202f]/gu, ' ');

function Door(): JSX.Element | null {
  const line = useWeekLine(true);
  return line === null ? null : <WeekDoor line={line} />;
}

describe('« Ta semaine » (ADR 0194, « ok maquette la-semaine », 11/12)', () => {
  it('opens on what the latest frozen week sold, against the week before and the objective', async () => {
    renderPage();
    const label = await screen.findByText('Vendu dans la semaine');
    const answer = plain(label.closest('section')?.textContent ?? null);
    expect(answer).toContain('6 180 €');
    expect(answer).toContain('+7 % sur la semaine d’avant');
    expect(answer).toContain('88 % de l’objectif, il manque 850 €');
    expect(plain(screen.getByRole('group', { name: 'Semaine lue' }).textContent)).toContain(
      '7 au 13 décembre',
    );
    expect(screen.getByRole('button', { name: 'Semaine d’après' })).toHaveProperty('disabled', true);
  });

  it('leads each line of the week to come where one acts on it', async () => {
    renderPage();
    const ahead = await screen.findByRole('region', { name: 'La semaine qui vient' });
    const links = within(ahead).getAllByRole('link');
    expect(links.map((one) => one.getAttribute('href'))).toEqual([
      expect.stringContaining('/equipe/planning?semaine=2026-12-14'),
      expect.stringContaining('vue=scripts'),
    ]);
  });

  it('draws one column per frozen week, a creator per colour', async () => {
    renderPage();
    const chart = await screen.findByRole('group', { name: /Chiffre de 2 semaines par créatrice/u });
    expect(within(chart).getAllByRole('button')).toHaveLength(2);
    // The week read is marked, its figure written above it.
    const read = within(chart)
      .getAllByRole('button')
      .filter((one) => one.getAttribute('aria-current') === 'true');
    expect(read).toHaveLength(1);
    expect(plain(read[0]?.textContent ?? null)).toContain('6,2 k€');
  });

  it('paints each creator in the creators’ own tints, never a source of money’s (graphiques 11/12)', async () => {
    renderPage();
    const chart = await screen.findByRole('group', { name: /Chiffre de 2 semaines par créatrice/u });
    const card = chart.closest('.lsw-chart');
    const keys = [...(card?.querySelectorAll<HTMLElement>('.lsw-legend .nv-key') ?? [])].map((one) =>
      one.style.getPropertyValue('--_c'),
    );
    expect(keys.length).toBeGreaterThan(0);
    for (const key of keys) expect(key).toMatch(/^var\(--nv-identity-\d\)$/u);
  });

  it('draws the basket band he aims at in full, the others muted', async () => {
    renderPage();
    const sales = await screen.findByRole('region', { name: 'Ce que dépense un fan' });
    const bands = [...sales.querySelectorAll('.lsw-bar')].map((one) => one.getAttribute('data-aimed'));
    expect(bands).toEqual(['yes', 'no', 'no']);
  });

  it('names the chatters by their hour, never ranked, and the creators’ delivery', async () => {
    renderPage();
    const chatters = await screen.findByRole('region', { name: 'Chatteurs' });
    expect(plain(within(chatters).getByRole('row', { name: /Théo/u }).textContent)).toContain('26,94 €/h');
    const creators = screen.getByRole('region', { name: 'Contenu des créatrices' });
    expect(plain(within(creators).getByRole('row', { name: /Nora/u }).textContent)).toContain(
      'Livré en retard25 % sur 4 sem.',
    );
  });

  it('says « pas encore mesuré » for a part the server could not read, never 0', async () => {
    partial = true;
    renderPage();
    const earned = await screen.findByRole('region', { name: 'Ce que l’agence garde' });
    expect(within(earned).getByText('Pas encore mesuré pour cette semaine.')).toBeTruthy();
    expect(
      within(screen.getByRole('region', { name: 'Chatteurs' })).getByText(/Pas encore mesuré/u),
    ).toBeTruthy();
  });

  it('asks « fait ou pas fait » on last week’s priorities and keeps this week’s', async () => {
    renderPage();
    const done = await screen.findByRole('button', { name: 'Fait' });
    fireEvent.click(done);
    const fields = await screen.findAllByPlaceholderText(/Priorité/u);
    expect(fields).toHaveLength(2);
    const first = fields[0];
    if (first === undefined) throw new Error('no field');
    fireEvent.change(first, { target: { value: 'Caler la paie' } });
    fireEvent.click(screen.getByRole('button', { name: 'Garder mes priorités' }));
    await screen.findByText('Enregistrées.');
    const outcome = asked.find((one) => one.method === 'PUT' && one.url.endsWith('/outcome'));
    expect(outcome?.body).toEqual({ outcome: 'done' });
    const saved = asked.find(
      (one) => one.method === 'PUT' && one.url === '/v1/weekly-review/priorities/2026-12-14',
    );
    expect(saved?.body).toMatchObject({ priorities: [{ text: 'Caler la paie' }] });
  });

  it('is reached from one quiet line of the Aperçu while no week was just frozen (audit du 21/12)', async () => {
    const show = async (): Promise<string> => {
      const root = createRootRoute();
      const router = createRouter({
        routeTree: root.addChildren([
          createRoute({ getParentRoute: () => root, path: '/', component: Door }),
          createRoute({ getParentRoute: () => root, path: '/la-semaine' }),
        ]),
        history: createMemoryHistory({ initialEntries: ['/'] }),
      });
      render(
        <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
          <RouterProvider router={router} />
        </QueryClientProvider>,
      );
      const line = await screen.findByRole('link', { name: /^Ta semaine/u }, { timeout: 5_000 });
      expect(line.getAttribute('href')).toBe('/la-semaine');
      const text = line.textContent;
      cleanup();
      return text;
    };
    weeks = [];
    expect(await show()).toContain('Ton premier bilan arrive lundi');
    settings = null;
    expect(await show()).toContain('Choisis l’heure du lundi');
    weeks = ['2026-01-05'];
    expect(await show()).toContain('Tes semaines passées');
    // A week just frozen that does not read: the card cannot show, the way in stays.
    weeks = ['2999-01-04'];
    unreadable = true;
    expect(await show()).toContain('Tes semaines passées');
  });

  it('before the first Monday, says when the week comes and opens the settings without an hour', async () => {
    weeks = [];
    settings = null;
    renderPage();
    expect(await screen.findByText('Choisis l’heure du lundi où ta semaine se calcule.')).toBeTruthy();
    expect(screen.queryByText('Tes priorités')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Choisir l’heure' }));
    expect(await screen.findByRole('dialog', { name: 'Régler ta semaine' })).toBeTruthy();
  });

  it('never asks for an hour it could not read: the settings failing is a failure, not an empty choice', async () => {
    weeks = [];
    settingsFail = true;
    renderPage();
    expect(await screen.findByRole('button', { name: 'Réessayer' }, { timeout: 4_000 })).toBeTruthy();
    expect(screen.queryByText(/Choisis l’heure du lundi/u)).toBeNull();
  });

  it('saves his settings: the hour with its stepper, the bounds and the band he aims at', async () => {
    weeks = [];
    settings = null;
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: 'Choisir l’heure' }));
    fireEvent.change(await screen.findByLabelText(/Heure du lundi/u), { target: { value: '7' } });
    fireEvent.change(screen.getByLabelText(/Tranches de dépense/u), { target: { value: '7 ; 23' } });
    fireEvent.change(screen.getByLabelText(/Tranche visée/u), { target: { value: '3' } });
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    await waitFor(() => {
      expect(
        asked.find((one) => one.method === 'PUT' && one.url === '/v1/weekly-review/settings')?.body,
      ).toEqual({
        basketBoundsMinor: [700, 2_300],
        basketTargetBand: 2,
        prioritiesMax: null,
        reviewHour: 7,
        actionLinesMax: null,
      });
    });
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
  });
});
