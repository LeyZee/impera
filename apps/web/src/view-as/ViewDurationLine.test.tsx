// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ViewDurationLine } from './ViewDurationLine';
import { saveViewAsSettings, useViewAsSettings } from './api';

vi.mock('./api', () => ({
  VIEW_AS_SETTINGS_KEY: ['view-as'],
  useViewAsSettings: vi.fn(),
  saveViewAsSettings: vi.fn(),
}));

function show(): void {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ViewDurationLine />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.mocked(useViewAsSettings, { partial: true }).mockReturnValue({
    data: { minutes: 15 },
    isError: false,
    isPending: false,
  });
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('how long « Voir comme » lasts', () => {
  it('marks the length kept, and saves another', async () => {
    vi.mocked(saveViewAsSettings).mockResolvedValue({ kind: 'ok', value: { minutes: 30 } });
    show();
    expect(screen.getByRole('radio', { name: '15 min' }).getAttribute('aria-checked')).toBe('true');
    fireEvent.click(screen.getByRole('radio', { name: '30 min' }));
    await waitFor(() => {
      expect(saveViewAsSettings).toHaveBeenCalledWith(30);
    });
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('asks for the password and the code first when the server wants them', async () => {
    vi.mocked(saveViewAsSettings).mockResolvedValue({ kind: 'reauth' });
    show();
    fireEvent.click(screen.getByRole('radio', { name: '1 h' }));
    expect(await screen.findByText(/passer la durée d’une vue à 1 h/u)).toBeTruthy();
    expect(screen.queryByRole('radiogroup')).toBeNull();
  });

  it('says a refusal in words', async () => {
    vi.mocked(saveViewAsSettings).mockResolvedValue({ kind: 'failed' });
    show();
    fireEvent.click(screen.getByRole('radio', { name: '5 min' }));
    expect((await screen.findByRole('alert')).textContent).toContain('La durée n’a pas changé');
  });
});
