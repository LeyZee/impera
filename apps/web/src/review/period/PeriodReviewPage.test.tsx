// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { PeriodReviewPage } from './PeriodReviewPage';

import { FOLLOW_UP, MIDWAY, PARTIAL, PENDING, QUESTION_IDS, READY } from '@/test/period-review';

/* Invented reviews only (ADR 0010): every sentence on screen comes from the fixtures, never from this screen. */

function serve(reviews: unknown[]) {
  const fetcher = vi.fn((_url: string, init?: RequestInit) =>
    Promise.resolve(
      new Response(JSON.stringify(init?.method === 'POST' ? reviews[0] : { reviews }), { status: 200 }),
    ),
  );
  vi.stubGlobal('fetch', fetcher);
  return fetcher;
}

function show(today = '2026-12-14') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <PeriodReviewPage tabs={null} today={today} />
    </QueryClientProvider>,
  );
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('« Mon bilan » of a period', () => {
  it('says calmly that no review exists yet, the state of every account until lots 3 to 6', async () => {
    serve([]);
    show();
    expect(await screen.findByText('Pas encore de bilan.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Voir mon bilan' })).toBeNull();
  });

  it('keeps the review hidden until each question is scored, then sends the scores', async () => {
    const fetcher = serve([PENDING]);
    show();
    const go = await screen.findByRole('button', { name: 'Voir mon bilan' });
    expect(go.getAttribute('aria-disabled')).toBe('true');
    expect(screen.getByText('Encore 5 notes.')).toBeTruthy();
    expect(screen.queryByText(READY.review?.answer ?? '')).toBeNull();
    const groups = screen.getAllByRole('radiogroup');
    groups.forEach((group, i) => {
      fireEvent.click(within(group).getByRole('radio', { name: String((i % 5) + 1) }));
    });
    expect(go.getAttribute('aria-disabled')).toBe('false');
    fireEvent.click(go);
    await waitFor(() => {
      expect(fetcher.mock.calls.some(([url]) => url.endsWith('/answers'))).toBe(true);
    });
    const sent = fetcher.mock.calls.find(([url]) => url.endsWith('/answers'))?.[1]?.body;
    expect(JSON.parse(typeof sent === 'string' ? sent : '{}')).toEqual({
      answers: QUESTION_IDS.map((questionId, i) => ({ questionId, score: i + 1 })),
    });
  });

  it('shows the answer first, the red lines before the axes, and the benchmarks beside the previous period', async () => {
    serve([READY]);
    show();
    expect(await screen.findByText(READY.review?.answer ?? '')).toBeTruthy();
    expect(screen.getByText('1 ligne rouge')).toBeTruthy();
    const order = ['Toi et ton bilan', 'Ce que tu fais bien', 'Lignes rouges', 'Ce que je retiens'].map(
      (name) => screen.getByRole('heading', { name }),
    );
    for (let i = 1; i < order.length; i += 1) {
      const before = order[i - 1];
      const after = order[i];
      if (before === undefined || after === undefined) throw new Error('missing heading');
      expect(before.compareDocumentPosition(after) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
    expect(screen.getAllByText('18 sur 40').length).toBeGreaterThan(0);
    expect(screen.getAllByText('1 h 40').length).toBeGreaterThan(0);
    expect(screen.getByText('≈ 30 à 70 € (estimé)')).toBeTruthy();
    expect(screen.getByText('Pas chiffrable : la confiance du fan')).toBeTruthy();
  });

  it('marks a partial review and never shows a delay as zero', async () => {
    serve([PARTIAL]);
    show();
    expect(await screen.findByText('Bilan partiel')).toBeTruthy();
    expect(screen.getAllByText('Pas compté').length).toBeGreaterThan(0);
    expect(screen.queryByText('Délai médian, soir')).toBeNull();
    expect(screen.queryByText('12 min')).toBeNull();
  });

  it('asks for as many sentences as the review does, and sends them trimmed', async () => {
    const fetcher = serve([READY]);
    show();
    const send = await screen.findByRole('button', { name: 'Envoyer mes phrases' });
    expect(send.getAttribute('aria-disabled')).toBe('true');
    for (const n of [1, 2, 3]) {
      fireEvent.change(screen.getByLabelText(`Phrase ${String(n)}`), {
        target: { value: ` Phrase inventée ${String(n)} ` },
      });
    }
    fireEvent.click(send);
    await waitFor(() => {
      expect(fetcher.mock.calls.some(([url]) => url.endsWith('/takeaways'))).toBe(true);
    });
    const sent = fetcher.mock.calls.find(([url]) => url.endsWith('/takeaways'))?.[1]?.body;
    expect(JSON.parse(typeof sent === 'string' ? sent : '{}')).toEqual({
      takeaways: ['Phrase inventée 1', 'Phrase inventée 2', 'Phrase inventée 3'],
    });
  });

  it('starts the next review with what the last one asked', async () => {
    serve([FOLLOW_UP]);
    show();
    expect(await screen.findByRole('heading', { name: 'Tes objectifs de la dernière fois' })).toBeTruthy();
    expect(screen.getByText('Atteint · 31')).toBeTruthy();
    expect(screen.getByText('Pas encore · 55 min')).toBeTruthy();
  });

  it('turns into the midway point once the next point is due, a ring per objective', async () => {
    serve([MIDWAY]);
    show('2026-12-17');
    expect(await screen.findByRole('heading', { name: 'Mes objectifs' })).toBeTruthy();
    expect(screen.getByRole('img', { name: 'Fans engagés avec une offre : 75 % du chemin' })).toBeTruthy();
    expect(screen.getByRole('img', { name: 'Délai médian, matin : 64 % du chemin' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Envoyer mes phrases' })).toBeNull();
  });
});
