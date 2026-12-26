// @vitest-environment jsdom
import {
  WelcomeGestureBodySchema,
  type WelcomeAnswer,
  type WelcomeAtPlatform,
  type WelcomeGestureBody,
} from '@impera/contracts';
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
import { arrivalOf, NORA, stepOf, welcomeOf } from './fixture';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const one = stepOf('welcome_1', 'Bienvenue toi');
const two = stepOf('welcome_2', 'Encore là ?', { delaySeconds: 14_400 });
const free = {
  ref: 'm-cafe',
  kind: 'photo',
  seconds: null,
  uploadedAt: '2026-12-09T10:00:00.000Z',
  folder: 'Matins',
  blurhash: null,
};

/** The page on a server that answers each gesture with the next of `answers`; `null`, it is lost. */
function show(welcome: WelcomeAtPlatform, answers: (WelcomeAnswer | null)[] = [], afterText = welcome) {
  const asked: WelcomeGestureBody[] = [];
  const kept: unknown[] = [];
  let now = welcome;
  const json = (body: unknown, status = 200) =>
    Promise.resolve(new Response(JSON.stringify(body), { status }));
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init?: { method?: string; body?: string }) => {
      if (url === '/v1/fans/waiting')
        return json({ items: [], counts: { unanswered: 0, noAi: 0, touched: 0 }, perCreator: [] });
      if (url.endsWith('/arrival/media')) return json({ media: [free] });
      if (url.endsWith('/arrival/welcome')) {
        if (init?.method !== 'POST') return json(now);
        asked.push(WelcomeGestureBodySchema.parse(JSON.parse(init.body ?? '')));
        const answer = answers.shift() ?? null;
        if (answer === null) return json({}, 500);
        now = answer.welcome;
        return json(answer);
      }
      if (init?.method === 'POST') {
        kept.push(JSON.parse(init.body ?? ''));
        now = afterText;
      }
      return json(arrivalOf());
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
  return { asked, kept };
}

const press = (name: string | RegExp): void => {
  fireEvent.click(screen.getByRole('button', { name }));
};
const dialog = () => within(screen.getByRole('dialog'));

describe('her welcome put in Reveal by the key', () => {
  it('puts everything in place at once, told what it replaces', async () => {
    const draft = welcomeOf([one], { next: [one, two] });
    const { asked } = show(draft, [{ outcome: 'done', welcome: welcomeOf([one, two]) }]);
    fireEvent.click(await screen.findByRole('button', { name: 'Mettre en place' }));
    expect(dialog().getByText('Ne change pas')).toBeDefined();
    expect(dialog().getByText('Nouveau')).toBeDefined();
    fireEvent.click(dialog().getByRole('button', { name: 'Mettre en place' }));
    expect(await screen.findByText('Le nouvel accueil est bien en place')).toBeDefined();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(asked).toMatchObject([{ gesture: 'put', current: [one], target: [one, two] }]);
  });

  it('keeps one id for a gesture whose answer was lost', async () => {
    const draft = welcomeOf([one], { next: [one, two] });
    const { asked } = show(draft, [null, { outcome: 'done', welcome: welcomeOf([one, two]) }]);
    fireEvent.click(await screen.findByRole('button', { name: 'Mettre en place' }));
    fireEvent.click(dialog().getByRole('button', { name: 'Mettre en place' }));
    expect((await screen.findByRole('alert')).textContent).toContain('rien ne partira en double');
    fireEvent.click(dialog().getByRole('button', { name: 'Mettre en place' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    expect(asked).toHaveLength(2);
    expect(asked[0]?.id).toBe(asked[1]?.id);
  });

  it('shows what moved meanwhile, nothing written', async () => {
    const draft = welcomeOf([one], { next: [one, two] });
    const moved = welcomeOf([one], { next: [one, { ...two, text: 'Autre chose' }] });
    show(draft, [{ outcome: 'moved', welcome: moved }]);
    fireEvent.click(await screen.findByRole('button', { name: 'Mettre en place' }));
    fireEvent.click(dialog().getByRole('button', { name: 'Mettre en place' }));
    expect((await screen.findByRole('alert')).textContent).toContain('L’accueil a bougé');
    expect(dialog().getByText('Autre chose')).toBeDefined();
  });

  it('writes a message with a media of her vault, kept here only', async () => {
    const { kept } = show(welcomeOf([one]), [], welcomeOf([one], { next: [one, two] }));
    fireEvent.click(await screen.findByRole('button', { name: 'Le préparer' }));
    const save = () => screen.getByRole<HTMLButtonElement>('button', { name: 'Enregistrer' });
    expect(save().disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('Son texte'), { target: { value: 'Coucou %NAME%' } });
    expect(screen.getByText(/il partirait vide/u)).toBeDefined();
    fireEvent.change(screen.getByLabelText(/Part après/u), { target: { value: '30' } });
    expect(screen.getByText('Entre 15 secondes et 24 heures.')).toBeDefined();
    fireEvent.change(screen.getByLabelText(/Part après/u), { target: { value: '4' } });
    press(/Ajouter un média/u);
    fireEvent.click(await screen.findByRole('button', { name: /Matins/u }));
    expect(await screen.findByText('Matins, 9 décembre')).toBeDefined();
    fireEvent.click(save());
    expect(await screen.findByText('Un message à mettre en place')).toBeDefined();
    expect(kept).toMatchObject([
      { slot: 'welcome_2', mediaRefs: ['m-cafe'], media: 'photo', delaySeconds: 14_400, pasted: false },
    ]);
  });

  it('takes a message out, and puts it back', async () => {
    const { kept } = show(welcomeOf([one, two]), [], welcomeOf([one, two], { next: [one] }));
    fireEvent.click(await screen.findByRole('button', { name: /Deuxième message/u }));
    press('Retirer ce message');
    expect(await screen.findByText('Un changement à mettre en place')).toBeDefined();
    press(/Deuxième message/u);
    press('Remettre ce message');
    await waitFor(() => {
      expect(kept).toMatchObject([{ texts: [] }, { texts: ['Encore là ?'], delaySeconds: 14_400 }]);
    });
  });

  it('compares what somebody changed there, and keeps it or not for the whole welcome', async () => {
    const there = welcomeOf([{ ...one, text: 'Coucou' }], { told: [one, two], changedThere: true });
    const { asked } = show(there, [{ outcome: 'done', welcome: welcomeOf([one, two]) }]);
    fireEvent.click(await screen.findByRole('button', { name: 'Voir la différence' }));
    expect(dialog().getByText('Supprimé')).toBeDefined();
    press('Remettre celui d’Impera');
    await waitFor(() => {
      expect(asked).toMatchObject([{ gesture: 'restore', target: [one, two] }]);
    });
  });

  it('cuts it after a second word, and only for the owner', async () => {
    const cut = welcomeOf([], { next: [one, two], cut: true });
    const { asked } = show(welcomeOf([one, two]), [{ outcome: 'done', welcome: cut }]);
    fireEvent.click(await screen.findByRole('button', { name: 'Arrêter ou revenir en arrière' }));
    expect(dialog().queryByText('Remettre l’accueil d’avant')).toBeNull();
    press(/Couper l’accueil/u);
    expect(asked).toHaveLength(0);
    press('Couper');
    expect(await screen.findByText('L’accueil est coupé')).toBeDefined();
    expect(asked).toMatchObject([{ gesture: 'cut', target: [] }]);
    cleanup();
    show(welcomeOf([one, two], { mayPut: false }));
    expect(await screen.findByRole('button', { name: /Deuxième message/u })).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Arrêter ou revenir en arrière' })).toBeNull();
  });

  it('keeps the paste by hand without the right, and says how to end it', async () => {
    show(welcomeOf([], { access: 'no_access', current: null }));
    fireEvent.click(await screen.findByRole('button', { name: 'Le préparer' }));
    expect(screen.getByText(/Impera le fera seul/u)).toBeDefined();
  });
});
