// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { DayDispos } from './DayDispos';
import { agendaOf, WEDNESDAY, ZONE } from './fixtures';
import { windowsOn } from './model';

import { addDays } from '@/scheduling/time';

/* Her dispos under the Programme of a day, taken back with a confirmation; invented (ADR 0010): Paris, November 2026. */

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function serve(status: number): { method: string; url: string }[] {
  const sent: { method: string; url: string }[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init?: RequestInit) => {
      sent.push({ method: init?.method ?? 'GET', url });
      return Promise.resolve(new Response(null, { status }));
    }),
  );
  return sent;
}

const show = (day: string) => {
  const agenda = agendaOf();
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <DayDispos windows={windowsOn(agenda.availabilities, day, ZONE)} agenda={agenda} />
    </QueryClientProvider>,
  );
};

describe('her dispos of a day', () => {
  it('takes a weekly dispo back for every week, after she confirms', async () => {
    const sent = serve(204);
    show(WEDNESDAY);
    expect(screen.getByRole('list', { name: 'Tes dispos ce jour' }).textContent).toContain('chaque semaine');
    fireEvent.click(screen.getByRole('button', { name: /^Retirer la dispo de/ }));
    expect(screen.getByText('Retirer pour toutes les semaines ?')).toBeTruthy();
    expect(sent).toEqual([]);
    fireEvent.click(screen.getByRole('button', { name: 'Retirer' }));
    await waitFor(() => {
      expect(sent).toEqual([
        { method: 'DELETE', url: '/v1/creator-space/availabilities/01936f00-0000-7000-8000-000000000010' },
      ]);
    });
  });

  it('keeps it when she says so, and says when nothing went', async () => {
    const sent = serve(503);
    show(WEDNESDAY);
    fireEvent.click(screen.getByRole('button', { name: /^Retirer la dispo de/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Garder' }));
    expect(sent).toEqual([]);
    fireEvent.click(screen.getByRole('button', { name: /^Retirer la dispo de/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Retirer' }));
    expect((await screen.findByRole('alert')).textContent).toContain('Réessaie');
  });

  it('shows nothing on a day with only the end of yesterday’s dispo', () => {
    // Friday's dispo passes midnight: Saturday shows its end in the Programme, nothing to take back here.
    const { container } = show(addDays(WEDNESDAY, 3));
    expect(container.textContent).toBe('');
  });
});
