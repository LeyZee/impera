// @vitest-environment jsdom
import { CreatorIdSchema, type ReleaseDays } from '@impera/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { JSX, ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@tanstack/react-router', () => ({
  Link: ({ children, to, search }: { children: ReactNode; to: string; search: Record<string, string> }) => (
    <a href={`${to}?${new URLSearchParams(search).toString()}`}>{children}</a>
  ),
}));

import { DaysLine, DaysSection } from './DaysSection';
import { useReleaseDays } from './api';
import { daysOf, LINA, NOW, RELEASE } from './fixture';

const URL = `/v1/creators/${LINA}/release-settings`;

function serve(before: ReleaseDays[], after = before): unknown[] {
  const saved: unknown[] = [];
  let now = before;
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init?: RequestInit) => {
      if (url === URL && init?.method === 'PUT' && typeof init.body === 'string') {
        saved.push(JSON.parse(init.body));
        now = after;
        return Promise.resolve(new Response(init.body, { status: 200 }));
      }
      if (url === '/v1/release-days')
        return Promise.resolve(new Response(JSON.stringify({ creators: now }), { status: 200 }));
      return Promise.resolve(new Response(null, { status: 404 }));
    }),
  );
  return saved;
}

const Section = (): JSX.Element => <DaysSection days={useReleaseDays()} lit />;
const show = (page: JSX.Element): void => {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      {page}
    </QueryClientProvider>,
  );
};
const button = (name: string | RegExp): Promise<HTMLElement> => screen.findByRole('button', { name });
const type = (name: string, value: string): void => {
  fireEvent.change(screen.getByRole('textbox', { name }), { target: { value } });
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: NOW });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('the days of her releases', () => {
  it('asks for them the first time, says the cost, and saves only a whole answer', async () => {
    const saved = serve([daysOf({ settings: null, next: null })], [daysOf()]);
    show(<Section />);
    fireEvent.click(await button('Choisir les jours'));
    const save = await button('Enregistrer');
    expect(screen.getByText(/10 centimes au plus par sortie, estimés/u)).toBeTruthy();
    expect(save).toHaveProperty('disabled', true);
    fireEvent.click(await button('samedi'));
    fireEvent.click(await button('mardi'));
    type('Heure, Story', '12h30');
    type('Heure, Post', '20h');
    type('Heure, Mass DM', '19h');
    expect(screen.getByRole('status').textContent).toContain('Le Mass DM annonce le post');
    expect(save).toHaveProperty('disabled', true);
    type('Heure, Mass DM', '20h30');
    // The review is hers to ask for: without its days, the rest is already whole.
    expect(save).toHaveProperty('disabled', false);
    type('Le bilan arrive après jours', '3 j');
    type('Un fan ne parle plus après jours', '10');
    fireEvent.click(save);
    await waitFor(() => {
      expect(saved).toEqual([daysOf().settings]);
    });
    expect(await screen.findByText('Prochaine sortie de Lina : samedi')).toBeTruthy();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('offers to ask for the session that is missing, already chosen in the request', async () => {
    serve([daysOf({ next: { day: '2027-03-13', lacks: 'session' } })]);
    show(<Section />);
    expect(await screen.findByText('Aucune séance prête pour samedi')).toBeTruthy();
    fireEvent.click(await button('Demander une séance'));
    expect((await screen.findByRole('dialog')).textContent).toContain('Demander un contenu');
    expect(screen.getByRole('radio', { name: /Séance boudoir/u }).getAttribute('aria-checked')).toBe('true');
    expect(screen.getByLabelText('Pourquoi')).toHaveProperty('value', 'Pour la sortie de samedi');
  });

  it('no longer offers to ask once a session is asked (recette 24/12)', async () => {
    serve([daysOf({ next: { day: '2027-03-13', lacks: 'session_asked' } })]);
    show(<Section />);
    expect(await screen.findByText('Séance demandée pour samedi')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Demander une séance/u })).toBeNull();
  });

  it('names whom each request is for when several are listed', async () => {
    const next = { day: '2027-03-13', lacks: 'session' as const };
    const nora = { ...daysOf({ next }), creatorId: CreatorIdSchema.parse(RELEASE), creatorName: 'Nora' };
    serve([daysOf({ next }), nora]);
    show(<Section />);
    expect(await button('Demander une séance à Lina')).toBeTruthy();
    expect(await button('Demander une séance à Nora')).toBeTruthy();
  });

  it('opens her persona when that is what is missing, for the owner alone', async () => {
    const without = daysOf({ next: { day: '2027-03-13', lacks: 'persona' } });
    serve([without]);
    show(<Section />);
    const link = await screen.findByRole('link', { name: 'Ouvrir sa fiche' });
    expect(link.getAttribute('href')).toBe(`/creatrices?onglet=persona&creatrice=${without.creatorId}`);
    cleanup();
    serve([without]);
    show(<DaysLine creatorId={without.creatorId} />);
    expect(await screen.findByText('La fiche de Lina n’est pas active')).toBeTruthy();
    expect(screen.queryByRole('link')).toBeNull();
  });

  it('is one line without a gesture for a manager, and nothing while no day is chosen', async () => {
    serve([daysOf()]);
    show(<DaysLine creatorId={daysOf().creatorId} />);
    expect(await screen.findByText('Prochaine sortie de Lina : samedi')).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
    cleanup();
    serve([daysOf({ settings: null, next: null })]);
    show(<DaysLine creatorId={daysOf().creatorId} />);
    await waitFor(() => {
      expect(fetch).toHaveBeenCalled();
    });
    expect(screen.queryByText(/Lina/u)).toBeNull();
  });
});
