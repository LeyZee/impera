// @vitest-environment jsdom
import { ReleaseIdSchema, type HerRelease, type Release } from '@impera/contracts';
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

import { HerReleases } from './HerReleases';
import { ReleasePage } from './ReleasePage';
import { SchedulePage } from './SchedulePage';
import { hers, LINA, NOW, RELEASE, release, YOU } from './fixture';

const BASE = `/v1/creators/${LINA}/releases/${RELEASE}`;
const HERS = `/v1/creator-space/releases/${RELEASE}/parts`;

interface Call {
  readonly method: string;
  readonly url: string;
  readonly body: unknown;
}

/** Answers the list with `before`, any gesture with `after`, then the list with it. */
function serve<T extends Release | HerRelease>(before: T, after: T | string = before): Call[] {
  const calls: Call[] = [];
  let now: T = before;
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init?: RequestInit) => {
      const method = init?.method ?? 'GET';
      if (method !== 'GET') {
        const body: unknown = typeof init?.body === 'string' ? JSON.parse(init.body) : null;
        calls.push({ method, url, body });
        if (typeof after === 'string')
          return Promise.resolve(
            new Response(
              JSON.stringify({
                error: { code: 'release_part_conflict', message: after, details: {}, requestId: 'r1' },
              }),
              {
                status: 409,
              },
            ),
          );
        now = after;
        return Promise.resolve(new Response(JSON.stringify(after), { status: 200 }));
      }
      if (url.endsWith('/releases'))
        return Promise.resolve(new Response(JSON.stringify({ releases: [now] }), { status: 200 }));
      return Promise.resolve(new Response(null, { status: 404 }));
    }),
  );
  return calls;
}

function show(page: () => JSX.Element): void {
  const rootRoute = createRootRoute();
  const at = createRoute({ getParentRoute: () => rootRoute, path: '/', component: page });
  const router = createRouter({
    routeTree: rootRoute.addChildren([at]),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  });
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
}

const id = ReleaseIdSchema.parse(RELEASE);
const card = (): void => {
  show(() => <ReleasePage releaseId={id} home="/" />);
};
const button = (name: string | RegExp): Promise<HTMLElement> => screen.findByRole('button', { name });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: NOW });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('the release card', () => {
  it('sends one yes for what is kept, the Mass DM left out with the post', async () => {
    const calls = serve(release(), release({ story: { state: 'approved' } }));
    card();
    fireEvent.click(await button('Écarter le post'));
    expect(screen.getByRole('status').textContent).toContain('Sans post, le Mass DM n’a rien à annoncer');
    fireEvent.click(await button('Valider la story'));
    await waitFor(() => {
      expect(calls).toEqual([{ method: 'POST', url: `${BASE}/approve`, body: { parts: ['story'] } }]);
    });
  });

  it('says the server’s own words when someone moved it meanwhile', async () => {
    serve(release(), 'Cette partie a changé entre-temps, relis la sortie');
    card();
    fireEvent.click(await button('Valider les trois'));
    expect((await screen.findByRole('alert')).textContent).toBe(
      'Cette partie a changé entre-temps, relis la sortie.',
    );
  });

  const late = {
    state: 'scheduled',
    said: YOU,
    at: '2027-03-09T19:00:00.000Z',
    unconfirmed: true,
  } as const;
  const sayUrl = (part: string): string => `${BASE}/parts/${part}/say`;

  it('stops the message before saying the post did not go out', async () => {
    const calls = serve(release({ post: late, mass_dm: { state: 'scheduled', said: YOU } }));
    card();
    fireEvent.click(await button('Non'));
    const dialog = screen.getByRole('dialog');
    expect(dialog.textContent).toContain('Supprime d’abord le Mass DM dans Reveal');
    expect(within(dialog).getByRole('link', { name: 'Ouvrir Reveal' })).toBeTruthy();
    expect(calls).toEqual([]);
    fireEvent.click(await button('Mass DM supprimé'));
    await waitFor(() => {
      expect(calls).toEqual([
        { method: 'POST', url: sayUrl('post'), body: { said: 'not_online' } },
        { method: 'POST', url: sayUrl('mass_dm'), body: { said: 'removed' } },
      ]);
    });
  });

  it('says « Non » at once when no message is scheduled behind the post', async () => {
    const calls = serve(release({ post: late, mass_dm: { state: 'approved' } }));
    card();
    fireEvent.click(await button('Non'));
    expect(screen.queryByRole('dialog')).toBeNull();
    await waitFor(() => {
      expect(calls).toEqual([{ method: 'POST', url: sayUrl('post'), body: { said: 'not_online' } }]);
    });
  });

  it('shows her own words beside the text the yes would send', async () => {
    serve(release({ story: { herWords: 'Rouge, ou jean ?' } }));
    card();
    await button('Valider les trois');
    expect(screen.getByText('Lina dirait plutôt').parentElement?.textContent).toContain('Rouge, ou jean');
  });

  it('answers her words by saving a text, hers or the one already there', async () => {
    const calls = serve(release({ story: { herWords: 'Rouge, ou jean ?' } }));
    card();
    fireEvent.click(await button('Retoucher la story'));
    fireEvent.click(await button('Prendre ses mots'));
    fireEvent.click(await button('Enregistrer'));
    await waitFor(() => {
      expect(calls).toEqual([
        { method: 'PATCH', url: `${BASE}/parts/story`, body: { text: 'Rouge, ou jean ?' } },
      ]);
    });
  });
});

describe('« Programmer dans Reveal »', () => {
  it('goes part by part and says each one scheduled by hand', async () => {
    const approved = { state: 'approved' } as const;
    const onStep = vi.fn();
    const calls = serve(
      release({ story: approved, post: approved, mass_dm: approved }),
      release({ story: { state: 'scheduled', said: YOU }, post: approved, mass_dm: approved }),
    );
    show(() => <SchedulePage releaseId={id} home="/" step={null} onStep={onStep} />);
    await screen.findByRole('heading', { name: 'Programme la story' });
    fireEvent.click(await button('Je l’ai programmée'));
    await screen.findByRole('heading', { name: 'Programme le post' });
    expect(calls).toEqual([{ method: 'POST', url: `${BASE}/parts/story/say`, body: { said: 'scheduled' } }]);
    expect(onStep).toHaveBeenCalledWith(null);
  });
});

describe('her three contents', () => {
  it('takes a part back only after saying what it does', async () => {
    const calls = serve(hers({ post: { state: 'scheduled' }, mass_dm: { state: 'scheduled' } }));
    show(() => <HerReleases />);
    fireEvent.click(await button('Retirer ton post'));
    expect(screen.getByRole('dialog').textContent).toContain('Ton message l’annonce : il est retiré aussi.');
    fireEvent.click(await button('Demander le retrait'));
    await waitFor(() => {
      expect(calls).toEqual([{ method: 'POST', url: `${HERS}/post/withdraw`, body: null }]);
    });
  });

  it('sends her words to the agency', async () => {
    const calls = serve(hers());
    show(() => <HerReleases />);
    fireEvent.click(await button('Je dirais ta story autrement'));
    fireEvent.change(screen.getByLabelText('Tes mots'), { target: { value: 'Rouge, ou jean ?' } });
    fireEvent.click(await button('Envoyer'));
    await waitFor(() => {
      expect(calls).toEqual([
        { method: 'POST', url: `${HERS}/story/words`, body: { text: 'Rouge, ou jean ?' } },
      ]);
    });
  });
});
