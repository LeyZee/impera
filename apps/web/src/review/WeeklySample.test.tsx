// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { MySamplesCard, SampleQueuePanel, weekLabel } from './WeeklySample';

/* Invented people, conversations and words only (ADR 0010): what the agent would write is data, never this file's. */
let n = 0;
const id = (): string => {
  n += 1;
  return `0192f3a0-0000-7000-8000-${String(n).padStart(12, '0')}`;
};
const CREATOR = id();

const point = (kind: 'good' | 'bad', title: string, patch: Record<string, unknown> = {}) => ({
  pointId: id(),
  kind,
  title,
  felt: `Ressenti inventé : ${title}`,
  instead: kind === 'bad' ? ['Autre façon inventée'] : [],
  guilt: false,
  alreadyCounted: false,
  excerpt: [
    { messageId: id(), from: 'chatter', text: `Message inventé : ${title}`, at: '2026-12-01T18:04:00.000Z' },
  ],
  removed: null,
  ...patch,
});

const conversation = (points: unknown[]) => ({
  conversationId: id(),
  firstAt: '2026-12-01T18:00:00.000Z',
  memberMessages: 12,
  points,
});

const sample = (memberName: string, conversations: unknown[], status = 'pending') => ({
  sampleId: id(),
  creatorId: CREATOR,
  creatorName: 'Nora',
  memberId: id(),
  memberName,
  weekStart: '2026-11-30',
  status,
  conversations,
});

function serve(body: unknown) {
  const fetcher = vi.fn((_url: string, init?: RequestInit) =>
    Promise.resolve(
      init?.method === undefined
        ? new Response(JSON.stringify(body), { status: 200 })
        : new Response(null, { status: 204 }),
    ),
  );
  vi.stubGlobal('fetch', fetcher);
  return fetcher;
}

function show(node: ReactNode): void {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      {node}
    </QueryClientProvider>,
  );
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('the week’s sample in « Mon bilan » (ADR 0170 § 33)', () => {
  it('says the answer first, one dot per conversation, and that nothing counts as a fault', async () => {
    serve({
      samples: [
        sample(
          'Théo',
          [
            conversation([point('good', 'Bien inventé'), point('bad', 'À revoir inventé', { guilt: true })]),
            conversation([]),
          ],
          'approved',
        ),
      ],
    });
    show(<MySamplesCard zone="Europe/Paris" enabled />);
    expect(await screen.findByText('Rien ici ne compte comme une faute')).toBeDefined();
    expect(document.querySelector('.rv-sample__answer')?.textContent).toBe(
      '2 conversations relues : 1 chose bien, 1 à revoir',
    );
    expect(document.querySelectorAll('.rv-sample__dots .rv-sample__dot')).toHaveLength(2);
    expect(screen.getByText('Culpabilisation')).toBeDefined();
    expect(screen.getByText('Rien à redire')).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Retirer' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Je conteste' })).toBeNull();
  });

  it('opens the first conversation with something to revisit, the others folded', async () => {
    serve({
      samples: [
        sample(
          'Théo',
          [conversation([point('good', 'Premier')]), conversation([point('bad', 'Deuxième')])],
          'approved',
        ),
      ],
    });
    show(<MySamplesCard zone="Europe/Paris" enabled />);
    await screen.findByText('Deuxième');
    const rows = [...document.querySelectorAll('details.rv-sample__row')];
    expect(rows.map((row) => row.hasAttribute('open'))).toEqual([false, true]);
  });

  it('shows nothing before the go, and asks nothing outside the team', async () => {
    const fetcher = serve({ samples: [] });
    show(<MySamplesCard zone="Europe/Paris" enabled />);
    await waitFor(() => {
      expect(fetcher).toHaveBeenCalled();
    });
    expect(document.querySelector('.rv-sample')).toBeNull();
    cleanup();
    const outside = serve({ samples: [] });
    show(<MySamplesCard zone="Europe/Paris" enabled={false} />);
    expect(outside).not.toHaveBeenCalled();
  });

  it('names the week by its Monday', () => {
    expect(weekLabel('2026-11-30')).toBe('semaine du 30 nov.');
  });
});

describe('the owner’s queue (ADR 0170 § 33)', () => {
  const queue = () => ({
    samples: [
      sample('Basile', [conversation([point('bad', 'Point de Basile')])]),
      sample('Théo', [
        conversation([
          point('good', 'Point gardé'),
          point('bad', 'Point retiré', { removed: { reason: 'Raison inventée' } }),
        ]),
      ]),
    ],
  });

  it('opens one sample at a time: never two « Valider et envoyer » in sight', async () => {
    serve(queue());
    show(<SampleQueuePanel zone="Europe/Paris" neon />);
    expect(await screen.findByText('2 échantillons attendent ton OK')).toBeDefined();
    expect(screen.getAllByRole('button', { name: /Valider et envoyer/u })).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Valider et envoyer à Basile' }).className).toContain(
      'nv-btn--neon',
    );
    const theo = screen.getByText(/^Théo · Nora/u).closest('summary');
    if (theo === null) throw new Error('no summary');
    fireEvent.click(theo);
    expect(screen.getAllByRole('button', { name: /Valider et envoyer/u })).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Valider et envoyer à Théo' })).toBeDefined();
  });

  it('folds a removed point on one line, with its reason, and puts it back', async () => {
    const fetcher = serve({ samples: [queue().samples[1]] });
    show(<SampleQueuePanel zone="Europe/Paris" neon={false} />);
    expect(await screen.findByText('Point retiré')).toBeDefined();
    expect(screen.getByLabelText<HTMLTextAreaElement>(/Pourquoi, si tu veux/u).value).toBe('Raison inventée');
    expect(screen.queryByText('Ressenti inventé : Point retiré')).toBeNull();
    expect(screen.getByRole('button', { name: 'Valider et envoyer à Théo' }).className).toContain(
      'nv-btn--soft',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Remettre' }));
    await waitFor(() => {
      expect(fetcher).toHaveBeenCalledWith(
        expect.stringMatching(/\/removal$/u),
        expect.objectContaining({ method: 'DELETE' }),
      );
    });
  });

  it('removes a point, keeps his reason, and sends his go', async () => {
    const fetcher = serve({ samples: [queue().samples[1]] });
    show(<SampleQueuePanel zone="Europe/Paris" neon />);
    fireEvent.click(await screen.findByRole('button', { name: 'Retirer' }));
    await waitFor(() => {
      expect(fetcher).toHaveBeenCalledWith(
        expect.stringMatching(/\/removal$/u),
        expect.objectContaining({ method: 'POST', body: JSON.stringify({ reason: null }) }),
      );
    });
    fireEvent.change(screen.getByLabelText(/Pourquoi, si tu veux/u), {
      target: { value: 'Une autre raison' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Garder la raison' }));
    await waitFor(() => {
      expect(fetcher).toHaveBeenCalledWith(
        expect.stringMatching(/\/removal$/u),
        expect.objectContaining({ body: JSON.stringify({ reason: 'Une autre raison' }) }),
      );
    });
    fireEvent.click(screen.getByRole('button', { name: 'Valider et envoyer à Théo' }));
    await waitFor(() => {
      expect(fetcher).toHaveBeenCalledWith(
        expect.stringMatching(/\/approval$/u),
        expect.objectContaining({ method: 'POST' }),
      );
    });
  });

  it('shows nothing when nothing waits', async () => {
    const fetcher = serve({ samples: [] });
    show(<SampleQueuePanel zone="Europe/Paris" neon />);
    await waitFor(() => {
      expect(fetcher).toHaveBeenCalled();
    });
    expect(document.querySelector('.rv-sample')).toBeNull();
  });
});
