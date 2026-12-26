// @vitest-environment jsdom
import { NewArrivalTextBodySchema, type FanArrival, type NewArrivalTextBody } from '@impera/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from '@tanstack/react-router';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ArrivalPage } from './ArrivalPage';
import { arrivalOf, NORA, rateOf, textOf, welcomeOf } from './fixture';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/** How many of hers touched a phrase and wait; `null`, the server does not say. */
function show(
  first: FanArrival,
  after: FanArrival | null = first,
  touched: number | null = 0,
): NewArrivalTextBody[] {
  const sent: NewArrivalTextBody[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init?: { method?: string; body?: string }) => {
      if (url === '/v1/fans/waiting')
        return Promise.resolve(
          touched === null
            ? new Response('{}', { status: 500 })
            : new Response(
                JSON.stringify({
                  items: [],
                  counts: { unanswered: touched, noAi: 0, touched },
                  perCreator: [{ creatorId: NORA, unanswered: touched, noAi: 0, touched }],
                }),
              ),
        );
      // No key: her welcome is pasted by hand.
      if (url.endsWith('/arrival/welcome'))
        return Promise.resolve(new Response(JSON.stringify(welcomeOf([], { access: 'off', current: null }))));
      if (init?.method !== 'POST') return Promise.resolve(new Response(JSON.stringify(first)));
      sent.push(NewArrivalTextBodySchema.parse(JSON.parse(init.body ?? '')));
      return Promise.resolve(
        after === null ? new Response('{}', { status: 500 }) : new Response(JSON.stringify(after)),
      );
    }),
  );
  const root = createRootRoute();
  const page = createRoute({
    getParentRoute: () => root,
    path: '/',
    component: () => <ArrivalPage creatorId={NORA} />,
  });
  const router = createRouter({
    routeTree: root.addChildren([page, createRoute({ getParentRoute: () => root, path: '/suivi' })]),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return sent;
}

const seen = { texts: ['Bienvenue toi'], delaySeconds: 90, at: '2026-12-20T10:00:00.000Z' };

describe('« L’arrivée d’un fan »', () => {
  it('opens on the share who write, then what each new subscriber receives', async () => {
    show(arrivalOf({ welcome_1: { seen } }));
    expect(await screen.findByText('30 %')).toBeDefined();
    expect(screen.getByText('60 sur 200, du 30 novembre au 13 décembre')).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: /Premier message/u }));
    expect(within(screen.getByRole('dialog')).getByText('Vu dans Reveal')).toBeDefined();
  });

  it('says first how many touched a phrase and wait, with the way to them, the one neon of the page', async () => {
    show(arrivalOf({ welcome_1: { seen } }), undefined, 12);
    const link = await screen.findByRole('link', { name: 'Leur répondre' });
    expect(screen.getByText('12 fans attendent une réponse')).toBeDefined();
    expect(link.getAttribute('href')).toBe(`/suivi?chez=${NORA}&filtre=phrase`);
    expect(document.querySelectorAll('.nv-btn--neon')).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Le préparer' }).className).toContain('nv-btn--soft');
    cleanup();
    show(arrivalOf({ welcome_1: { seen } }), undefined, 1);
    expect(await screen.findByText('Un fan attend une réponse')).toBeDefined();
    expect(screen.getByRole('link', { name: 'Lui répondre' })).toBeDefined();
  });

  it('says nothing when nobody waits, and never a figure it could not read', async () => {
    show(arrivalOf({ welcome_1: { seen } }));
    const prepare = await screen.findByRole('button', { name: 'Le préparer' });
    expect(prepare.className).toContain('nv-btn--neon');
    expect(screen.queryByText(/une réponse/u)).toBeNull();
    cleanup();
    show(arrivalOf({ welcome_1: { seen } }), undefined, null);
    expect(
      await screen.findByText(/Les fans qui attendent n’ont pas pu être lus/u, {}, { timeout: 3_000 }),
    ).toBeDefined();
  });

  it('says a second message pasted, which starts the trial', async () => {
    const voice = textOf('welcome_2', { texts: ['Encore là ?'], media: 'voice' });
    const sent = show(
      arrivalOf({ welcome_1: { seen } }),
      arrivalOf(
        { welcome_1: { seen }, welcome_2: { inPlace: voice } },
        {
          trial: {
            changed: 'welcome_2',
            mediaBefore: ['none'],
            mediaAfter: ['none', 'voice'],
            before: rateOf(),
            after: null,
            lastDay: '2026-12-28',
            answerOn: '2026-12-31',
            verdict: null,
          },
        },
      ),
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Le préparer' }));
    // Nothing to say pasted, nor to keep, until there are words and a delay.
    const off = (): boolean[] =>
      ['Coller plus tard', 'C’est collé'].map(
        (name) => screen.getByRole<HTMLButtonElement>('button', { name }).disabled,
      );
    expect(off()).toEqual([true, true]);
    fireEvent.change(screen.getByLabelText('Son texte'), { target: { value: 'Encore là ?' } });
    fireEvent.click(screen.getByRole('radio', { name: 'Vocal' }));
    expect(off()).toEqual([true, true]);
    expect(screen.getByText('Il manque son délai.')).toBeDefined();
    fireEvent.change(screen.getByLabelText('Part après'), { target: { value: '4' } });
    expect(off()).toEqual([false, false]);
    expect(screen.queryByText('Il manque son délai.')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'C’est collé' }));
    expect(await screen.findByText('Trop tôt pour le dire')).toBeDefined();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(sent).toMatchObject([
      { slot: 'welcome_2', texts: ['Encore là ?'], media: 'voice', delaySeconds: 14_400, pasted: true },
    ]);
  });

  it('keeps a text to paste later, and says a refusal without closing', async () => {
    const sent = show(arrivalOf({ welcome_1: { seen } }), null);
    fireEvent.click(await screen.findByRole('button', { name: /Premier message/u }));
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Coller plus tard' }).disabled).toBe(true);
    // Read on Reveal and unchanged: nothing to say.
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'C’est collé' }).disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('Son texte'), { target: { value: 'Autre chose' } });
    fireEvent.click(screen.getByRole('button', { name: 'Coller plus tard' }));
    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toContain('Rien n’est enregistré');
    });
    expect(sent).toMatchObject([{ texts: ['Autre chose'], pasted: false }]);
  });

  it('asks to check a text Reveal sends otherwise before anything else, and takes Reveal’s word', async () => {
    const inPlace = textOf('welcome_1', {
      texts: ['Coucou'],
      media: 'video',
      mediaSeconds: 12,
      at: '2026-12-01T10:00:00.000Z',
    });
    const sent = show(arrivalOf({ welcome_1: { inPlace, seen } }));
    fireEvent.click(await screen.findByRole('button', { name: 'Vérifier' }));
    expect(screen.queryByRole('button', { name: 'Le préparer' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'C’est collé' }));
    await waitFor(() => {
      expect(sent).toMatchObject([
        {
          slot: 'welcome_1',
          texts: ['Bienvenue toi'],
          media: 'video',
          mediaSeconds: 12,
          delaySeconds: 90,
          pasted: true,
        },
      ]);
    });
  });

  it('gives back the text told when Reveal sends nothing any more, to say pasted as it is', async () => {
    const gone = { texts: [], delaySeconds: null, at: '2026-12-20T10:00:00.000Z' };
    const first = arrivalOf({
      openers: { inPlace: textOf('openers', { texts: ['Salut toi', 'Hello'] }), seen: gone },
      welcome_1: { inPlace: textOf('welcome_1', { delaySeconds: 90 }), seen: gone },
    });
    const sent = show(first);
    expect(await screen.findByText('Reveal n’envoie plus rien ici')).toBeDefined();
    expect(screen.getAllByText('À vérifier')).toHaveLength(2);
    for (const [name, known, label, value] of [
      [/phrases au choix/u, /plus rien, voici les phrases notées le 14 décembre/u, 'Phrase 1', 'Salut toi'],
      [
        /^90.*Premier message/u,
        /plus rien, voici le texte noté le 14 décembre/u,
        'Son texte',
        'Bienvenue toi',
      ],
    ] as const) {
      fireEvent.click(await screen.findByRole('button', { name }));
      const dialog = within(screen.getByRole('dialog'));
      expect(dialog.getByText(known)).toBeDefined();
      expect(dialog.getByLabelText<HTMLTextAreaElement>(label).value).toBe(value);
      expect(dialog.getByRole('link', { name: /Ouvrir Reveal/u }).getAttribute('target')).toBe('_blank');
      fireEvent.click(dialog.getByRole('button', { name: 'C’est collé' }));
      await waitFor(() => {
        expect(screen.queryByRole('dialog')).toBeNull();
      });
    }
    expect(sent).toMatchObject([
      { slot: 'openers', texts: ['Salut toi', 'Hello'], pasted: true },
      { slot: 'welcome_1', texts: ['Bienvenue toi'], delaySeconds: 90, pasted: true },
    ]);
  });

  it('says plainly when there is no figure yet', async () => {
    show(arrivalOf({}, { rate: null }));
    expect(await screen.findByText('Pas encore de chiffre')).toBeDefined();
    expect(screen.queryByText('Le préparer')).toBeNull();
  });
});
