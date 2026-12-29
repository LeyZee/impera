// @vitest-environment jsdom
import type { FansOnline, ReleaseDays } from '@impera/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@tanstack/react-router', () => ({
  Link: ({ children, to, className }: { children: ReactNode; to: string; className?: string }) => (
    <a href={to} className={className}>
      {children}
    </a>
  ),
}));
/** Her planning and Lyah's hours, laid by `model.test.ts`. */
const answers = vi.hoisted((): { who: WhoAnswers } => ({ who: { team: null, lyah: null } }));
vi.mock('./who', () => ({ useWhoAnswers: () => answers.who }));

import { OnlinePage } from './OnlinePage';
import { dayOf, NORA, onlineOf } from './fixture';
import { HOURS, neverWeek } from './model';
import type { WhoAnswers } from './who';

import { DaysDialog } from '@/screens/releases/DaysDialog';
import { daysOf } from '@/screens/releases/fixture';

const CREATOR = { id: NORA, displayName: 'Nora', timezone: 'Europe/Paris' };
const evening = HOURS.map((hour) => hour >= 14 && hour < 20);
const RELEASE: ReleaseDays = { ...daysOf(), creatorId: NORA };
const plain = (words: string | null): string | undefined => words?.replaceAll('\u00a0', ' ');

function show(online: FansOnline, page: ReactNode, who: WhoAnswers = { team: null, lyah: null }): void {
  answers.who = who;
  const bodies: Readonly<Record<string, unknown>> = {
    [`/v1/creators/${NORA}/fans-online`]: online,
    '/v1/release-days': { creators: [RELEASE] },
    '/v1/creators': { creators: [CREATOR] },
  };
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string) =>
      Promise.resolve(
        bodies[url] === undefined
          ? new Response(null, { status: 404 })
          : new Response(JSON.stringify(bodies[url])),
      ),
    ),
  );
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      {page}
    </QueryClientProvider>,
  );
}
const owner = <OnlinePage creator={CREATOR} isOwner />;
const lines = (): (string | undefined)[] =>
  screen.getAllByRole('listitem').map((item) => plain(item.querySelector('b')?.textContent ?? null));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('« Ses fans en ligne »', () => {
  it('opens on the day and hour the most are there, the hole of that hour first', async () => {
    show(onlineOf(), owner, { team: neverWeek.map(() => evening), lyah: neverWeek });
    expect(plain((await screen.findByText(/Dimanche, 21/u)).textContent)).toBe('Dimanche, 21 h');
    expect(screen.getByText('En moyenne, ces 4 dernières semaines')).toBeDefined();
    expect(screen.getByRole('heading', { name: 'Le dimanche, heure par heure' })).toBeDefined();
    await screen.findByText(/sortie le dimanche|Mass DM à/u);
    expect(lines()[0]).toBe('Personne en poste dès 20 h');
    expect(screen.getByRole('link', { name: 'Ouvrir le planning' }).className).toContain('nv-btn--soft');
    expect(document.querySelectorAll('.nv-btn--soft')).toHaveLength(1);
  });

  it('goes from one day to another without losing the answer', async () => {
    show(onlineOf(), owner);
    fireEvent.click(await screen.findByRole('button', { name: /^Samedi, jusqu’à 41/u }));
    expect(screen.getByRole('heading', { name: 'Le samedi, heure par heure' })).toBeDefined();
    expect(screen.getByText(/^41 fans vers 22/u)).toBeDefined();
    expect(screen.getByText(/^Dimanche, 21/u)).toBeDefined();
    expect(screen.getByRole('img', { name: /Ses fans en ligne le samedi/u })).toBeDefined();
  });

  it('gives a manager the page without the gestures of her hours', async () => {
    show(onlineOf(), <OnlinePage creator={CREATOR} isOwner={false} />);
    await screen.findByText(/sortie le dimanche|Mass DM à/u);
    expect(screen.queryByRole('button', { name: /Changer/u })).toBeNull();
  });

  it('says the day of the answer while a week is not counted', async () => {
    show(onlineOf({ weeks: 0, days: [], since: '2026-12-29', answersOn: '2027-01-05' }), owner);
    expect(await screen.findByText('Réponse le 5 janvier')).toBeDefined();
    expect(screen.getByText(/depuis le 29 décembre/u)).toBeDefined();
    cleanup();
    show(onlineOf({ weeks: 0, days: [], since: null }), owner);
    expect(await screen.findByText('Le compte n’a pas commencé')).toBeDefined();
  });

  it('says why it stopped, and keeps what it counted', async () => {
    show(onlineOf({ stoppedOn: '2026-12-22', refused: true }), owner);
    expect(await screen.findByText('Reveal refuse la clé depuis le 22 décembre')).toBeDefined();
    expect(screen.getByText('Compté jusqu’au 22 décembre')).toBeDefined();
    expect(screen.getByRole('link', { name: 'Voir la clé' }).getAttribute('href')).toBe('/reglages/ventes');
    cleanup();
    show(onlineOf({ stoppedOn: '2026-12-22' }), <OnlinePage creator={CREATOR} isOwner={false} />);
    expect(await screen.findByText('Le compte est arrêté depuis le 22 décembre')).toBeDefined();
    expect(screen.queryByRole('link', { name: 'Voir la clé' })).toBeNull();
  });

  it('claims no hour when it changes from one week to the next', async () => {
    const days = onlineOf().days.map((day) => ({ ...day, clear: false }));
    show(onlineOf({ days }), owner);
    expect(await screen.findByText('Le dimanche')).toBeDefined();
    expect(screen.getByText(/Pas d’heure qui ressort/u)).toBeDefined();
    expect(document.querySelector('[data-lit]')).toBeNull();
  });
});

describe('her best hour, where the owner sets her releases', () => {
  const dialog = <DaysDialog creator={RELEASE} onClose={() => undefined} />;

  it('fills the hour of the Mass DM, and saves nothing by itself', async () => {
    show(onlineOf({ days: neverWeek.map(() => dayOf(40, 22)) }), dialog);
    const take = await screen.findByRole('button', { name: /^Mettre le Mass DM à 22/u });
    fireEvent.click(take);
    expect(screen.getByRole('textbox', { name: 'Heure, Mass DM' })).toHaveProperty('value', '22\u00a0h');
    expect(screen.queryByRole('button', { name: /^Mettre le Mass DM/u })).toBeNull();
    expect(within(screen.getByRole('dialog')).getByText(/quand ils sont le plus en ligne/u)).toBeDefined();
    expect(vi.mocked(fetch).mock.calls.every(([, init]) => init?.method !== 'PUT')).toBe(true);
  });

  it('says nothing while the count has no answer', async () => {
    show(onlineOf({ weeks: 0, days: [] }), dialog);
    await screen.findByRole('button', { name: 'Enregistrer' });
    await vi.waitFor(() => {
      expect(vi.mocked(fetch).mock.calls.length).toBeGreaterThan(1);
    });
    expect(screen.queryByText(/le plus de fans/u)).toBeNull();
  });
});
