// @vitest-environment jsdom
import { CreatorIdSchema, type FanSourcesRead } from '@impera/contracts';
import { onlineManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { SourcesView } from './SourcesView';
import { MONTH, NOW } from './fixture';

// No router here: a link is its address and what it aims at.
vi.mock('@tanstack/react-router', () => ({
  Link: ({
    to,
    hash = '',
    children,
    className,
  }: {
    to: string;
    hash?: string;
    children?: ReactNode;
    className?: string;
  }) => (
    <a href={`${to}#${hash}`} className={className}>
      {children}
    </a>
  ),
}));

const CREATOR = CreatorIdSchema.parse('00000000-0000-4000-8000-00000000a001');
const sent = vi.fn<(method: string, path: string, body: unknown) => void>();

/** Her Instagram account as Réglages reads it; unread unless a test says where it stands. */
let instagram: 'not_connected' | 'connected' | null = null;
/** Whether the server can connect Instagram at all. */
let instagramApp: 'off' | 'not_configured' = 'not_configured';

function serve(read: FanSourcesRead | null): void {
  const answer = (input: string, init?: RequestInit): Response => {
    if (init?.method !== undefined) {
      sent(init.method, input, typeof init.body === 'string' ? JSON.parse(init.body) : null);
      return new Response(null, { status: 204 });
    }
    if (input.includes('/fan-sources'))
      return read === null ? new Response(null, { status: 503 }) : Response.json(read);
    if (input.endsWith('/settings/instagram')) {
      sent('GET', input, null);
      return Response.json({
        state: instagramApp,
        appId: null,
        redirectUri: 'https://crm.example.test/retour-instagram',
      });
    }
    if (input.includes('/settings/instagram/') && instagram !== null)
      return Response.json({
        ready: true,
        state: instagram,
        username: null,
        connectedAt: null,
        expiresAt: null,
        lastReadAt: null,
        readingAlert: false,
      });
    if (input.endsWith('/redirect-links')) return Response.json({ links: [] });
    return new Response(null, { status: 404 });
  };
  vi.stubGlobal('fetch', (input: string, init?: RequestInit) => Promise.resolve(answer(input, init)));
}

function show(source: 'instagram' | 'telegram' | null = null): { opened: ReturnType<typeof vi.fn> } {
  const opened = vi.fn();
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <SourcesView creatorId={CREATOR} creatorName="Lina" source={source} onSource={opened} now={NOW} />
    </QueryClientProvider>,
  );
  return { opened };
}

beforeEach(() => {
  onlineManager.setOnline(true);
  sent.mockClear();
  instagram = null;
  instagramApp = 'not_configured';
  // jsdom has no matchMedia: a wide page, its motion reduced, so that every figure is there at once.
  vi.stubGlobal(
    'matchMedia',
    vi.fn((query: string) => ({
      matches: query.includes('reduce'),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })),
  );
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe = vi.fn();
      unobserve = vi.fn();
      disconnect = vi.fn();
    },
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('SourcesView', () => {
  it('answers first, then the one thing to settle', async () => {
    serve(MONTH);
    show();
    expect(await screen.findByRole('region', { name: 'Instagram rapporte le plus' })).toBeTruthy();
    expect(screen.getByText('X : 1 visiteur sur 9 clique')).toBeTruthy();
    expect(screen.getByText(/se recoupent à 96/)).toBeTruthy();
    expect(document.querySelectorAll('.nv-btn--neon')).toHaveLength(1);
  });

  it('writes the clicks and their ratio so they never read as a decimal', async () => {
    serve(MONTH);
    show();
    fireEvent.click(await screen.findByRole('button', { name: /Que faire/ }));
    expect(within(await screen.findByRole('dialog')).getByText('84, soit 1 sur 9')).toBeTruthy();
  });

  it('leads to her Instagram while it is not connected, and promises nothing once it is', async () => {
    instagram = 'not_connected';
    serve(MONTH);
    show();
    const link = await screen.findByRole('link', { name: 'Brancher Instagram' });
    expect(link.getAttribute('href')).toContain('/reglages/ventes#instagram');
    cleanup();

    instagram = 'connected';
    serve(MONTH);
    show();
    await screen.findByRole('region', { name: 'Instagram rapporte le plus' });
    await waitFor(() => {
      expect(screen.queryByText('Ce qui a attiré du monde')).toBeNull();
    });
  });

  it('does not lead to her Instagram where the server cannot connect it', async () => {
    instagram = 'not_connected';
    instagramApp = 'off';
    serve(MONTH);
    show();
    await screen.findByRole('region', { name: 'Instagram rapporte le plus' });
    await waitFor(() => {
      expect(sent).toHaveBeenCalledWith('GET', '/v1/settings/instagram', null);
    });
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
    expect(screen.queryByRole('link', { name: 'Brancher Instagram' })).toBeNull();
  });

  it('opens a network from its lane', async () => {
    serve(MONTH);
    const { opened } = show();
    const [lane] = await screen.findAllByRole('button', { name: /^Instagram, bio : 420 fans/ });
    if (lane === undefined) throw new Error('no lane');
    fireEvent.click(lane);
    expect(opened).toHaveBeenCalledWith('instagram');
  });

  it('says why a boost waits when its amount cannot be read, not while its cents are typed (recette 24/12)', async () => {
    serve(MONTH);
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Noter un boost' }));
    const dialog = await screen.findByRole('dialog');
    const paid = within(dialog).getByLabelText(/^Payé/u);
    fireEvent.change(paid, { target: { value: '12,' } });
    expect(within(dialog).queryByRole('alert')).toBeNull();
    fireEvent.change(paid, { target: { value: 'douze' } });
    expect(within(dialog).getByRole('alert').textContent).toContain('Un montant en euros');
  });

  it('asks for the hours when they are missing, and it is then the only neon button', async () => {
    serve({ ...MONTH, answer: { state: 'hours_missing', sources: ['telegram'] } });
    show();
    const note = await screen.findByRole('button', { name: 'Noter tes heures' });
    expect([...document.querySelectorAll('.nv-btn--neon')]).toEqual([note]);
    fireEvent.click(note);
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('X, Threads et le canal ensemble')).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Enregistrer' }));
    await waitFor(() => {
      expect(sent).toHaveBeenCalledWith('PUT', `/v1/creators/${CREATOR}/fan-sources/hours`, {
        hours: [
          { source: 'instagram', minutesPerWeek: 480 },
          { source: 'telegram', minutesPerWeek: 360 },
        ],
      });
    });
  });

  it('says an old reading is old', async () => {
    serve({ ...MONTH, readAt: '2026-11-29T22:00:00.000Z' });
    show();
    expect(await screen.findByText(/Reveal ne répond pas, chiffres lus il y a 16/)).toBeTruthy();
    expect(screen.queryByText(/se recoupent/)).toBeNull();
  });

  it('gives every figure in a table, a dash where nobody counted', async () => {
    serve(MONTH);
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Voir en tableau' }));
    const row = within(await screen.findByRole('dialog')).getByRole('row', { name: /^X / });
    expect(row.textContent).toContain('780');
    expect(row.textContent).toContain('–');
  });

  it('opens a network’s own page', async () => {
    serve(MONTH);
    show('instagram');
    expect(
      await screen.findByRole('heading', { name: 'Ils cliquent surtout de 20\u00a0h à 23\u00a0h' }),
    ).toBeTruthy();
    expect(screen.getByText('1,21 €')).toBeTruthy();
  });

  it('gives a network its own address to the channel, then lets him copy it', async () => {
    serve(MONTH);
    show('telegram');
    fireEvent.click(await screen.findByRole('button', { name: /TikTok.*Compter/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Créer l’adresse' }));
    await waitFor(() => {
      expect(sent).toHaveBeenCalledWith('POST', `/v1/creators/${CREATOR}/telegram-channel/invites`, {
        place: 'tiktok',
      });
    });
    cleanup();
    show('telegram');
    fireEvent.click(await screen.findByRole('button', { name: /^X.*61\s?entrées/ }));
    expect(within(await screen.findByRole('dialog')).getByText('https://t.me/+exemple-x')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Copier l’adresse' })).toBeTruthy();
  });

  it('puts the keyboard on « Copier » once the address is made, and says so', async () => {
    serve({ ...MONTH, channelArrivals: [] });
    show('telegram');
    fireEvent.click(await screen.findByRole('button', { name: /^X.*Compter/ }));
    const create = await screen.findByRole('button', { name: 'Créer l’adresse' });
    serve(MONTH);
    fireEvent.click(create);
    const copy = await screen.findByRole('button', { name: 'Copier l’adresse' });
    expect(document.activeElement).toBe(copy);
    expect(screen.getByRole('status').textContent).toBe('Adresse créée.');
    expect(screen.getByText(/Mets cette adresse dans ta page pour X,/)).toBeTruthy();
    fireEvent.keyDown(copy, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('leads to her sheet while her channel is not chosen', async () => {
    serve({ ...MONTH, channelArrivals: null });
    show('telegram');
    const link = await screen.findByRole('link', { name: 'Choisir son canal' });
    expect(link.getAttribute('href')).toBe('/creatrices#telegram');
    expect(screen.queryByRole('button', { name: /Compter/ })).toBeNull();
  });

  it('says why the bot made no address, in the server’s own words', async () => {
    serve(MONTH);
    show('telegram');
    fireEvent.click(await screen.findByRole('button', { name: /TikTok.*Compter/ }));
    const message = 'Le bot n’a pas le droit d’inviter.';
    vi.stubGlobal('fetch', () =>
      Promise.resolve(
        Response.json(
          {
            error: {
              code: 'telegram_channel_invite_conflict',
              message,
              details: { kind: 'no_right' },
              requestId: 'r1',
            },
          },
          { status: 409 },
        ),
      ),
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Créer l’adresse' }));
    expect((await screen.findByRole('alert')).textContent).toBe(message);
  });

  it('shows her links alone while nothing is tracked, and a way to retry when nothing answers', async () => {
    serve({ ...MONTH, links: [], redirects: [], lanes: [], sources: [] });
    show();
    expect(await screen.findByRole('button', { name: /Ajouter un lien/ })).toBeTruthy();
    expect(document.querySelector('.src-hero')).toBeNull();
    cleanup();
    serve(null);
    show();
    expect(await screen.findByRole('button', { name: /Réessayer/ })).toBeTruthy();
  });
});
