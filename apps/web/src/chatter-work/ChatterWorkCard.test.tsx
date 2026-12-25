// @vitest-environment jsdom
import { CreatorSummarySchema, type ChatterWork } from '@impera/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterContextProvider,
} from '@tanstack/react-router';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ChatterWorkCard, type ChatterWorkSubject } from './ChatterWorkCard';

import { MAYA, NORA, readWork } from '@/test/chatter-work';

const creator = (id: string, displayName: string) =>
  CreatorSummarySchema.parse({ id, displayName, timezone: 'Europe/Paris' });
const CREATORS = [creator(NORA, 'Nora'), creator(MAYA, 'Maya')];
const THEO: ChatterWorkSubject = { kind: 'member', id: 'm1', name: 'Théo', owner: true };
const NONE = { kind: 'none' } as const;

function show(work: ChatterWork | null, subject: ChatterWorkSubject = THEO, minCount: number | null = 9) {
  const asked: string[] = [];
  vi.stubGlobal('fetch', (url: string) => {
    asked.push(url);
    if (url.includes('chatter-work-sample'))
      return Promise.resolve(new Response(JSON.stringify({ minCount }), { status: 200 }));
    return Promise.resolve(new Response(JSON.stringify(work), { status: work === null ? 503 : 200 }));
  });
  const router = createRouter({ routeTree: createRootRoute(), history: createMemoryHistory() });
  render(
    <RouterContextProvider router={router}>
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <ChatterWorkCard subject={subject} creators={CREATORS} />
      </QueryClientProvider>
    </RouterContextProvider>,
  );
  return asked;
}

const card = async (name = 'Son travail dans Reveal') => {
  const region = await screen.findByRole('region', { name });
  return {
    region,
    said: () => region.textContent.replace(/[\u00a0\u202f]/gu, ' '),
  };
};

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('« Son travail dans Reveal »', () => {
  it('reads thirty days first, then seven, each against his own period before', async () => {
    show(readWork());
    const { region, said } = await card();
    expect(said()).toContain('36 acheteurs sur 180 fans à qui Théo a écrit');
    expect(said()).toContain('+5 points · 15 % avant');
    expect(said()).toContain('Depuis le 1er décembre');
    expect(said()).toContain('2 940');
    expect(said()).toContain('Seulement ce qui part de son compte Reveal.');
    expect(said()).toContain('Rien ici ne change sa paie.');
    fireEvent.click(within(region).getByRole('radio', { name: '7 jours' }));
    expect(said()).toContain('50 s de moins');
    expect(said()).toContain('Trop peu pour comparer');
  });

  it('says « Comme avant » once, without the same percent again (recette 24/12)', async () => {
    show(readWork({ buyersChange: { kind: 'change', by: 0, before: 20 } }));
    const { said } = await card();
    expect(said()).toContain('Comme avant');
    expect(said()).not.toContain('20 % avant');
  });

  it('explains a ring to the keyboard as to the mouse', async () => {
    show(readWork());
    const { region } = await card();
    fireEvent.focus(within(region).getByRole('group', { name: 'Fans qui achètent' }));
    expect((await screen.findByText('24 sur 160')).textContent).toBeTruthy();
  });

  it('gives the chatter his own, without his messages nor a setting to touch', async () => {
    const asked = show(readWork({ messages: null }), { kind: 'self' });
    const { said } = await card('Ton travail dans Reveal');
    expect(asked).toEqual(['/v1/team/my-platform-work']);
    expect(said()).toContain('à qui tu as écrit');
    expect(said()).toContain('Rien ici ne change ta paie.');
    expect(said()).not.toContain('Messages envoyés');
  });

  it('shows a manager who follows one of his creators no reply time and no table of one', async () => {
    show(
      readWork({
        reply: { kind: 'hidden' },
        creators: [{ creatorId: NORA, buyers: null, ppv: null }],
      }),
      { ...THEO, owner: false },
    );
    const { said } = await card();
    expect(said()).not.toContain('Première réponse');
    expect(said()).not.toContain('Par créatrice');
  });

  it('keeps the last figures read while the platform does not answer, and says so', async () => {
    show(readWork({}, true));
    const { region, said } = await card();
    expect(within(region).getByRole('status').textContent).toContain('Voici les derniers chiffres lus');
    expect(said()).toContain('36 acheteurs');
  });

  it('says what is not counted yet rather than a zero', async () => {
    show(readWork({ reply: { kind: 'not_yet' }, messages: { sent: null, fromScripts: null } }));
    const { region } = await card();
    expect(within(region).getAllByText('Pas encore compté')).toHaveLength(2);
  });

  it('sends the owner to the minimum when it alone keeps the periods apart', async () => {
    show(readWork({ buyersChange: NONE, ppvChange: NONE }), THEO, null);
    const { region } = await card();
    const link = await within(region).findByRole('link', { name: 'choisis un minimum' });
    expect(link.getAttribute('href')).toBe('/reglages/alertes#comparer-le-travail');
  });

  it('says a period without a fan written to in a sentence', async () => {
    const none = { part: 0, whole: 0 };
    show(readWork({ buyers: none, ppv: none, creators: [] }));
    const { said } = await card();
    expect(said()).toContain('Théo n’a écrit à aucun fan dans Reveal sur ces 30 jours.');
  });

  it('offers to link him, and says nothing of it to the chatter himself', async () => {
    show({ state: 'unlinked' });
    const { region } = await card();
    expect(within(region).getByRole('link', { name: 'Relier son compte' }).getAttribute('href')).toBe(
      '/equipe/reveal',
    );
    cleanup();
    const asked = show({ state: 'unlinked' }, { kind: 'self' });
    await vi.waitFor(() => {
      expect(asked).toHaveLength(1);
    });
    expect(screen.queryByRole('region')).toBeNull();
  });

  it('says a first reading is awaited, and a server that does not answer', async () => {
    show({ state: 'waiting', failing: false });
    expect((await card()).said()).toContain('Les chiffres arrivent dans l’heure.');
    cleanup();
    show(null);
    expect(within((await card()).region).getByRole('button', { name: 'Réessayer' })).toBeTruthy();
  });
});
