// @vitest-environment jsdom
import { CreatorIdSchema, ScriptTextsBodySchema, type ScriptTextsBody } from '@impera/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ScriptTextsSection } from './ScriptTextsSection';

/* An invented creator and arbitrary delays: never the agency's own. */
const CREATOR = CreatorIdSchema.parse('0192f3a0-0000-7000-8000-0000000000e3');
const OFF: ScriptTextsBody = {
  enabled: false,
  justAfterSeconds: null,
  unreadSeconds: null,
  readNotBoughtSeconds: null,
};

/** A fake `/v1/creators/:id/script-texts` that keeps what it is sent, as the server would. */
function serve(stored: ScriptTextsBody): unknown[] {
  let current = stored;
  const puts: unknown[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init?: RequestInit) => {
      expect(url).toBe(`/v1/creators/${CREATOR}/script-texts`);
      if (init?.method === 'PUT') {
        current = ScriptTextsBodySchema.parse(JSON.parse(typeof init.body === 'string' ? init.body : 'null'));
        puts.push(current);
      }
      return Promise.resolve(new Response(JSON.stringify(current), { status: 200 }));
    }),
  );
  return puts;
}

function renderSection(): void {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <ScriptTextsSection creatorId={CREATOR} />
    </QueryClientProvider>,
  );
}

const JUST_AFTER = 'Juste après, au bout de';
const UNREAD = 'Pas lu, au bout de';
const type = (label: string, value: string): void => {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
};
const unit = (field: string, name: string): void => {
  fireEvent.click(
    within(screen.getByRole('radiogroup', { name: `Unité : ${field}` })).getByRole('radio', { name }),
  );
};

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('Créatrices › Compte › Textes des scripts', () => {
  it('shows the switch off and no delay by default, suggests none', async () => {
    serve(OFF);
    renderSection();
    const toggle = await screen.findByRole<HTMLInputElement>('switch', {
      name: /^Lyah joue les textes de l’agence/u,
    });
    expect(toggle.checked).toBe(false);
    expect(screen.getByLabelText<HTMLInputElement>(JUST_AFTER).value).toBe('');
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Enregistrer' }).disabled).toBe(true);
  });

  it('saves the switch and delays in seconds, an empty one as never', async () => {
    const puts = serve(OFF);
    renderSection();
    fireEvent.click(await screen.findByRole('switch', { name: /^Lyah joue les textes de l’agence/u }));
    type(JUST_AFTER, '47');
    unit(JUST_AFTER, 's');
    type(UNREAD, '13');
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    await waitFor(() => {
      expect(puts).toEqual([
        { enabled: true, justAfterSeconds: 47, unreadSeconds: 780, readNotBoughtSeconds: null },
      ]);
    });
    expect((await screen.findByRole('status')).textContent).toBe('Textes des scripts enregistrés.');
  });

  it('refuses a delay out of bounds or not whole, and says why', async () => {
    const puts = serve(OFF);
    renderSection();
    await screen.findByRole('switch');
    type(JUST_AFTER, '9');
    unit(JUST_AFTER, 's');
    expect(screen.getByRole('alert').textContent).toBe('Juste après, au bout de : entre 30 s et 6 h.');
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Enregistrer' }).disabled).toBe(true);
    type(JUST_AFTER, '2,5');
    expect(screen.getByRole('alert').textContent).toContain('un nombre entier');
    expect(puts).toEqual([]);
  });

  it('reads a stored delay back in minutes when it falls on one', async () => {
    serve({ enabled: true, justAfterSeconds: 53, unreadSeconds: 660, readNotBoughtSeconds: null });
    renderSection();
    expect((await screen.findByRole<HTMLInputElement>('switch')).checked).toBe(true);
    expect(screen.getByLabelText<HTMLInputElement>(JUST_AFTER).value).toBe('53');
    expect(screen.getByLabelText<HTMLInputElement>(UNREAD).value).toBe('11');
  });
});
