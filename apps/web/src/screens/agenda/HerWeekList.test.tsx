// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { HerWeekList, shortMinutes } from './HerWeekList';
import { agendaOf, MONDAY, WEDNESDAY } from './fixtures';

vi.mock('@tanstack/react-router', () => ({
  Link: ({ to, children, ...rest }: { to: string; children?: ReactNode } & Record<string, unknown>) => (
    <a href={to} {...rest}>
      {children}
    </a>
  ),
}));

/* Invented: her week of 2 to 8 November 2026, still to accept; today Wednesday 4. */
const uuid = (n: number): string => `0192f3a0-0000-7000-8000-${String(n).padStart(12, '0')}`;
const WEEK = {
  week: MONDAY,
  toAccept: true,
  shootDays: [
    {
      suggestionId: uuid(301),
      taskId: null,
      state: 'suggested',
      day: '2026-11-06',
      items: [
        {
          id: uuid(401),
          need: 'feed_shoot',
          label: '2 séances boudoir',
          sheet: 'Lumière douce',
          count: 2,
          done: false,
        },
      ],
    },
  ],
  delivery: null,
  kinds: { feed_shoot: { minutesEach: 60, serves: ['x', 'telegram'] } },
};
const DAY = {
  day: WEDNESDAY,
  today: WEDNESDAY,
  lines: [
    {
      item: 'reveal_video',
      platform: 'reveal',
      label: 'Ta vidéo du jour',
      sheet: 'Une vidéo courte.',
      target: 1,
      done: 0,
      essential: true,
      source: 'drop',
    },
    {
      item: 'reveal_story',
      platform: 'reveal',
      label: 'Ta story',
      sheet: 'Une story.',
      target: 1,
      done: 0,
      essential: true,
      source: 'tick',
    },
  ],
};

function serve(): { method: string; url: string; body: unknown }[] {
  const sent: { method: string; url: string; body: unknown }[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init?: RequestInit) => {
      if (init?.method !== undefined && init.method !== 'GET') {
        sent.push({
          method: init.method,
          url,
          body: typeof init.body === 'string' ? JSON.parse(init.body) : null,
        });
        return Promise.resolve(new Response(JSON.stringify({}), { status: 200 }));
      }
      if (url.startsWith('/v1/creator-space/week'))
        return Promise.resolve(new Response(JSON.stringify(WEEK), { status: 200 }));
      if (url.startsWith('/v1/creator-space/day'))
        return Promise.resolve(new Response(JSON.stringify(DAY), { status: 200 }));
      return Promise.resolve(new Response('null', { status: 404 }));
    }),
  );
  return sent;
}

const show = (wide = false) =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <HerWeekList
        agenda={agendaOf()}
        monday={MONDAY}
        today={WEDNESDAY}
        wide={wide}
        onTick={() => undefined}
        onTask={() => undefined}
        onSuggestion={() => undefined}
        onBonus={() => undefined}
      />
    </QueryClientProvider>,
  );

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('Ta semaine, her one list', () => {
  it('says « 2 h », « 1 h 15 », « 20 min » at the end of a line', () => {
    expect(shortMinutes(120)).toBe('2 h');
    expect(shortMinutes(75)).toBe('1 h 15');
    expect(shortMinutes(19)).toBe('20 min');
  });

  it('lets her drop, never tick, what her drop ticks; ticks the rest', async () => {
    serve();
    show();
    const video = await screen.findByText('Ta vidéo du jour');
    const line = video.closest('li');
    expect(line).not.toBeNull();
    if (line === null) return;
    expect(within(line).getByRole('img', { name: 'Se coche au dépôt' })).toBeDefined();
    expect(within(line).queryByRole('button', { name: /Cocher/u })).toBeNull();
    expect(within(line).getByRole('link', { name: 'Déposer' })).toBeDefined();
    expect(screen.getByRole('button', { name: 'Cocher Ta story' })).toBeDefined();
  });

  it('says once what her shooting feeds, and opens a line to shoot on its detail', async () => {
    serve();
    show();
    expect(await screen.findByText(/Ce que tu tournes nourrit Reveal, X et Telegram\./u)).toBeDefined();
    fireEvent.click(await screen.findByRole('button', { name: /2 séances boudoir/u }));
    const sheet = await screen.findByRole('dialog', { name: '2 séances boudoir' });
    expect(within(sheet).getByText('Lumière douce')).toBeDefined();
    expect(within(sheet).getByText('X et Telegram')).toBeDefined();
  });

  it('accepts her week and its free tasks with « C’est bon pour moi »', async () => {
    const sent = serve();
    show();
    await screen.findByRole('button', { name: /2 séances boudoir/u });
    fireEvent.click(await screen.findByRole('button', { name: 'C’est bon pour moi' }));
    await waitFor(() => {
      expect(sent.map((call) => call.url)).toEqual([
        '/v1/creator-space/week/accept',
        `/v1/creator-space/suggestions/${agendaOf().suggestions[1]?.id ?? ''}/accept`,
      ]);
    });
  });

  it('puts her progress beside the list on a computer', async () => {
    serve();
    show(true);
    expect(await screen.findByRole('heading', { name: 'Ta progression' })).toBeDefined();
    // The ring says it; no sentence says it again.
    expect(screen.getByRole('img', { name: /sur \d+ cette semaine$/u })).toBeDefined();
    expect(screen.queryByText(/Tu as déjà fait/u)).toBeNull();
    expect(await screen.findByRole('heading', { name: 'Prochain tournage' })).toBeDefined();
  });
});
