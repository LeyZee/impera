// @vitest-environment jsdom
import type { FanSourcesRead } from '@impera/contracts';
import { onlineManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { SourcesView } from './SourcesView';
import { MONTH, NOW } from './fixture';

const CREATOR = '00000000-0000-4000-8000-00000000a001';
const sent = vi.fn<(method: string, path: string, body: unknown) => void>();

function serve(read: FanSourcesRead | null): void {
  const answer = (input: string, init?: RequestInit): Response => {
    if (init?.method !== undefined) {
      sent(init.method, input, typeof init.body === 'string' ? JSON.parse(init.body) : null);
      return new Response(null, { status: 204 });
    }
    if (input.includes('/fan-sources'))
      return read === null ? new Response(null, { status: 503 }) : Response.json(read);
    if (input.endsWith('/redirect-links')) return Response.json({ links: [] });
    return new Response(null, { status: 404 });
  };
  vi.stubGlobal('fetch', (input: string, init?: RequestInit) => Promise.resolve(answer(input, init)));
}

function show(source: 'instagram' | null = null): { opened: ReturnType<typeof vi.fn> } {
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
