// @vitest-environment jsdom
import { CreatorIdSchema, PutCreatorRhythmBodySchema, PutWeekAdjustmentBodySchema } from '@impera/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ShootSection } from './ShootSection';

/* An invented creator and an invented rhythm (CLAUDE.md rule 8 bis). */
const CREATOR = CreatorIdSchema.parse('0192f3a0-0000-7000-8000-0000000000c1');
const RHYTHM = {
  sessionsPerWeek: 2,
  feedVideosPerDay: 1,
  massDmPerWeek: 2,
  scriptEveryDays: 10,
  scriptsInStock: 1,
  giftsInStock: 1,
  voiceBeepsInStock: 1,
  voiceRealsInStock: 1,
  revealDaysAhead: 3,
  instagramPostsPerDay: 1,
  instagramReelsPerDay: 1,
  instagramStoriesPerDay: 1,
  instagramDaysAhead: 2,
  telegramWrittenPerDay: 1,
  telegramVideosPerDay: 1,
  shootDays: 2,
  shootDayMinutes: 300,
  minutesPerScript: 50,
  minutesPerSession: 40,
  minutesPerVideo: 4,
  minutesPerIdea: 20,
  minutesPerInstagramPost: 6,
  minutesPerInstagramReel: 12,
  minutesPerInstagramStory: 1,
};

const CADENCE = {
  creatorId: CREATOR,
  days: 9,
  lastDueOn: null,
  outcome: null,
  skipped: [],
  checkedAt: null,
  stockFloor: null,
  stockShare: null,
  stockActiveDays: null,
  stock: null,
};

function serve(rhythm: unknown): { puts: { url: string; body: unknown }[] } {
  const puts: { url: string; body: unknown }[] = [];
  let current = rhythm;
  let adjustment: unknown = null;
  vi.stubGlobal(
    'fetch',
    vi.fn((input: string, init?: RequestInit) => {
      const body: unknown = typeof init?.body === 'string' ? JSON.parse(init.body) : null;
      if (init?.method === 'PUT') puts.push({ url: input, body });
      // Her scripts' cadence, as Agenda › Demandes sets it (invented: 9 days).
      if (input.endsWith('/script-cadence')) return Promise.resolve(new Response(JSON.stringify(CADENCE)));
      if (input.endsWith('/rhythm')) {
        if (init?.method === 'PUT') current = PutCreatorRhythmBodySchema.parse(body).rhythm;
        return Promise.resolve(new Response(JSON.stringify({ rhythm: current })));
      }
      if (init?.method === 'PUT') adjustment = PutWeekAdjustmentBodySchema.parse(body).adjustment;
      return Promise.resolve(new Response(JSON.stringify({ adjustment })));
    }),
  );
  return { puts };
}

const show = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ShootSection creatorId={CREATOR} creatorName="Démo" timezone="Europe/Paris" />
    </QueryClientProvider>,
  );

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('her to-do of content (onglet « Tournage »)', () => {
  it('saves a counter of her rhythm at once, and undoes it', async () => {
    const { puts } = serve(RHYTHM);
    show();
    await screen.findByText(/Sa semaine tient dans ses 2 jours/u);
    fireEvent.click(screen.getByRole('button', { name: 'Séance boudoir : plus' }));
    await screen.findByText('Enregistré : séance boudoir, 3 par semaine');
    expect(puts.at(-1)?.body).toMatchObject({ rhythm: { sessionsPerWeek: 3 } });
    fireEvent.click(screen.getByRole('button', { name: 'Annuler' }));
    await waitFor(() => {
      expect(puts.at(-1)?.body).toMatchObject({ rhythm: { sessionsPerWeek: 2 } });
    });
  });

  it('changes one week only, with « Toutes les semaines » at hand', async () => {
    const { puts } = serve(RHYTHM);
    show();
    fireEvent.click(await screen.findByRole('radio', { name: /Semaine du/u }));
    fireEvent.click(await screen.findByRole('button', { name: 'Reels : plus' }));
    await screen.findByText('Cette semaine seulement : reels, 8');
    expect(puts.at(-1)?.url).toMatch(/\/weeks\/\d{4}-\d{2}-\d{2}\/adjustment$/u);
    expect(puts.at(-1)?.body).toEqual({ adjustment: { instagramReelsPerWeek: 8 } });
    // 8 a week cannot be said per day: no « Toutes les semaines ».
    expect(screen.queryByRole('button', { name: 'Toutes les semaines' })).toBeNull();
  });

  it('warns in amber when her week overflows, with the gesture that fits it back', async () => {
    serve({ ...RHYTHM, shootDayMinutes: 60 });
    show();
    await screen.findByText(/dépasse de/u);
    expect(screen.getByText(/ne voit jamais une semaine qui déborde/u)).toBeTruthy();
    expect(screen.getByRole('button', { name: /Ajouter .* de tournage/u })).toBeTruthy();
  });

  it('strikes a format a paid medium cannot take, never clickable', async () => {
    serve(RHYTHM);
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Ouvrir Séance boudoir' }));
    fireEvent.click(screen.getByRole('button', { name: 'Une sortie' }));
    expect(await screen.findByText(/Le reste ne sort jamais de Reveal/u)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Script' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Photo' }).getAttribute('aria-pressed')).toBe('false');
  });

  it('starts her rhythm from nothing prefilled, « Enregistrer » off until each counter is chosen (L08-B03)', async () => {
    const { puts } = serve(null);
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Commencer son gabarit' }));
    expect(await screen.findByText('Chaque réglage est le tien : rien n’est prérempli.')).toBeTruthy();
    const dialog = screen.getByRole('dialog');
    const counters = within(dialog).getAllByRole('group');
    expect(counters.length).toBeGreaterThan(0);
    for (const counter of counters) expect(within(counter).getByText('—')).toBeTruthy();
    const save = within(dialog).getByRole('button', { name: 'Enregistrer' });
    expect(save.hasAttribute('disabled')).toBe(true);
    // Each counter chosen but the last: still off.
    const plus = within(dialog).getAllByRole('button', { name: /: plus$/u });
    for (const button of plus.slice(0, -1)) fireEvent.click(button);
    expect(save.hasAttribute('disabled')).toBe(true);
    const last = plus.at(-1);
    if (last !== undefined) fireEvent.click(last);
    expect(save.hasAttribute('disabled')).toBe(false);
    fireEvent.click(save);
    await waitFor(() => {
      expect(puts.at(-1)?.url).toMatch(/\/rhythm$/u);
    });
    // Only what the dialog showed, never a cadence of her scripts of its own.
    const written = PutCreatorRhythmBodySchema.parse(puts.at(-1)?.body).rhythm;
    expect(written).not.toBeNull();
    expect(Object.keys(written ?? {})).toHaveLength(counters.length);
    expect(written).not.toHaveProperty('scriptEveryDays');
  });

  it('shows her scripts at the cadence of Agenda › Demandes, read only, with where it is set (L08-B03)', async () => {
    serve(RHYTHM);
    show();
    expect(await screen.findByText('tous les 9 jours')).toBeTruthy();
    // Her rhythm's inherited `scriptEveryDays` (10) is never shown, and the line has no counter.
    expect(screen.queryByText(/tous les 10 jours/u)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Script : plus' })).toBeNull();
    const link = screen.getByRole('link', { name: 'réglé dans Agenda › Demandes' });
    expect(link.getAttribute('href')).toBe(`/creatrices?onglet=semaine&vue=demandes&creatrice=${CREATOR}`);
  });
});
