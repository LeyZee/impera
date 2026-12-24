// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { PeriodReviewPage } from './PeriodReviewPage';

import { FOLLOW_UP, MIDWAY, PARTIAL, PENDING, QUESTION_IDS, READY } from '@/test/period-review';
import { choose } from '@/test/select';

/* Invented reviews only (ADR 0010): every sentence on screen comes from the fixtures, never from this screen. */

const CREATOR = '0192f3a0-0000-7000-8000-0000000000c1';
const EARLIER = '0192f3a0-0000-7000-8000-0000000000d1';
const LATEST = '0192f3a0-0000-7000-8000-0000000000d2';

/** The points sent to him in one shift, one well-done sentence naming the shift. */
const points = (shiftId: string, sentence: string) => ({
  shiftId,
  creatorId: CREATOR,
  faults: [],
  wellDone: [
    {
      remarkId: shiftId,
      kind: 'well_done',
      faultCode: null,
      label: null,
      tone: null,
      counted: 0,
      occurredAt: '2026-12-10T20:12:00.000Z',
      fanFeeling: sentence,
      missed: null,
      earned: { minor: 4000, currency: 'EUR' },
      excerpt: [],
      alternative: [],
      ruleRef: 'rule.example_one',
      contest: null,
    },
  ],
  missedTotals: [],
});

/** His shifts with points sent, answered by address; `listStatus` fails their list. */
function serveShifts(reviews: unknown[], { listStatus = 200, only = false } = {}) {
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
  const fetcher = vi.fn((url: string, init?: RequestInit) => {
    if (init?.method === 'POST') return Promise.resolve(new Response(null, { status: 204 }));
    if (url === '/v1/creators') {
      return Promise.resolve(
        json({ creators: [{ id: CREATOR, displayName: 'Nora', timezone: 'Europe/Paris' }] }),
      );
    }
    if (url.includes('/shifts?')) {
      const at = (id: string, day: string) => ({
        id,
        startsAt: `2026-12-${day}T17:00:00.000Z`,
        endsAt: `2026-12-${day}T21:00:00.000Z`,
      });
      return Promise.resolve(
        json({ shifts: only ? [at(LATEST, '10')] : [at(LATEST, '10'), at(EARLIER, '08')] }, listStatus),
      );
    }
    if (url.includes(LATEST)) return Promise.resolve(json(points(LATEST, 'Le dernier shift.')));
    if (url.includes(EARLIER)) return Promise.resolve(json(points(EARLIER, 'Le shift d’avant.')));
    return Promise.resolve(json({ reviews }));
  });
  vi.stubGlobal('fetch', fetcher);
  return fetcher;
}

function serve(reviews: unknown[]) {
  const fetcher = vi.fn((url: string, init?: RequestInit) =>
    Promise.resolve(
      new Response(
        JSON.stringify(
          init?.method === 'POST' ? reviews[0] : url === '/v1/creators' ? { creators: [] } : { reviews },
        ),
        { status: 200 },
      ),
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

  it('opens the points sent to him, the latest shift first, and an older one read only once opened', async () => {
    const fetcher = serveShifts([]);
    const seen = () => fetcher.mock.calls.flatMap(([url, init]) => (init?.method === 'POST' ? [url] : []));
    show();
    expect(await screen.findByText('Le dernier shift.')).toBeTruthy();
    // The list says which shift it is: the card does not say it again.
    expect(screen.queryByText(/^Shift du/u)).toBeNull();
    expect(screen.queryByText('Pas encore de bilan.')).toBeNull();
    await waitFor(() => {
      expect(seen()).toEqual([`/v1/team/review/shifts/${LATEST}/seen`]);
    });
    choose(screen.getByRole('combobox', { name: 'Shift' }), /^mar\. 8 déc\., .* · Nora$/u);
    expect(await screen.findByText('Le shift d’avant.')).toBeTruthy();
    expect(screen.queryByText('Le dernier shift.')).toBeNull();
    await waitFor(() => {
      expect(seen()).toHaveLength(2);
    });
  });

  it('names the shift on the card when it is the only one', async () => {
    serveShifts([], { only: true });
    show();
    expect(await screen.findByText(/^Shift du jeudi 10 décembre, \d{1,2} h 00 · Nora$/u)).toBeTruthy();
    expect(screen.queryByRole('combobox', { name: 'Shift' })).toBeNull();
  });

  it('folds those points under the review of a period, read only once he opens them', async () => {
    const fetcher = serveShifts([READY]);
    show();
    expect(await screen.findByText(READY.review?.answer ?? '')).toBeTruthy();
    const title = await screen.findByText('Shift par shift');
    expect(screen.getByText('2 shifts')).toBeTruthy();
    expect(screen.queryByText('Le dernier shift.')).toBeNull();
    // Neither asked for nor marked as read: a fault he never saw is not explained yet.
    expect(fetcher.mock.calls.some(([url]) => url.includes(LATEST))).toBe(false);
    fireEvent.click(title);
    expect(await screen.findByText('Le dernier shift.')).toBeTruthy();
    await waitFor(() => {
      expect(fetcher.mock.calls.some(([url]) => url.endsWith(`${LATEST}/seen`))).toBe(true);
    });
  });

  it('never says « Pas encore de bilan » when the shifts could not be read', async () => {
    serveShifts([], { listStatus: 500 });
    show();
    expect(await screen.findByRole('button', { name: /Réessayer/u })).toBeTruthy();
    expect(screen.queryByText('Pas encore de bilan.')).toBeNull();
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
